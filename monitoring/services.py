import secrets
import time
from datetime import timedelta

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone

from attempts.models import Attempt, AttemptStatus
from attempts.services import GRACE

from .events import CAMERA_STATES, EVENT_META, MIC_STATES
from .models import MonitoringEvent
from .serializers import EventInSerializer

MAX_CLOCK_SKEW = timedelta(minutes=10)
TICKET_TTL = 60
STATUS_TTL = 3600
ONLINE_WINDOW = 30  # seconds without heartbeat before a participant shows as offline


class ClosedError(Exception):
    pass


class SnapshotTooFrequent(Exception):
    """Raised when a device uploads frames faster than the per-attempt gate allows."""


# ---------- WebSocket tickets: short-lived, single-use ----------
def issue_ticket(ctx: dict) -> str:
    token = secrets.token_urlsafe(32)
    cache.set(f"wsticket:{token}", ctx, TICKET_TTL)
    return token


def consume_ticket(token: str):
    if not token:
        return None
    key = f"wsticket:{token}"
    ctx = cache.get(key)
    if ctx is None or not cache.delete(key):  # delete result guards against double use
        return None
    return ctx


# ---------- live status (camera / mic / connection) ----------
def _status_key(attempt_id):
    return f"mon:status:{attempt_id}"


def get_status(attempt_id) -> dict:
    return cache.get(_status_key(attempt_id)) or {}


def update_status(attempt_id, **fields) -> dict:
    st = get_status(attempt_id)
    st.update({k: v for k, v in fields.items() if v is not None})
    st["last_seen"] = time.time()
    cache.set(_status_key(attempt_id), st, STATUS_TTL)
    return st


def public_status(attempt_id, st=None) -> dict:
    st = get_status(attempt_id) if st is None else st
    last = st.get("last_seen")
    if last is None:
        conn = "unknown"
    else:
        conn = "online" if st.get("ws") and time.time() - last < ONLINE_WINDOW else "offline"
    return {
        "attempt_id": str(attempt_id), "camera": st.get("camera", "unknown"), "face": st.get("face"),
        "microphone": st.get("microphone", "off"), "connection": conn, "last_seen": last,
    }


def record_heartbeat(attempt_id, camera, microphone, *, face_visible=None, face_count=None) -> dict:
    camera = camera if camera in CAMERA_STATES else None
    microphone = microphone if microphone in MIC_STATES else None
    update_status(attempt_id, camera=camera, microphone=microphone, ws=True, face=face_visible)
    return public_status(attempt_id)


def public_status_with_presence(attempt_id) -> dict:
    """Status for the instructor panel, including the presence gate."""
    from . import presence

    attempt = Attempt.objects.select_related("exam").filter(pk=attempt_id).first()
    status = public_status(attempt_id)
    if attempt is not None:
        status["presence"] = presence.payload(attempt)
    return status


def set_ws(attempt_id, connected: bool) -> dict:
    update_status(attempt_id, ws=connected)
    return public_status(attempt_id)


# ---------- attempts ----------
def attempt_info(attempt_id):
    a = Attempt.objects.select_related("student").filter(pk=attempt_id).first()
    if a is None:
        return None
    return {"exam_id": str(a.exam_id), "student_name": a.student.full_name, "status": a.status, "open": _is_open(a)}


def _is_open(attempt) -> bool:
    """An in-progress attempt accepts live traffic only through the server grace period."""
    return attempt.status == AttemptStatus.IN_PROGRESS and timezone.now() < attempt.expires_at + GRACE


def _accepting(attempt) -> bool:
    if attempt.status == AttemptStatus.IN_PROGRESS:
        return _is_open(attempt)
    return bool(attempt.submitted_at and timezone.now() - attempt.submitted_at < GRACE)


def event_payload(e: MonitoringEvent) -> dict:
    return {
        "id": str(e.id), "attempt_id": str(e.attempt_id), "student_name": e.student.full_name,
        "event_type": e.event_type, "severity": e.severity, "confidence": e.confidence,
        "occurred_at": e.occurred_at.isoformat(), "source_module": e.source_module,
        "metadata": e.metadata, "review_status": e.review_status,
    }


