from django.conf import settings
from django.core.cache import cache
from django.db import transaction

from attempts.models import Attempt
from audit.services import record
from monitoring import services as mon
from monitoring.models import MonitoringEvent

from .models import EventReview, RiskAssessment
from .scoring import compute_risk, merge_config

DEBOUNCE_S = 3


def schedule_recalc(attempt_id):
    """Coalesce bursts: at most one pending recalculation per attempt per DEBOUNCE_S window (always inline in eager mode)."""
    from .tasks import recalculate_risk

    if settings.CELERY_TASK_ALWAYS_EAGER:
        recalculate_risk.delay(str(attempt_id))
    elif cache.add(f"risk:pending:{attempt_id}", 1, DEBOUNCE_S):
        recalculate_risk.apply_async(args=[str(attempt_id)], countdown=DEBOUNCE_S)


def risk_payload(r: RiskAssessment) -> dict:
    return {"attempt_id": str(r.attempt_id), "score": r.score, "level": r.level, "summary": r.summary,
            "contributions": r.contributions, **r.details}


def recalculate(attempt_id):
    attempt = Attempt.objects.select_related("exam").get(pk=attempt_id)
    cfg = merge_config(attempt.exam.risk_config)
    rows = MonitoringEvent.objects.filter(attempt=attempt).values("event_type", "severity", "confidence", "occurred_at", "metadata", "review_status")
    result = compute_risk(
        [{"type": r["event_type"], "severity": r["severity"], "confidence": r["confidence"], "occurred_at": r["occurred_at"],
          "metadata": r["metadata"], "review_status": r["review_status"]} for r in rows], cfg,
    )
    details = {k: result[k] for k in ("correlated_events_merged", "excluded_by_review", "config_version", "thresholds", "disclaimer")}
    obj, _ = RiskAssessment.objects.update_or_create(
        attempt=attempt, defaults={"score": result["score"], "level": result["level"], "contributions": result["contributions"],
                                   "summary": result["summary"], "details": details},
    )
    mon.broadcast(attempt.exam_id, "monitor.risk", {"risk": {"attempt_id": str(attempt.id), "score": obj.score, "level": obj.level}})
    return obj


@transaction.atomic
def review_event(event, reviewer, new_status, note="", request=None):
    # Serialize concurrent reviews and keep the immutable review log in sync
    # with the event's current status.
    event = MonitoringEvent.objects.select_for_update().get(pk=event.pk)
    old = event.review_status
    EventReview.objects.create(event=event, reviewer=reviewer, old_status=old, new_status=new_status, note=note)
    MonitoringEvent.objects.filter(pk=event.pk).update(review_status=new_status)
    record(reviewer, "monitoring.event_reviewed", request=request, target=event, old=old, new=new_status)
    schedule_recalc(event.attempt_id)
