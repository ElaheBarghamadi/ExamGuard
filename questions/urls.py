from django.urls import path

from .views import QuestionDetailView

urlpatterns = [path("questions/<uuid:pk>/", QuestionDetailView.as_view())]
