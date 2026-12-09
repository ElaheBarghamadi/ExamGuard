from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


def health(_request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("health/", health),
    path("admin/", admin.site.urls),
    path("api/v1/", include("accounts.urls")),
    path("api/v1/", include("exams.urls")),
    path("api/v1/", include("questions.urls")),
    path("api/v1/", include("attempts.urls")),
    path("api/v1/", include("monitoring.urls")),
    path("api/v1/", include("risk_engine.urls")),
    path("api/v1/", include("network_intelligence.urls")),
    path("", include("ui.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema")),
]