def ingest_events(attempt_id, raw_events) -> dict:
    """Validate and store a batch idempotently. Safe to call with replays, duplicates and out-of-order events."""
    attempt = Attempt.objects.select_related("student").get(pk=attempt_id)
    if not _accepting(attempt):
        raise ClosedError()
    now = timezone.now()
    result = {"accepted": [], "duplicates": [], "rejected": [], "new_events": []}
    if not isinstance(raw_events, list) or not 0 < len(raw_events) <= 50:
        result["rejected"].append({"id": None, "error": "bad_batch"})
        return result

    valid = []
    for raw in raw_events:
        s = EventInSerializer(data=raw)
        if s.is_valid():
            valid.append(s.validated_data)
        else:
            rid = raw.get("client_event_id") if isinstance(raw, dict) else None
            result["rejected"].append({"id": rid, "error": "invalid_event"})
    ids = [v["client_event_id"] for v in valid]
    existing = set(MonitoringEvent.objects.filter(attempt=attempt, client_event_id__in=ids).values_list("client_event_id", flat=True))

    seen = set()
    for v in valid:
        cid = v["client_event_id"]
        if cid in existing or cid in seen:
            result["duplicates"].append(str(cid))
            continue
        seen.add(cid)
        severity, module = EVENT_META[v["event_type"]]
        meta = dict(v["metadata"])
        ts = v["client_timestamp"]
        if abs(ts - now) > MAX_CLOCK_SKEW or ts > now + timedelta(seconds=5):
            meta["clock_skew_seconds"] = int((ts - now).total_seconds())
            occurred = now
        else:
            occurred = ts
        try:
            with transaction.atomic():
                ev = MonitoringEvent.objects.create(
                    exam_id=attempt.exam_id, attempt=attempt, student=attempt.student, client_event_id=cid,
                    event_type=v["event_type"], severity=severity, confidence=v["confidence"], source_module=module,
                    sequence=v["sequence"], client_timestamp=ts, occurred_at=occurred, metadata=meta,
                )
        except IntegrityError:
            # A concurrent replay may have inserted this idempotency key after
            # the existence check above. Treat that as a duplicate, not a 500.
            if not MonitoringEvent.objects.filter(attempt=attempt, client_event_id=cid).exists():
                raise
            result["duplicates"].append(str(cid))
            continue
        result["accepted"].append(str(cid))
        result["new_events"].append(event_payload(ev))
    if result["accepted"]:
        update_status(attempt_id)
        from risk_engine.services import schedule_recalc

        schedule_recalc(attempt_id)
    return result


def record_server_event(attempt_id, event_type, metadata=None, confidence=1.0, source="server", require_open=True):
    """Server-originated event (websocket dropped, IP change, behavioural analysis...). Severity comes from EVENT_META.
    Returns the payload, or None if the attempt is closed and require_open is set."""
    attempt = Attempt.objects.select_related("student").get(pk=attempt_id)
    if require_open and not _is_open(attempt):
        return None
    severity, _ = EVENT_META[event_type]
    ev = MonitoringEvent.objects.create(
        exam_id=attempt.exam_id, attempt=attempt, student=attempt.student, event_type=event_type, severity=severity,
        confidence=confidence, source_module=source, occurred_at=timezone.now(), metadata=metadata or {},
    )
    return event_payload(ev)


# ---------- broadcast to instructors watching an exam ----------
def exam_group(exam_id) -> str:
    return f"exam_{exam_id}"


def broadcast(exam_id, kind: str, payload: dict):
    """kind: 'monitor.event' | 'monitor.status' | 'monitor.snapshot' | 'monitor.presence'."""
    layer = get_channel_layer()
    if layer is not None:
        async_to_sync(layer.group_send)(exam_group(exam_id), {"type": kind, **payload})


def attempt_group(attempt_id) -> str:
    """Group for on-demand instructions pushed to one examinee's open socket."""
    return f"attempt_{attempt_id}"


SNAPSHOT_REQUEST_TTL = 120


def flag_snapshot_request(attempt_id) -> None:
    """Mark "an instructor wants a frame now" so a WSGI-only host can deliver it by polling."""
    cache.set(f"snapreq:{attempt_id}", time.time(), SNAPSHOT_REQUEST_TTL)


def take_snapshot_request(attempt_id) -> bool:
    """True once per instructor request (single-use), False otherwise."""
    return bool(cache.delete(f"snapreq:{attempt_id}"))


