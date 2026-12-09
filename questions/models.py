import uuid

from django.db import models


class QuestionType(models.TextChoices):
    MCQ = "mcq", "چندگزینه‌ای"
    TRUE_FALSE = "true_false", "درست/نادرست"
    SHORT = "short", "پاسخ کوتاه"
    DESCRIPTIVE = "descriptive", "تشریحی"


class Question(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    exam = models.ForeignKey("exams.Exam", on_delete=models.CASCADE, related_name="questions")
    type = models.CharField(max_length=20, choices=QuestionType.choices)
    text = models.TextField()
    points = models.DecimalField(max_digits=6, decimal_places=2)
    order = models.PositiveIntegerField(default=0)
    tf_answer = models.BooleanField(null=True, blank=True)
    accepted_answers = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["order", "id"]


class Choice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="choices")
    text = models.CharField(max_length=500)
    is_correct = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
