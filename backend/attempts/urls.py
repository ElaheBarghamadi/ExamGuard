from django.urls import path

from . import views

urlpatterns = [
    path("student/exams/", views.StudentExamListView.as_view()),
    path("student/exams/<uuid:exam_id>/start/", views.StartAttemptView.as_view()),
    path("student/attempts/", views.StudentAttemptListView.as_view()),
    path("attempts/<uuid:pk>/", views.AttemptDetailView.as_view()),
    path("attempts/<uuid:pk>/answers/", views.AnswerView.as_view()),
    path("attempts/<uuid:pk>/submit/", views.SubmitView.as_view()),
    path("attempts/<uuid:pk>/review/", views.ReviewView.as_view()),
    path("attempts/<uuid:pk>/grade/", views.GradeView.as_view()),
]
