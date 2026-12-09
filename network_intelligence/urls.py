from django.urls import path

from .views import NetworkReportView

urlpatterns = [path("exams/<uuid:pk>/network-report/", NetworkReportView.as_view())]
