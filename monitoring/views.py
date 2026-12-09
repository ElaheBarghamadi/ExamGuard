from collections import defaultdict

from django.db.models import Count

from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.permissions import IsInstructor, IsStudent
from attempts import services as attempt_services
from attempts.models import Attempt, AttemptStatus
from network_intelligence import services as net
from risk_engine.models import RiskAssessment
from audit.services import record
from exams.views import scoped_exams

from . import images, presence as presence_service, services
from .disclosure import DISCLOSURE_VERSION
from .models import CameraSnapshot, MonitoringEvent
from .serializers import BatchSerializer, SnapshotUploadSerializer


class DisclosureView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"version": DISCLOSURE_VERSION, "retention_days": settings.MONITORING_RETENTION_DAYS})


class _StudentAttempt(APIView):
    permission_classes = [IsStudent]

    def attempt(self, request, pk):
        return get_object_or_404(Attempt, pk=pk, student=request.user)


class IngestEventsView(_StudentAttempt):
    """REST fallback used when the WebSocket is unavailable. Same idempotent ingest as the socket."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "events"

    def post(self, request, pk):
        attempt = self.attempt(request, pk)
        s = BatchSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            result = services.ingest_events(attempt.id, s.validated_data["events"])
        except services.ClosedError:
            return Response({"code": "attempt_closed", "detail": "آزمون بسته شده است."}, status=409)
        ip_event = net.observe_ip(attempt.id, net.request_ip(request), "rest")
        if ip_event:
            result["new_events"].append(ip_event)
        for e in result.pop("new_events"):
            services.broadcast(attempt.exam_id, "monitor.event", {"event": e})
        return Response(result)


class AttemptTicketView(_StudentAttempt):
    def post(self, request, pk):
        attempt = self.attempt(request, pk)
        if attempt.status == AttemptStatus.IN_PROGRESS:
            try:
                attempt_services.ensure_active(attempt)
            except attempt_services.AttemptError as exc:
                return Response({"code": exc.code, "detail": exc.message}, status=exc.status)
        if attempt.status != AttemptStatus.IN_PROGRESS:
            return Response({"code": "attempt_closed", "detail": "آزمون بسته شده است."}, status=409)
        token = services.issue_ticket({"kind": "attempt", "attempt_id": str(attempt.id), "user_id": str(request.user.id)})
        return Response({"ticket": token, "expires_in": services.TICKET_TTL})


class _InstructorExam(APIView):
    permission_classes = [IsInstructor]

    def exam(self, request, pk):
        return get_object_or_404(scoped_exams(request.user), pk=pk)


class MonitorTicketView(_InstructorExam):
    def post(self, request, pk):
        exam = self.exam(request, pk)
        token = services.issue_ticket({"kind": "monitor", "exam_id": str(exam.id), "user_id": str(request.user.id)})
        return Response({"ticket": token, "expires_in": services.TICKET_TTL})


class MonitorSnapshotView(_InstructorExam):
    def get(self, request, pk):
        exam = self.exam(request, pk)
        attempts = list(Attempt.objects.filter(exam=exam).select_related("student").order_by("-started_at"))
        ids = [a.id for a in attempts]
        counts = defaultdict(lambda: {"info": 0, "low": 0, "medium": 0, "high": 0})
        recent = defaultdict(list)
        for e in MonitoringEvent.objects.filter(attempt_id__in=ids).select_related("student").order_by("-occurred_at")[:2000]:
            counts[e.attempt_id][e.severity] += 1
            if len(recent[e.attempt_id]) < 5:
                recent[e.attempt_id].append(services.event_payload(e))
        risks = {r.attempt_id: r for r in RiskAssessment.objects.filter(attempt_id__in=ids)}
        frame_counts = dict(
            CameraSnapshot.objects.filter(attempt_id__in=ids).values_list("attempt_id").annotate(n=Count("id"))
        )
        latest_frames = {}
        for frame in CameraSnapshot.objects.filter(attempt_id__in=ids).order_by("-captured_at")[:400]:
            latest_frames.setdefault(frame.attempt_id, frame)
        rows = []
        for a in attempts:
            st = services.public_status_with_presence(a.id)
            rows.append({
                "attempt_id": str(a.id), "student_name": a.student.full_name, "student_email": a.student.email,
                "status": a.status, "camera": st["camera"], "microphone": st["microphone"],
                "connection": st["connection"], "last_seen": st["last_seen"],
                "presence": st.get("presence"),
                "snapshot_count": frame_counts.get(a.id, 0),
                "latest_snapshot_at": latest_frames[a.id].captured_at.isoformat() if a.id in latest_frames else None,
                "latest_snapshot_id": str(latest_frames[a.id].id) if a.id in latest_frames else None,
                "counts": counts[a.id], "recent_events": recent[a.id],
                "risk": ({"score": risks[a.id].score, "level": risks[a.id].level} if a.id in risks else None),
            })
        return Response({"exam": {"id": str(exam.id), "title": exam.title, "monitoring_mode": exam.monitoring_mode}, "participants": rows})


class PresenceHeartbeatView(_StudentAttempt):
    """The examinee's device reports whether a face is in frame.

    The server decides whether the attempt is paused; the client only reports a
    sensor reading. A face observation also leaves a short-lived unlock ticket, so
    a paused student can resume once the camera sees them again.
    """

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "events"

    def post(self, request, pk):
        attempt = self.attempt(request, pk)
        if attempt.status != AttemptStatus.IN_PROGRESS:
            return Response({"code": "attempt_closed", "detail": "آزمون بسته شده است."}, status=409)
        face_present = bool(request.data.get("face_present"))
        raw_count = request.data.get("face_count")
        try:
            face_count = int(raw_count) if raw_count is not None else None
        except (TypeError, ValueError):
            face_count = None
        camera = request.data.get("camera")
        services.update_status(attempt.id, camera=camera, face=face_present, ws=False)
        state = presence_service.observe(attempt, face_present, face_count=face_count)
        attempt = presence_service.maybe_auto_submit(attempt)
        if attempt.status != AttemptStatus.IN_PROGRESS:
            return Response({"presence": state, "closed": True, "status": attempt.status})
        remaining = max(0, int((attempt.expires_at - timezone.now()).total_seconds()))
        return Response({"presence": state, "remaining_seconds": remaining, "status": attempt.status})

    def get(self, request, pk):
        attempt = self.attempt(request, pk)
        return Response({"presence": presence_service.payload(attempt)})


class ResumeAttemptView(_StudentAttempt):
    """Explicit "I am back" button. Works only after a real face was reported."""

    def post(self, request, pk):
        attempt = self.attempt(request, pk)
        if attempt.status != AttemptStatus.IN_PROGRESS:
            return Response({"code": "attempt_closed", "detail": "آزمون بسته شده است."}, status=409)
        attempt = presence_service.resume(attempt, reason="student_confirmed")
        return Response(
            {
                "presence": presence_service.payload(attempt),
                "resumed": not attempt.paused_at,
                "detail": "آزمون ادامه یافت." if not attempt.paused_at else "هنوز چهره‌ای دیده نشده است؛ در کادر دوربین قرار بگیرید.",
            }
        )


class ExamLiveSnapshotView(_InstructorExam):
    """Latest frames of every participant of an exam, for the live wall.

    One request instead of one per participant, so the instructor panel can poll
    this every few seconds without hammering the server.
    """

    def get(self, request, pk):
        exam = self.exam(request, pk)
        since = request.query_params.get("since")
        limit = min(int(request.query_params.get("limit", 12) or 12), 60)
        qs = CameraSnapshot.objects.filter(exam=exam).select_related("student")
        if since:
            # A "+" in a query string decodes to a space, so "…+00:00" arrives as
            # "… 00:00" and parse_datetime would silently return None.
            parsed = parse_datetime(since.replace(" ", "+"))
            if parsed is not None:
                qs = qs.filter(captured_at__gt=parsed)
        frames = list(qs.order_by("-captured_at")[:limit])
        return Response(
            {
                "server_time": timezone.now().isoformat(),
                "frames": [services.snapshot_payload_with_url(f, viewer_can_presign=False) for f in frames],
            }
        )


class AttemptEventsListView(APIView):
    permission_classes = [IsInstructor]

    def get(self, request, pk):
        qs = Attempt.objects.select_related("exam")
        if request.user.role != "admin":
            qs = qs.filter(exam__owner=request.user)
        attempt = get_object_or_404(qs, pk=pk)
        record(request.user, "monitoring.events_viewed", request=request, target=attempt)
        events = attempt.events.select_related("student").order_by("occurred_at")
        return Response([services.event_payload(e) for e in events])


class SnapshotUploadView(_StudentAttempt):
    """Examinee uploads one camera frame. Evidence only: no analysis, no scoring."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "snapshots"

    def post(self, request, pk):
        attempt = self.attempt(request, pk)
        s = SnapshotUploadSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = s.validated_data
        try:
            payload = services.store_snapshot(
                attempt.id,
                data["frame"].read(),
                trigger=data["trigger"],
                face_count=images.clamp_face_count(data.get("face_count")),
                brightness=images.clamp_brightness(data.get("brightness")),
                captured_at=data.get("captured_at"),
            )
        except services.ClosedError:
            return Response({"code": "attempt_closed", "detail": "آزمون بسته شده است."}, status=409)
        except services.SnapshotTooFrequent:
            return Response({"code": "too_fast", "detail": "فاصله بین تصاویر بسیار کوتاه است."}, status=429)
        except images.ImageError as exc:
            return Response({"code": "invalid_frame", "detail": f"تصویر نامعتبر است ({exc})."}, status=400)
        services.broadcast(attempt.exam_id, "monitor.snapshot", {"snapshot": payload})
        return Response(payload, status=201)


