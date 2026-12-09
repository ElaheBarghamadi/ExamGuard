from rest_framework import generics

from accounts.permissions import IsInstructor
from config.errors import Conflict

from .models import Question
from .serializers import QuestionSerializer


class QuestionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = QuestionSerializer
    permission_classes = [IsInstructor]
    queryset = Question.objects.all()

    def get_queryset(self):
        qs = Question.objects.select_related("exam").prefetch_related("choices")
        u = self.request.user
        return qs if u.role == "admin" else qs.filter(exam__owner=u)

    def _guard(self):
        if self.get_object().exam.attempts.exists():
            raise Conflict("پس از شروع اولین تلاش، سوالات قابل تغییر نیستند.")

    def perform_update(self, serializer):
        self._guard()
        serializer.save()

    def perform_destroy(self, instance):
        self._guard()
        instance.delete()
