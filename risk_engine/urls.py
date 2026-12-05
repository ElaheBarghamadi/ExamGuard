from django.urls import path

from . import views

urlpatterns = [
    path("monitoring/events/<uuid:pk>/review/", views.EventReviewView.as_view()),
    path("attempts/<uuid:pk>/annotations/", views.AnnotationView.as_view()),
    path("attempts/<uuid:pk>/report/", views.AttemptReportView.as_view()),
]
