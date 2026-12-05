import pytest
from rest_framework.test import APIClient

from accounts.models import Role, User
from audit.models import AuditLog, ImmutableRecordError
from audit.services import record

pytestmark = pytest.mark.django_db
PW = "Str0ng-pass-123!"


def make(email, role):
    return User.objects.create_user(email=email, password=PW, full_name="Test", role=role)


def authed(email):
    api = APIClient()
    r = api.post("/api/v1/auth/token/", {"email": email, "password": PW}, format="json")
    assert r.status_code == 200, r.content
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
    return api


def test_register_always_creates_student_even_if_role_sent():
    r = APIClient().post(
        "/api/v1/auth/register/",
        {"email": "A@Example.com", "full_name": "A", "password": PW, "role": "admin"},
        format="json",
    )
    assert r.status_code == 201, r.content
    assert User.objects.get(email="a@example.com").role == Role.STUDENT
    assert "password" not in r.data


def test_register_rejects_weak_password_and_duplicate_email():
    api = APIClient()
    weak = api.post("/api/v1/auth/register/", {"email": "w@e.com", "full_name": "W", "password": "12345678"}, format="json")
    assert weak.status_code == 400
    make("dup@example.com", Role.STUDENT)
    dup = api.post("/api/v1/auth/register/", {"email": "DUP@example.com", "full_name": "D", "password": PW}, format="json")
    assert dup.status_code == 400


def test_registered_user_can_login_with_case_variant_email():
    api = APIClient()
    registered = api.post(
        "/api/v1/auth/register/",
        {"email": "NewUser@Example.com", "full_name": "New User", "password": PW},
        format="json",
    )
    assert registered.status_code == 201, registered.content

    login = api.post(
        "/api/v1/auth/token/",
        {"email": "  NEWUSER@example.com  ", "password": PW},
        format="json",
    )
    assert login.status_code == 200, login.content
    assert login.data["access"]


def test_login_fails_with_wrong_password():
    make("s@example.com", Role.STUDENT)
    r = APIClient().post("/api/v1/auth/token/", {"email": "s@example.com", "password": "wrong"}, format="json")
    assert r.status_code == 401


def test_me_requires_authentication():
    assert APIClient().get("/api/v1/me/").status_code == 401


def test_me_returns_profile_and_ignores_role_change():
    make("s@example.com", Role.STUDENT)
    api = authed("s@example.com")
    assert api.get("/api/v1/me/").data["email"] == "s@example.com"
    r = api.patch("/api/v1/me/", {"full_name": "New Name", "role": "admin"}, format="json")
    assert r.status_code == 200
    u = User.objects.get(email="s@example.com")
    assert u.full_name == "New Name" and u.role == Role.STUDENT


@pytest.mark.parametrize("role", [Role.STUDENT, Role.INSTRUCTOR])
def test_admin_endpoint_forbidden_for_non_admins(role):
    make("x@example.com", role)
    r = authed("x@example.com").post(
        "/api/v1/admin/users/",
        {"email": "n@example.com", "full_name": "N", "password": PW, "role": "instructor"},
        format="json",
    )
    assert r.status_code == 403


def test_admin_can_create_instructor_and_action_is_audited():
    admin = make("admin@example.com", Role.ADMIN)
    r = authed("admin@example.com").post(
        "/api/v1/admin/users/",
        {"email": "i@example.com", "full_name": "I", "password": PW, "role": "instructor"},
        format="json",
    )
    assert r.status_code == 201, r.content
    assert User.objects.get(email="i@example.com").role == Role.INSTRUCTOR
    assert AuditLog.objects.filter(action="user.created_by_admin", actor=admin).exists()


def test_audit_log_is_immutable():
    entry = record(None, "test.action")
    entry.action = "tampered"
    with pytest.raises(ImmutableRecordError):
        entry.save()
    with pytest.raises(ImmutableRecordError):
        entry.delete()
    with pytest.raises(ImmutableRecordError):
        AuditLog.objects.all().delete()
    with pytest.raises(ImmutableRecordError):
        AuditLog.objects.all().update(action="x")


def test_health_endpoint():
    assert APIClient().get("/health/").status_code == 200
