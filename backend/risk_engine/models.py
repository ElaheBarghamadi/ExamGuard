import uuid

from django.conf import settings
from django.db import models

from audit.models import AppendOnlyModel
from monitoring.models import ReviewStatus


class RiskAssessment(models.Model):
    attempt = models.OneToOneField("attempts.Attempt", on_delete=models.CASCADE, related_name="risk")
    score = models.FloatField()
    level = models.CharField(max_length=10)
    contributions = models.JSONField(default=list)
    summary = models.TextField(blank=True)
    details = models.JSONField(default=dict)  # merged/excluded counts, thresholds, config version, disclaimer
    computed_at = models.DateTimeField(auto_now=True)


class EventReview(AppendOnlyModel):
    """Immutable log of instructor decisions on events."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("monitoring.MonitoringEvent", on_delete=models.CASCADE, related_name="reviews")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    old_status = models.CharField(max_length=20, choices=ReviewStatus.choices)
    new_status = models.CharField(max_length=20, choices=ReviewStatus.choices)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Annotation(AppendOnlyModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    attempt = models.ForeignKey("attempts.Attempt", on_delete=models.CASCADE, related_name="annotations")
    event = models.ForeignKey("monitoring.MonitoringEvent", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    text = models.TextField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
