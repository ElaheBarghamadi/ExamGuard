import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class AttemptStatus(models.TextChoices):
    IN_PROGRESS = "in_progress", "در حال انجام"
    SUBMITTED = "submitted", "ثبت‌شده"
    EXPIRED = "expired", "پایان زمان (ثبت خودکار)"


class Attempt(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    exam = models.ForeignKey("exams.Exam", on_delete=models.PROTECT, related_name="attempts")
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="attempts")
    attempt_number = models.PositiveIntegerField()
    status = models.CharField(max_length=12, choices=AttemptStatus.choices, default=AttemptStatus.IN_PROGRESS, db_index=True)
    started_at = models.DateTimeField()
    expires_at = models.DateTimeField()  # authoritative server-side deadline
    submitted_at = models.DateTimeField(null=True, blank=True)
    score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    max_score = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    needs_grading = models.BooleanField(default=False)
    start_ip = models.GenericIPAddressField(null=True, blank=True)
    last_ip = models.GenericIPAddressField(null=True, blank=True)
    question_order = models.JSONField(default=list)
    option_orders = models.JSONField(default=dict)
    # Paused while the proctor could not see a face. Timers keep running: the
    # deadline is authoritative and never extended, so pausing can only cost time.
    paused_at = models.DateTimeField(null=True, blank=True)
    pause_reason = models.CharField(max_length=40, blank=True)
    presence_strikes = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["exam", "student", "attempt_number"], name="uniq_attempt_number"),
            models.UniqueConstraint(
                fields=["exam", "student"], condition=Q(status="in_progress"), name="one_active_attempt"
            ),
        ]


class Answer(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    attempt = models.ForeignKey(Attempt, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey("questions.Question", on_delete=models.PROTECT, related_name="answers")
    selected_choice = models.ForeignKey("questions.Choice", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    text_value = models.TextField(blank=True)
    bool_value = models.BooleanField(null=True, blank=True)
    points_awarded = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    feedback = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["attempt", "question"], name="uniq_answer_per_question")]


class AnswerRevision(models.Model):
    """Lightweight log used by behavioural analysis: first answer per question and changes of choice answers."""

    attempt = models.ForeignKey(Attempt, on_delete=models.CASCADE, related_name="revisions")
    question = models.ForeignKey("questions.Question", on_delete=models.CASCADE, related_name="+")
    saved_at = models.DateTimeField(auto_now_add=True)
    is_first = models.BooleanField(default=False)
    is_change = models.BooleanField(default=False)
