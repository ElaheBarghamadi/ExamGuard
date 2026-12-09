from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsInstructor, IsStudent
from audit.services import record
from exams.models import Exam
from network_intelligence import services as net
from network_intelligence.tasks import correlate_exam
from questions.models import QuestionType

from . import services
from .models import Attempt, AttemptStatus
from .serializers import AnswerInputSerializer, GradeInputSerializer, StartInputSerializer


class _AttemptErrors(APIView):
    """Maps service-layer AttemptError to JSON responses."""

    def handle_exception(self, exc):
        if isinstance(exc, services.AttemptError):
            return Response({"code": exc.code, "detail": exc.message}, status=exc.status)
        return super().handle_exception(exc)


class StudentExamListView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        now = timezone.now()
        exams = (
            Exam.objects.visible_to_student(request.user)
            .filter(Q(ends_at__isnull=True) | Q(ends_at__gte=now))
            .annotate(used=Count("attempts", filter=Q(attempts__student=request.user)))
            .order_by("starts_at")
        )
        active = {
            a.exam_id: str(a.id)
            for a in Attempt.objects.filter(student=request.user, status=AttemptStatus.IN_PROGRESS)
        }
        return Response([
            {
                "id": str(e.id), "title": e.title, "description": e.description, "status": e.status,
                "duration_minutes": e.duration_minutes, "starts_at": e.starts_at, "ends_at": e.ends_at,
                "max_attempts": e.max_attempts, "attempts_used": e.used, "requires_code": bool(e.access_code),
                "is_open": e.is_open(now), "active_attempt": active.get(e.id),
                "monitoring_mode": e.monitoring_mode, "audio_monitoring": e.audio_monitoring,
                "question_count": e.questions.count(),
                "total_points": str(sum((q.points for q in e.questions.all()), 0)),
                "passing_score": str(e.passing_score),
            }
            for e in exams
        ])


class StartAttemptView(_AttemptErrors):
    permission_classes = [IsStudent]

    def post(self, request, exam_id):
        s = StartInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        attempt, created = services.start_attempt(
            exam_id, request.user, s.validated_data["access_code"], s.validated_data["consent_version"]
        )
        if created:
            record(request.user, "attempt.started", request=request, target=attempt)
            net.observe_ip(attempt.id, net.request_ip(request), "start")
            correlate_exam.delay(str(attempt.exam_id))
        return Response(services.attempt_payload(attempt), status=201 if created else 200)


class _OwnAttempt(_AttemptErrors):
    permission_classes = [IsStudent]

    def get_attempt(self, request, pk):
        return get_object_or_404(Attempt.objects.select_related("exam"), pk=pk, student=request.user)


class AttemptDetailView(_OwnAttempt):
    def get(self, request, pk):
        attempt = self.get_attempt(request, pk)
        if attempt.status == AttemptStatus.IN_PROGRESS and timezone.now() >= attempt.expires_at + services.GRACE:
            attempt = services.finalize(attempt, AttemptStatus.EXPIRED)
        return Response(services.attempt_payload(attempt))


class AnswerView(_OwnAttempt):
    def put(self, request, pk):
        attempt = self.get_attempt(request, pk)
        s = AnswerInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.save_answer(attempt, s.validated_data)
        net.observe_ip(attempt.id, net.request_ip(request), "rest")
        remaining = max(0, int((attempt.expires_at - timezone.now()).total_seconds()))
        return Response({"saved": True, "remaining_seconds": remaining})


class SubmitView(_OwnAttempt):
    def post(self, request, pk):
        attempt = self.get_attempt(request, pk)
        if attempt.status == AttemptStatus.IN_PROGRESS:
            # A submit arriving after the server deadline is an expiry, not a
            # valid on-time submission.
            services.ensure_active(attempt)
            attempt = services.finalize(attempt, AttemptStatus.SUBMITTED)
            record(request.user, "attempt.submitted", request=request, target=attempt)
        return Response(services.attempt_payload(attempt))


class StudentAttemptListView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        rows = Attempt.objects.filter(student=request.user).select_related("exam").order_by("-started_at")
        return Response([
            {"id": str(a.id), "exam": {"id": str(a.exam_id), "title": a.exam.title}, "attempt_number": a.attempt_number,
             "status": a.status, "started_at": a.started_at, "result": services.result_payload(a)}
            for a in rows
        ])


class _InstructorAttempt(_AttemptErrors):
    permission_classes = [IsInstructor]

    def get_attempt(self, request, pk):
        qs = Attempt.objects.select_related("exam", "student")
        if request.user.role != "admin":
            qs = qs.filter(exam__owner=request.user)
        return get_object_or_404(qs, pk=pk)


class ReviewView(_InstructorAttempt):
    def get(self, request, pk):
        attempt = self.get_attempt(request, pk)
        answers = {a.question_id: a for a in attempt.answers.all()}
        items = []
        for q in attempt.exam.questions.prefetch_related("choices"):
            a = answers.get(q.id)
            items.append({
                "id": str(q.id), "type": q.type, "text": q.text, "points": str(q.points),
                "tf_answer": q.tf_answer, "accepted_answers": q.accepted_answers,
                "choices": [{"id": str(c.id), "text": c.text, "is_correct": c.is_correct} for c in q.choices.all()],
                "answer": None if a is None else {
                    "selected_choice": str(a.selected_choice_id) if a.selected_choice_id else None,
                    "text_value": a.text_value, "bool_value": a.bool_value,
                    "points_awarded": None if a.points_awarded is None else str(a.points_awarded), "feedback": a.feedback,
                },
                "manual": q.type == QuestionType.DESCRIPTIVE,
            })
        return Response({
            "id": str(attempt.id), "student": attempt.student.email, "status": attempt.status,
            "score": None if attempt.score is None else str(attempt.score), "max_score": str(attempt.max_score),
            "needs_grading": attempt.needs_grading, "questions": items,
        })


class GradeView(_InstructorAttempt):
    def post(self, request, pk):
        attempt = self.get_attempt(request, pk)
        s = GradeInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.manual_grade(attempt, s.validated_data["grades"])
        attempt.refresh_from_db()
        record(request.user, "attempt.graded", request=request, target=attempt, score=str(attempt.score))
        return Response({"score": str(attempt.score), "max_score": str(attempt.max_score), "needs_grading": attempt.needs_grading})
