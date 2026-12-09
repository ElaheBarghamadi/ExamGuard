import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from .events import EVENT_META, SEVERITIES


class ReviewStatus(models.TextChoices):
    PENDING = "pending", "در انتظار بررسی"
    CONFIRMED = "confirmed_concern", "نگرانی تأیید شد"
    FALSE_POSITIVE = "false_positive", "هشدار نادرست"
    NEEDS_REVIEW = "needs_review", "نیازمند بررسی بیشتر"
    DISMISSED = "dismissed", "رد شد"


class MonitoringEvent(models.Model):
    """A probabilistic signal. Never proof of misconduct."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    exam = models.ForeignKey("exams.Exam", on_delete=models.CASCADE, related_name="monitoring_events")
    attempt = models.ForeignKey("attempts.Attempt", on_delete=models.CASCADE, related_name="events")
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    client_event_id = models.UUIDField(null=True, blank=True)  # idempotency key for replay protection
    event_type = models.CharField(max_length=40, choices=[(t, t) for t in EVENT_META], db_index=True)
    severity = models.CharField(max_length=10, choices=[(s, s) for s in SEVERITIES])
    confidence = models.FloatField(default=1.0)
    source_module = models.CharField(max_length=20)  # face | camera | browser | network | system | server
    sequence = models.PositiveIntegerField(null=True, blank=True)
    client_timestamp = models.DateTimeField(null=True, blank=True)
    occurred_at = models.DateTimeField(db_index=True)  # server-trusted time used on timelines
    received_at = models.DateTimeField(auto_now_add=True)
    metadata = models.JSONField(default=dict, blank=True)
    review_status = models.CharField(max_length=20, choices=ReviewStatus.choices, default=ReviewStatus.PENDING)

    class Meta:
        ordering = ["occurred_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "client_event_id"], condition=Q(client_event_id__isnull=False), name="uniq_client_event"
            )
        ]
        indexes = [models.Index(fields=["exam", "occurred_at"])]


class MonitoringConsent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    attempt = models.ForeignKey("attempts.Attempt", on_delete=models.CASCADE, related_name="consents")
    disclosure_version = models.CharField(max_length=40)
    mode = models.CharField(max_length=10)
    audio = models.BooleanField(default=False)
    accepted_at = models.DateTimeField(auto_now_add=True)


def snapshot_upload_path(instance, filename):
    """Snapshots are stored per attempt; the original client filename is never trusted."""
    return f"proctoring/{instance.attempt_id}/{instance.id}.jpg"


class CameraSnapshot(models.Model):
    """One frame captured on the examinee's device during a camera-monitored attempt.

    Frames are evidence for human review only. They are never analysed on the server,
    never graded, and are deleted by the retention policy (``monitoring.tasks``).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    attempt = models.ForeignKey("attempts.Attempt", on_delete=models.CASCADE, related_name="snapshots")
    exam = models.ForeignKey("exams.Exam", on_delete=models.CASCADE, related_name="snapshots")
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    image = models.FileField(upload_to=snapshot_upload_path)
    trigger = models.CharField(max_length=20, default="interval")  # interval | event | request | consent | live
    face_count = models.PositiveSmallIntegerField(null=True, blank=True)
    brightness = models.FloatField(null=True, blank=True)
    size_bytes = models.PositiveIntegerField(default=0)
    captured_at = models.DateTimeField(db_index=True)  # server-corrected capture time
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-captured_at"]
        indexes = [models.Index(fields=["attempt", "-captured_at"])]
