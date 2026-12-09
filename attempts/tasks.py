from celery import shared_task
from django.utils import timezone

from .models import Attempt, AttemptStatus
from .services import GRACE, finalize


@shared_task
def auto_submit_expired():
    """Safety net: finalize attempts whose server-side deadline passed (clients may have vanished)."""
    cutoff = timezone.now() - GRACE
    ids = list(Attempt.objects.filter(status=AttemptStatus.IN_PROGRESS, expires_at__lt=cutoff).values_list("pk", flat=True))
    for pk in ids:
        finalize(Attempt.objects.get(pk=pk), AttemptStatus.EXPIRED)
    return len(ids)
