from django.urls import path

from . import views

urlpatterns = [
    path("auth/register/", views.RegisterView.as_view(), name="register"),
    path("auth/token/", views.AuthTokenView.as_view(), name="token"),
    path("auth/token/refresh/", views.AuthRefreshView.as_view(), name="token-refresh"),
    path("me/", views.MeView.as_view(), name="me"),
    path("admin/users/", views.AdminCreateUserView.as_view(), name="admin-create-user"),
]
