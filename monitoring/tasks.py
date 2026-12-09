from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from .models import CameraSnapshot, MonitoringEvent
from .storage import get_storage


@shared_task
def purge_old_events():
    """Retention policy: delete monitoring event metadata older than MONITORING_RETENTION_DAYS."""
    cutoff = timezone.now() - timedelta(days=settings.MONITORING_RETENTION_DAYS)
    deleted, _ = MonitoringEvent.objects.filter(occurred_at__lt=cutoff).delete()
    return deleted


@shared_task
def purge_old_snapshots():
    """Delete camera evidence older than the same retention window, bytes included.

    Deleting the row alone would leave orphan files in storage, so the backend is
    asked to remove each object first (failures are tolerated and re-tried next run).
    """
    cutoff = timezone.now() - timedelta(days=settings.MONITORING_RETENTION_DAYS)
    storage = get_storage()
    count = 0
    for snapshot in CameraSnapshot.objects.filter(captured_at__lt=cutoff).iterator(chunk_size=200):
        try:
            storage.delete(snapshot.image.name)
        except Exception:
            pass
        snapshot.delete()
        count += 1
    return count
