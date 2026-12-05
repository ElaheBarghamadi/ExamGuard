import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class ExamStatus(models.TextChoices):
    DRAFT = "draft", "پیش‌نویس"
    PUBLISHED = "published", "منتشرشده"
    ARCHIVED = "archived", "بایگانی"


class MonitoringMode(models.TextChoices):
    OFF = "off", "بدون پایش"
    BROWSER = "browser", "پایش مرورگر"
    CAMERA = "camera", "پایش مرورگر و دوربین"


class Category(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="exam_categories")
    name = models.CharField(max_length=100)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "name"], name="uniq_category_per_owner")]

    def __str__(self):
        return self.name


class ExamQuerySet(models.QuerySet):
    def visible_to_student(self, user):
        """Published exams that are public (no organization) or belong to the student's organization."""
        return self.filter(status=ExamStatus.PUBLISHED).filter(
            Q(organization__isnull=True) | Q(organization_id=user.organization_id)
        )


class Exam(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="owned_exams")
    organization = models.ForeignKey("organizations.Organization", null=True, blank=True, on_delete=models.SET_NULL)
    category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.SET_NULL)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    duration_minutes = models.PositiveIntegerField()
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    max_attempts = models.PositiveIntegerField(default=1)
    shuffle_questions = models.BooleanField(default=False)
    shuffle_options = models.BooleanField(default=False)
    passing_score = models.DecimalField(max_digits=5, decimal_places=2, default=50)  # percent 0-100
    access_code = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=12, choices=ExamStatus.choices, default=ExamStatus.DRAFT, db_index=True)
    results_published = models.BooleanField(default=False)
    monitoring_mode = models.CharField(max_length=10, choices=MonitoringMode.choices, default=MonitoringMode.OFF)
    audio_monitoring = models.BooleanField(default=False)  # optional on-device audio-activity detection (metadata only)
    risk_config = models.JSONField(null=True, blank=True)  # optional overrides: {"weights": {...}, "thresholds": {...}}
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ExamQuerySet.as_manager()

    def is_open(self, now):
        return (
            self.status == ExamStatus.PUBLISHED
            and (self.starts_at is None or self.starts_at <= now)
            and (self.ends_at is None or now <= self.ends_at)
        )

    def __str__(self):
        return self.title
