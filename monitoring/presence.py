"""Presence gate: "if we cannot see the examinee, the exam is paused".

The client is a sensor. It reports whether a face is in frame (on-device
detection, no image leaves the browser for this decision) and the server decides
whether the attempt is paused. Keeping the decision server-side means a student
cannot un-pause by reloading the page or by editing JS.

Rules
-----
* Only camera-monitored, in-progress attempts are gated (``exam.monitoring_mode
  == "camera"`` and ``REQUIRE_FACE_PRESENCE=1``).
* Missing face for ``PRESENCE_HOLD_OFF_SECONDS`` (server side, measured between
  heartbeats) pauses the attempt.
* While paused an unlock ticket is stored in the cache for ``PRESENCE_TICKET_TTL``
  seconds; the student may resume only after a heartbeat reports a face.
* Pausing never extends ``expires_at``: the clock keeps running, so a long
  absence can only cost the student time.
* Every transition is recorded as a monitoring event, so the instructor sees the
  timeline and the number of times the student disappeared (strikes).
"""

from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from attempts.models import Attempt, AttemptStatus

from . import services


def _unlock_key(attempt_id) -> str:
    return f"presence:unlock:{attempt_id}"


def gate_applies(attempt) -> bool:
    return bool(
        getattr(settings, "PRESENCE_REQUIRED", True)
        and attempt.status == AttemptStatus.IN_PROGRESS
        and attempt.exam.monitoring_mode == "camera"
    )


def payload(attempt) -> dict:
    """Everything the student UI needs to render the pause screen."""
    paused_at = attempt.paused_at
    return {
        "required": gate_applies(attempt),
        "paused": bool(paused_at),
        "paused_at": paused_at.isoformat() if paused_at else None,
        "reason": attempt.pause_reason or "",
        "paused_seconds": int((timezone.now() - paused_at).total_seconds()) if paused_at else 0,
        "strikes": attempt.presence_strikes,
        "hold_off_seconds": int(getattr(settings, "PRESENCE_HOLD_OFF_SECONDS", 5)),
        "grace_seconds": int(getattr(settings, "PRESENCE_GRACE_SECONDS", 4)),
        "max_seconds": int(getattr(settings, "PRESENCE_MAX_SECONDS", 0)),
    }


def _event(attempt, event_type, metadata=None, confidence=0.9):
    return services.record_server_event(attempt.id, event_type, metadata or {}, confidence=confidence)


def pause(attempt, reason="face_not_visible", **meta) -> Attempt:
    """Pause once (idempotent). Returns the refreshed attempt."""
    if attempt.status != AttemptStatus.IN_PROGRESS or attempt.paused_at:
        return attempt
    Attempt.objects.filter(pk=attempt.pk, paused_at__isnull=True).update(
        paused_at=timezone.now(), pause_reason=reason, presence_strikes=attempt.presence_strikes + 1
    )
    cache.delete(_unlock_key(attempt.id))
    attempt.refresh_from_db(fields=["paused_at", "pause_reason", "presence_strikes"])
    _event(attempt, "FACE_NOT_DETECTED", {"gate": "paused", **meta}, confidence=0.85)
    _broadcast(attempt)
    return attempt


def resume(attempt, reason="face_visible") -> Attempt:
    """Resume only when the gate itself had paused the attempt and a face was seen."""
    if attempt.status != AttemptStatus.IN_PROGRESS or not attempt.paused_at:
        return attempt
    if not _consume_ticket(attempt.id):
        return attempt
    paused_seconds = int((timezone.now() - attempt.paused_at).total_seconds())
    Attempt.objects.filter(pk=attempt.pk).update(paused_at=None, pause_reason="")
    attempt.refresh_from_db(fields=["paused_at", "pause_reason"])
    _event(attempt, "FACE_PRESENCE_RESTORED", {"gate": "resumed", "paused_seconds": paused_seconds, "reason": reason})
    _broadcast(attempt)
    return attempt


def grant_unlock(attempt_id, reason="face_visible") -> bool:
    """Remember that the device just reported a face, so the student may resume.

    Called from the heartbeat path (WebSocket or REST polling). Short TTL keeps
    the unlock tied to a *fresh* observation rather than a stale one.
    """
    cache.set(_unlock_key(attempt_id), reason, int(getattr(settings, "PRESENCE_TICKET_TTL", 90)))
    return True


def _consume_ticket(attempt_id) -> bool:
    return bool(cache.delete(_unlock_key(attempt_id)))


def _broadcast(attempt) -> None:
    services.broadcast(
        attempt.exam_id,
        "monitor.presence",
        {
            "presence": {
                "attempt_id": str(attempt.id),
                "paused": bool(attempt.paused_at),
                "reason": attempt.pause_reason or "",
                "strikes": attempt.presence_strikes,
                "at": timezone.now().isoformat(),
            }
        },
    )


def observe(attempt, face_present, *, face_count=None) -> dict:
    """Apply one observation from the device and return the new gate state.

    ``face_present`` is the client's on-device verdict (a sensor reading), never a
    client-side decision about the attempt. The hold-off and grace windows are
    measured on the server so a doctored clock cannot unlock anything early.
    """
    if not gate_applies(attempt):
        return {"payload": payload(attempt) if attempt.status == AttemptStatus.IN_PROGRESS else None, "changed": False}

    now = timezone.now()
    changed = False
    hold_off = timedelta(seconds=int(getattr(settings, "PRESENCE_HOLD_OFF_SECONDS", 5)))
    grace = timedelta(seconds=int(getattr(settings, "PRESENCE_GRACE_SECONDS", 4)))

    if face_present:
        grant_unlock(attempt.id)
        if attempt.paused_at:
            attempt = resume(attempt)
            changed = attempt.paused_at is None
        cache.delete(f"presence:absent_since:{attempt.id}")
    else:
        if attempt.paused_at:
            # Still absent: keep the pause. The clock is already running.
            pass
        else:
            absent_key = f"presence:absent_since:{attempt.id}"
            since = cache.get(absent_key)
            if since is None:
                cache.set(absent_key, now.timestamp(), int(hold_off.total_seconds()) + int(grace.total_seconds()) + 60)
                since = now.timestamp()
            if now.timestamp() - float(since) >= hold_off.total_seconds():
                attempt = pause(attempt, "face_not_visible", face_count=face_count)
                changed = attempt.paused_at is not None
    state = payload(attempt)
    state["changed"] = changed
    return state


def maybe_auto_submit(attempt) -> Attempt:
    """Optional policy: a student who stays hidden past ``PRESENCE_MAX_SECONDS`` is submitted.

    ``0`` (the default) disables it: the attempt simply stays paused, which is
    the safer default for a platform where a server never accuses anyone.
    """
    limit = int(getattr(settings, "PRESENCE_MAX_SECONDS", 0))
    if not limit or not attempt.paused_at or attempt.status != AttemptStatus.IN_PROGRESS:
        return attempt
    hidden = (timezone.now() - attempt.paused_at).total_seconds()
    if hidden < limit:
        return attempt
    from attempts import services as attempt_services

    services.record_server_event(
        attempt.id, "ATTEMPT_EXPIRED_NO_PRESENCE", {"hidden_seconds": int(hidden)}, confidence=1.0
    )
    return attempt_services.finalize(attempt, AttemptStatus.SUBMITTED)
