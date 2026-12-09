from rest_framework.test import APIClient

from accounts.models import User

PW = "Str0ng-pass-123!"


def make_user(email, role):
    return User.objects.create_user(email=email, password=PW, full_name=email.split("@")[0], role=role)


def client_for(user):
    api = APIClient()
    r = api.post("/api/v1/auth/token/", {"email": user.email, "password": PW}, format="json")
    assert r.status_code == 200, r.content
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
    return api
