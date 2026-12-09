from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CalendarView,
    CategoryViewSet,
    ExamViewSet,
    InstructorDashboardView,
    SharedExamView,
    StatisticsView,
)

router = DefaultRouter()
router.register("exams", ExamViewSet, basename="exam")
router.register("categories", CategoryViewSet, basename="category")

urlpatterns = [
    path("instructor/dashboard/", InstructorDashboardView.as_view()),
    path("instructor/statistics/", StatisticsView.as_view()),
    path("instructor/calendar/", CalendarView.as_view()),
    path("shared-exams/<str:token>/", SharedExamView.as_view(), name="shared-exam"),
] + router.urls