def request_snapshot(attempt_id, reason="instructor_request") -> bool:
    """Ask a connected examinee device for a fresh frame. False when it is not connected."""
    from .consumers import attempt_group as _group

    layer = get_channel_layer()
    if layer is None:
        return False
    async_to_sync(layer.group_send)(_group(attempt_id), {"type": "attempt.snapshot_request", "reason": reason})
    return True


LIVE_PREVIEW_TTL = 45
LIVE_PREVIEW_DEFAULT_SECONDS = 30


def request_live_preview(attempt_id, seconds=LIVE_PREVIEW_DEFAULT_SECONDS) -> bool:
    """Ask a device to stream small frames for a while (instructor "watch now").

    A cache flag covers hosts without WebSockets: the device polls it and starts
    streaming on its own, so the instructor never has to wait 90 seconds for the
    periodic snapshot.
    """
    from .consumers import attempt_group as _group

    seconds = max(5, min(int(seconds or LIVE_PREVIEW_DEFAULT_SECONDS), 120))
    cache.set(f"livepreview:{attempt_id}", seconds, LIVE_PREVIEW_TTL)
    layer = get_channel_layer()
    if layer is None:
        return False
    async_to_sync(layer.group_send)(
        _group(attempt_id), {"type": "attempt.live_preview", "seconds": seconds}
    )
    return True


def take_live_preview(attempt_id):
    """Seconds of streaming requested by an instructor, once (or None)."""
    value = cache.get(f"livepreview:{attempt_id}")
    if value is None:
        return None
    if not cache.delete(f"livepreview:{attempt_id}"):
        return None
    return int(value)


def deliver_snapshot_request(attempt_id) -> bool:
    """Push over the socket when possible and always leave a polling flag behind."""
    flag_snapshot_request(attempt_id)
    return request_snapshot(attempt_id)


# ---------- camera snapshots (evidence for human review) ----------
SNAPSHOT_THROTTLE_SECONDS = 2  # per attempt, protects storage from a busy loop


def snapshot_payload(s) -> dict:
    return {
        "id": str(s.id),
        "attempt_id": str(s.attempt_id),
        "student_name": s.student.full_name,
        "trigger": s.trigger,
        "face_count": s.face_count,
        "brightness": s.brightness,
        "captured_at": s.captured_at.isoformat(),
    }


def store_snapshot(attempt_id, data: bytes, *, trigger="interval", face_count=None, brightness=None, captured_at=None) -> dict:
    """Validate and persist one frame. Raises ``ClosedError`` for a closed attempt,
    ``SnapshotTooFrequent`` for uploads that arrive faster than the gate, and
    ``images.ImageError`` for an unusable upload."""

    from . import images
    from .models import CameraSnapshot
    from .storage import get_storage

    attempt = Attempt.objects.select_related("student").get(pk=attempt_id)
    if not _accepting(attempt):
        raise ClosedError()
    info = images.probe(data)
    now = timezone.now()
    stamp = captured_at if captured_at and abs(captured_at - now) < MAX_CLOCK_SKEW else now

    # Cheap rate limit: one frame per attempt every couple of seconds.
    if not cache.add(f"snapgate:{attempt_id}", 1, SNAPSHOT_THROTTLE_SECONDS):
        raise SnapshotTooFrequent()

    snapshot = CameraSnapshot(
        attempt=attempt, exam_id=attempt.exam_id, student_id=attempt.student_id,
        trigger=trigger, face_count=face_count, brightness=brightness,
        size_bytes=info["size_bytes"], captured_at=stamp,
    )
    name = f"proctoring/{attempt.id}/{snapshot.id}.jpg"
    try:
        get_storage().save(name, data)
    except Exception:
        cache.delete(f"snapgate:{attempt_id}")
        raise
    snapshot.image.name = name
    snapshot.save()
    return snapshot_payload(snapshot)


def snapshot_payload_with_url(snapshot, viewer_can_presign=True) -> dict:
    from .storage import get_storage

    payload = snapshot_payload(snapshot)
    url = None
    if viewer_can_presign:
        try:
            url = get_storage().presigned_url(snapshot.image.name)
        except Exception:
            url = None
    payload["url"] = url
    return payload


def read_snapshot(snapshot) -> bytes:
    from .storage import get_storage

    return get_storage().read(snapshot.image.name)


def delete_snapshot(snapshot) -> None:
    from .storage import get_storage

    try:
        get_storage().delete(snapshot.image.name)
    finally:
        snapshot.delete()
