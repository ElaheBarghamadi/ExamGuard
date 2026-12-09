from django.urls import path

from . import views

urlpatterns = [
    path("monitoring/disclosure/", views.DisclosureView.as_view()),
    path("attempts/<uuid:pk>/events/", views.IngestEventsView.as_view()),
    path("attempts/<uuid:pk>/ws-ticket/", views.AttemptTicketView.as_view()),
    path("attempts/<uuid:pk>/timeline/", views.AttemptEventsListView.as_view()),
    path("attempts/<uuid:pk>/snapshots/", views.SnapshotUploadView.as_view()),
    path("attempts/<uuid:pk>/snapshots/list/", views.AttemptSnapshotsView.as_view()),
    path("attempts/<uuid:pk>/snapshot-request/", views.PendingSnapshotRequestView.as_view()),
    path("snapshots/<uuid:pk>/image/", views.SnapshotImageView.as_view()),
    path("attempts/<uuid:pk>/presence/", views.PresenceHeartbeatView.as_view()),
    path("attempts/<uuid:pk>/presence/resume/", views.ResumeAttemptView.as_view()),
    path("exams/<uuid:pk>/monitor/", views.MonitorSnapshotView.as_view()),
    path("exams/<uuid:pk>/live-snapshots/", views.ExamLiveSnapshotView.as_view()),
    path("exams/<uuid:pk>/live-preview/", views.LivePreviewView.as_view()),
    path("exams/<uuid:pk>/monitor-ticket/", views.MonitorTicketView.as_view()),
    path("exams/<uuid:pk>/request-snapshot/", views.RequestSnapshotView.as_view()),
]