class SnapshotImageView(APIView):
    """Authenticated image bytes. Instructors only see attempts of their own exams."""

    permission_classes = [IsInstructor]

    def get(self, request, pk):
        qs = CameraSnapshot.objects.select_related("attempt__exam")
        if request.user.role != "admin":
            qs = qs.filter(exam__owner=request.user)
        snapshot = get_object_or_404(qs, pk=pk)
        try:
            data = services.read_snapshot(snapshot)
        except Exception:
            return Response({"code": "missing", "detail": "تصویر در دسترس نیست."}, status=404)
        response = HttpResponse(data, content_type="image/jpeg")
        response["Cache-Control"] = "private, no-store, max-age=0"
        response["Content-Disposition"] = f'inline; filename="{snapshot.id}.jpg"'
        return response


class RequestSnapshotView(_InstructorExam):
    """Nudge one participant's device to send a frame right now (live proctoring)."""

    def post(self, request, pk):
        self.exam(request, pk)
        attempt_id = request.data.get("attempt_id")
        attempt = get_object_or_404(Attempt.objects.select_related("student"), pk=attempt_id, exam_id=pk)
        online = services.public_status(attempt.id)["connection"] == "online"
        delivered = services.deliver_snapshot_request(attempt.id) and online
        record(request.user, "monitoring.snapshot_requested", request=request, target=attempt)
        return Response(
            {
                "delivered": delivered,
                "attempt_id": str(attempt.id),
                "detail": "درخواست ارسال شد." if delivered else "دستگاه دانشجو در حال حاضر متصل نیست.",
            },
            status=200,
        )


