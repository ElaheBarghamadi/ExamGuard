import secrets

from django.db.models import ProtectedError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsInstructor
from attempts.models import Attempt, AttemptStatus
from audit.services import record
from config.errors import Conflict
from questions.serializers import QuestionSerializer

from .models import Category, Exam, ExamStatus
from .serializers import CategorySerializer, ExamSerializer
from .sharing import SHARE_MAX_AGE, exam_id_from_share_token, make_share_token


def scoped_exams(user):
    qs = Exam.objects.all()
    return qs if user.role == "admin" else qs.filter(owner=user)


class CategoryViewSet(viewsets.ModelViewSet):
    serializer_class = CategorySerializer
    permission_classes = [IsInstructor]
    queryset = Category.objects.all()

    def get_queryset(self):
        return Category.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class ExamViewSet(viewsets.ModelViewSet):
    serializer_class = ExamSerializer
    permission_classes = [IsInstructor]
    queryset = Exam.objects.all()

    def get_queryset(self):
        return scoped_exams(self.request.user).order_by("-created_at")

    def perform_create(self, serializer):
        u = self.request.user
        serializer.save(owner=u, organization=u.organization)

    def perform_update(self, serializer):
        if serializer.instance.status != ExamStatus.DRAFT:
            extra = set(serializer.validated_data) - {"title", "description", "ends_at"}
            if extra:
                raise Conflict("پس از انتشار فقط عنوان، توضیحات و زمان پایان قابل تغییر است.")
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        exam = self.get_object()
        try:
            exam.delete()
        except ProtectedError:
            raise Conflict("آزمون دارای شرکت‌کننده قابل حذف نیست؛ آن را بایگانی کنید.")
        record(request.user, "exam.deleted", request=request, title=exam.title)
        return Response(status=204)

    @action(detail=True, methods=["get", "post"], url_path="questions")
    def questions(self, request, pk=None):
        exam = self.get_object()
        if request.method == "GET":
            qs = exam.questions.prefetch_related("choices")
            return Response(QuestionSerializer(qs, many=True).data)
        if exam.attempts.exists():
            raise Conflict("پس از شروع اولین تلاش، سوالات قابل تغییر نیستند.")
        s = QuestionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(exam=exam)
        return Response(s.data, status=201)

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        exam = self.get_object()
        if exam.status != ExamStatus.DRAFT:
            raise Conflict("فقط آزمون پیش‌نویس قابل انتشار است.")
        if not exam.questions.exists():
            return Response({"detail": "آزمون باید حداقل یک سوال داشته باشد."}, status=400)
        exam.status = ExamStatus.PUBLISHED
        exam.save(update_fields=["status"])
        record(request.user, "exam.published", request=request, target=exam)
        return Response(self.get_serializer(exam).data)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        exam = self.get_object()
        exam.status = ExamStatus.ARCHIVED
        exam.save(update_fields=["status"])
        record(request.user, "exam.archived", request=request, target=exam)
        return Response(self.get_serializer(exam).data)

    @action(detail=True, methods=["post"], url_path="publish-results")
    def publish_results(self, request, pk=None):
        exam = self.get_object()
        if exam.status == ExamStatus.DRAFT:
            raise Conflict("آزمون هنوز منتشر نشده است.")
        exam.results_published = True
        exam.save(update_fields=["results_published"])
        record(request.user, "exam.results_published", request=request, target=exam)
        return Response(self.get_serializer(exam).data)

    @action(detail=True, methods=["post"], url_path="share-link")
    def share_link(self, request, pk=None):
        exam = self.get_object()
        if exam.status != ExamStatus.PUBLISHED:
            raise Conflict("لینک اشتراک‌گذاری فقط برای آزمون منتشرشده قابل ساخت است.")
        token = make_share_token(exam.id)
        record(request.user, "exam.share_link_created", request=request, target=exam)
        return Response({
            "url": request.build_absolute_uri(f"/#/join/{token}"),
            "token": token,
            "requires_code": bool(exam.access_code),
            "access_code": exam.access_code,
            "expires_in_days": SHARE_MAX_AGE.days,
        })

    @action(detail=True, methods=["post"], url_path="rotate-access-code")
    def rotate_access_code(self, request, pk=None):
        exam = self.get_object()
        exam.access_code = secrets.token_hex(4).upper()
        exam.save(update_fields=["access_code"])
        record(request.user, "exam.access_code_rotated", request=request, target=exam)
        return Response(self.get_serializer(exam).data)

    @action(detail=True, methods=["get"])
    def attempts(self, request, pk=None):
        exam = self.get_object()
        rows = exam.attempts.select_related("student").order_by("-started_at")
        return Response([
            {
                "id": str(a.id), "student_email": a.student.email, "student_name": a.student.full_name,
                "attempt_number": a.attempt_number, "status": a.status, "started_at": a.started_at,
                "submitted_at": a.submitted_at, "score": None if a.score is None else str(a.score),
                "max_score": str(a.max_score), "needs_grading": a.needs_grading,
            }
            for a in rows
        ])


