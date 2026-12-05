from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import CategoryViewSet, ExamViewSet, InstructorDashboardView

router = DefaultRouter()
router.register("exams", ExamViewSet, basename="exam")
router.register("categories", CategoryViewSet, basename="category")

urlpatterns = [path("instructor/dashboard/", InstructorDashboardView.as_view())] + router.urls