class PendingSnapshotRequestView(_StudentAttempt):
    """Long-poll-free fallback for hosts without WebSockets: "should I take a frame?"."""

    def get(self, request, pk):
        attempt = self.attempt(request, pk)
        live_seconds = services.take_live_preview(attempt.id)
        return Response(
            {
                "requested": services.take_snapshot_request(attempt.id),
                "live_preview_seconds": live_seconds,
            }
        )


class LivePreviewView(_InstructorExam):
    """Start (or extend) a live stream of one participant for the instructor.

    This is the "go and look at the student right now" button: instead of waiting
    for the 90-second periodic frame, the device sends a small JPEG roughly every
    second while the instructor keeps the panel open.
    """

    def post(self, request, pk):
        self.exam(request, pk)
        attempt = get_object_or_404(Attempt.objects.select_related("student"), pk=request.data.get("attempt_id"), exam_id=pk)
        seconds = int(request.data.get("seconds") or services.LIVE_PREVIEW_DEFAULT_SECONDS)
        online = services.public_status(attempt.id)["connection"] == "online"
        pushed = services.request_live_preview(attempt.id, seconds)
        record(request.user, "monitoring.live_preview_started", request=request, target=attempt)
        return Response(
            {
                "attempt_id": str(attempt.id),
                "seconds": max(5, min(seconds, 120)),
                "pushed_over_socket": pushed,
                "detail": "نمای زنده آغاز شد." if online else "دستگاه دانشجو آفلاین است؛ تصاویر دوره‌ای نمایش داده می‌شود.",
            }
        )


class AttemptSnapshotsView(APIView):
    """Gallery of frames for one attempt (instructor view / report timeline)."""

    permission_classes = [IsInstructor]

    def get(self, request, pk):
        qs = Attempt.objects.select_related("exam")
        if request.user.role != "admin":
            qs = qs.filter(exam__owner=request.user)
        attempt = get_object_or_404(qs, pk=pk)
        record(request.user, "monitoring.snapshots_viewed", request=request, target=attempt)
        snapshots = attempt.snapshots.select_related("student")[:120]
        return Response([services.snapshot_payload(s) for s in snapshots])
