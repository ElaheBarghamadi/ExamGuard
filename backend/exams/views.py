from django.db.models import ProtectedError
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsInstructor
from attempts.models import Attempt, AttemptStatus
from audit.services import record
from config.errors import Conflict
from questions.serializers import QuestionSerializer

from .models import Category, Exam, ExamStatus
from .serializers import CategorySerializer, ExamSerializer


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
