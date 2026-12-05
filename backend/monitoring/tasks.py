from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from .models import MonitoringEvent


@shared_task
def purge_old_events():
    """Retention policy: delete monitoring event metadata older than MONITORING_RETENTION_DAYS."""
    cutoff = timezone.now() - timedelta(days=settings.MONITORING_RETENTION_DAYS)
    deleted, _ = MonitoringEvent.objects.filter(occurred_at__lt=cutoff).delete()
    return deleted