class SharedExamView(APIView):
    """Public, minimal metadata for a signed share link.

    This endpoint never returns the access code, owner, organization, questions,
    answers, or participant data. Starting the attempt still goes through the
    authenticated student endpoint and all of its authorization checks.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, token):
        exam_id = exam_id_from_share_token(token)
        if exam_id is None:
            raise NotFound("لینک آزمون معتبر نیست یا منقضی شده است.")
        exam = get_object_or_404(
            Exam.objects.filter(pk=exam_id, status=ExamStatus.PUBLISHED)
        )
        now = timezone.now()
        return Response({
            "id": str(exam.id),
            "title": exam.title,
            "description": exam.description,
            "duration_minutes": exam.duration_minutes,
            "starts_at": exam.starts_at,
            "ends_at": exam.ends_at,
            "max_attempts": exam.max_attempts,
            "requires_code": bool(exam.access_code),
            "is_open": exam.is_open(now),
            "monitoring_mode": exam.monitoring_mode,
            "audio_monitoring": exam.audio_monitoring,
        })


class InstructorDashboardView(APIView):
    permission_classes = [IsInstructor]

    def get(self, request):
        exams = scoped_exams(request.user)
        attempts = Attempt.objects.filter(exam__in=exams)
        by_status = {s: exams.filter(status=s).count() for s, _ in ExamStatus.choices}
        return Response({
            "exams": {"total": exams.count(), **by_status},
            "attempts": {
                "in_progress": attempts.filter(status=AttemptStatus.IN_PROGRESS).count(),
                "finished": attempts.exclude(status=AttemptStatus.IN_PROGRESS).count(),
                "needs_grading": attempts.filter(needs_grading=True).exclude(status=AttemptStatus.IN_PROGRESS).count(),
            },
        })


class CalendarView(APIView):
    """Jalali calendar feed: exams as events + per-day agenda.

    Query: ``?start=YYYY-MM-DD&end=YYYY-MM-DD`` (Gregorian ISO bounds).
    The UI sends the Gregorian bounds of the Jalali month it is showing.
    """

    permission_classes = [IsInstructor]

    def get(self, request):
        from datetime import date as date_cls

        from . import calendar as calendar_service

        exams = scoped_exams(request.user)
        attempts = Attempt.objects.filter(exam__in=exams)
        start = end = None
        try:
            if request.query_params.get("start"):
                start = date_cls.fromisoformat(request.query_params["start"])
            if request.query_params.get("end"):
                end = date_cls.fromisoformat(request.query_params["end"])
        except ValueError:
            return Response({"code": "bad_range", "detail": "بازهٔ تاریخ نامعتبر است."}, status=400)

        rows = calendar_service.events(exams, start=start, end=end)
        day = request.query_params.get("day")
        agenda = calendar_service.day_agenda(exams, attempts, day) if day else None
        return Response(
            {
                "events": rows,
                "agenda": agenda,
                "server_time": timezone.now().isoformat(),
            }
        )


class StatisticsView(APIView):
    """Numbers for the statistics dashboard (all roles, scoped to what they can see)."""

    permission_classes = [IsInstructor]

    def get(self, request):
        from . import calendar as calendar_service

        exams = scoped_exams(request.user)
        attempts = Attempt.objects.filter(exam__in=exams)
        try:
            days = max(7, min(int(request.query_params.get("days", 30)), 365))
        except ValueError:
            days = 30
        return Response(
            {
                "stats": calendar_service.month_stats(exams, attempts, days=days),
                "trend": calendar_service.trend(attempts, days=min(days, 30)),
                "monthly": calendar_service.monthly_summary(attempts),
                "generated_at": timezone.now().isoformat(),
            }
        )
