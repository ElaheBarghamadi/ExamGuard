from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsInstructor
from attempts.models import Attempt, AnswerRevision
from audit.services import record
from monitoring import services as mon
from monitoring.models import MonitoringEvent, ReviewStatus

from . import services
from .models import Annotation, EventReview, RiskAssessment
from .scoring import DISCLAIMER


def owned(qs, user, prefix=""):
    return qs if user.role == "admin" else qs.filter(**{f"{prefix}exam__owner": user})


class ReviewIn(serializers.Serializer):
    status = serializers.ChoiceField(choices=[c for c in ReviewStatus.values if c != ReviewStatus.PENDING])
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")


class AnnotationIn(serializers.Serializer):
    text = serializers.CharField(max_length=2000)
    event = serializers.UUIDField(required=False, allow_null=True, default=None)


class EventReviewView(APIView):
    permission_classes = [IsInstructor]

    def patch(self, request, pk):
        event = get_object_or_404(owned(MonitoringEvent.objects.select_related("exam"), request.user), pk=pk)
        s = ReviewIn(data=request.data)
        s.is_valid(raise_exception=True)
        services.review_event(event, request.user, s.validated_data["status"], s.validated_data["note"], request=request)
        return Response({"id": str(event.id), "review_status": s.validated_data["status"]})


class AnnotationView(APIView):
    permission_classes = [IsInstructor]

    def post(self, request, pk):
        attempt = get_object_or_404(owned(Attempt.objects.select_related("exam"), request.user), pk=pk)
        s = AnnotationIn(data=request.data)
        s.is_valid(raise_exception=True)
        event = None
        if s.validated_data["event"]:
            event = get_object_or_404(MonitoringEvent, pk=s.validated_data["event"], attempt=attempt)
        a = Annotation.objects.create(attempt=attempt, event=event, author=request.user, text=s.validated_data["text"])
        record(request.user, "monitoring.annotation_added", request=request, target=attempt)
        return Response({"id": str(a.id)}, status=201)


class AttemptReportView(APIView):
    """Unified, explainable timeline: lifecycle markers, events, answers, annotations and review decisions."""

    permission_classes = [IsInstructor]

    def get(self, request, pk):
        attempt = get_object_or_404(owned(Attempt.objects.select_related("exam", "student"), request.user), pk=pk)
        record(request.user, "monitoring.report_viewed", request=request, target=attempt)
        items = [{"kind": "marker", "at": attempt.started_at.isoformat(), "label": "attempt_started"}]
        if attempt.submitted_at:
            items.append({"kind": "marker", "at": attempt.submitted_at.isoformat(), "label": f"attempt_{attempt.status}"})
        for e in attempt.events.all():
            items.append({"kind": "event", "at": e.occurred_at.isoformat(), "id": str(e.id), "event_type": e.event_type, "severity": e.severity,
                          "confidence": e.confidence, "source_module": e.source_module, "metadata": e.metadata, "review_status": e.review_status})
        order = {qid: i + 1 for i, qid in enumerate(attempt.question_order)}
        changes = {}
        for r in AnswerRevision.objects.filter(attempt=attempt).order_by("saved_at"):
            q = str(r.question_id)
            if r.is_change:
                changes[q] = changes.get(q, 0) + 1
        for r in AnswerRevision.objects.filter(attempt=attempt, is_first=True):
            items.append({"kind": "answer", "at": r.saved_at.isoformat(), "question_number": order.get(str(r.question_id)), "changes": changes.get(str(r.question_id), 0)})
        for a in attempt.annotations.select_related("author"):
            items.append({"kind": "annotation", "at": a.created_at.isoformat(), "id": str(a.id), "text": a.text, "author": a.author.full_name, "event_id": str(a.event_id) if a.event_id else None})
        for rv in EventReview.objects.filter(event__attempt=attempt).select_related("reviewer"):
            items.append({"kind": "review", "at": rv.created_at.isoformat(), "event_id": str(rv.event_id), "old": rv.old_status, "new": rv.new_status, "reviewer": rv.reviewer.full_name, "note": rv.note})
        items.sort(key=lambda i: i["at"])
        risk = RiskAssessment.objects.filter(attempt=attempt).first()
        return Response({
            "attempt": {"id": str(attempt.id), "student_name": attempt.student.full_name, "student_email": attempt.student.email, "status": attempt.status,
                        "exam_title": attempt.exam.title},
            "risk": services.risk_payload(risk) if risk else None, "disclaimer": DISCLAIMER, "items": items,
        })
