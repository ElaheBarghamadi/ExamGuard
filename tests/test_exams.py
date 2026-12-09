from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Role, User
from attempts.models import Attempt, AttemptStatus
from attempts.tasks import auto_submit_expired
from organizations.models import Organization
from tests.helpers import client_for, make_user

pytestmark = pytest.mark.django_db


@pytest.fixture
def instructor():
    return client_for(make_user("teacher@example.com", Role.INSTRUCTOR))


@pytest.fixture
def student():
    return client_for(make_user("student@example.com", Role.STUDENT))


def exam_payload(**kw):
    base = {"title": "Midterm", "duration_minutes": 30, "max_attempts": 1, "passing_score": "50"}
    base.update(kw)
    return base


def build_exam(instructor, publish=True, **kw):
    exam = instructor.post("/api/v1/exams/", exam_payload(**kw), format="json")
    assert exam.status_code == 201, exam.content
    eid = exam.data["id"]
    qs = [
        {"type": "mcq", "text": "2+2?", "points": "2", "choices": [{"text": "3", "is_correct": False}, {"text": "4", "is_correct": True}]},
        {"type": "true_false", "text": "Sky is blue", "points": "1", "tf_answer": True},
        {"type": "short", "text": "Book (fa)", "points": "2", "accepted_answers": ["کتاب"]},
        {"type": "descriptive", "text": "Explain", "points": "5"},
    ]
    for q in qs:
        r = instructor.post(f"/api/v1/exams/{eid}/questions/", q, format="json")
        assert r.status_code == 201, r.content
    if publish:
        assert instructor.post(f"/api/v1/exams/{eid}/publish/").status_code == 200
    return eid


def answer_all_correct(student, attempt):
    for q in attempt["questions"]:
        body = {"question": q["id"]}
        if q["type"] == "mcq":
            body["selected_choice"] = next(c["id"] for c in q["choices"] if c["text"] == "4")
        elif q["type"] == "true_false":
            body["bool_value"] = True
        elif q["type"] == "short":
            body["text_value"] = "كتاب"  # Arabic kaf: must still match
        else:
            body["text_value"] = "my essay"
        assert student.put(f"/api/v1/attempts/{attempt['id']}/answers/", body, format="json").status_code == 200


def test_student_cannot_create_exam(student):
    assert student.post("/api/v1/exams/", exam_payload(), format="json").status_code == 403


def test_instructor_cannot_see_other_instructors_exam(instructor):
    eid = build_exam(instructor, publish=False)
    other = client_for(make_user("other@example.com", Role.INSTRUCTOR))
    assert other.get(f"/api/v1/exams/{eid}/").status_code == 404
    assert other.get("/api/v1/exams/").data == [] or other.get("/api/v1/exams/").data.get("results") == []


def test_publish_requires_questions_and_mcq_needs_one_correct(instructor):
    eid = instructor.post("/api/v1/exams/", exam_payload(), format="json").data["id"]
    assert instructor.post(f"/api/v1/exams/{eid}/publish/").status_code == 400
    bad = {"type": "mcq", "text": "x", "points": "1", "choices": [{"text": "a", "is_correct": True}, {"text": "b", "is_correct": True}]}
    assert instructor.post(f"/api/v1/exams/{eid}/questions/", bad, format="json").status_code == 400


def test_full_lifecycle_with_manual_grading_and_result_visibility(instructor, student):
    eid = build_exam(instructor)
    start = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    assert start.status_code == 201, start.content
    attempt = start.data
    leaked = str(attempt)
    assert "is_correct" not in leaked and "tf_answer" not in leaked and "accepted_answers" not in leaked
    answer_all_correct(student, attempt)
    done = student.post(f"/api/v1/attempts/{attempt['id']}/submit/")
    assert done.status_code == 200 and done.data["status"] == "submitted"
    assert done.data["result"]["results_available"] is False  # not published, still needs grading

    review = instructor.get(f"/api/v1/attempts/{attempt['id']}/review/").data
    assert review["score"] == "5.00" and review["needs_grading"] is True
    essay = next(q for q in review["questions"] if q["manual"])
    g = instructor.post(f"/api/v1/attempts/{attempt['id']}/grade/", {"grades": [{"question": essay["id"], "points": "3"}]}, format="json")
    assert g.status_code == 200 and g.data["score"] == "8.00" and g.data["needs_grading"] is False

    assert student.get(f"/api/v1/attempts/{attempt['id']}/").data["result"]["results_available"] is False
    assert instructor.post(f"/api/v1/exams/{eid}/publish-results/").status_code == 200
    res = student.get(f"/api/v1/attempts/{attempt['id']}/").data["result"]
    assert res["results_available"] and res["score"] == "8.00" and res["percent"] == "80.00" and res["passed"] is True


def test_grade_rejects_points_above_maximum(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    student.post(f"/api/v1/attempts/{attempt['id']}/submit/")
    essay = next(q for q in attempt["questions"] if q["type"] == "descriptive")
    r = instructor.post(f"/api/v1/attempts/{attempt['id']}/grade/", {"grades": [{"question": essay["id"], "points": "9"}]}, format="json")
    assert r.status_code == 400


def test_resume_returns_same_attempt_and_max_attempts_enforced(instructor, student):
    eid = build_exam(instructor)
    a1 = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    a2 = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    assert a2.status_code == 200 and a2.data["id"] == a1.data["id"]
    student.post(f"/api/v1/attempts/{a1.data['id']}/submit/")
    again = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    assert again.status_code == 409 and again.data["code"] == "max_attempts"


def test_access_code_and_window_enforced(instructor, student):
    eid = build_exam(instructor, access_code="s3cret")
    row = student.get("/api/v1/student/exams/").data[0]
    assert row["status"] == "published"
    assert row["question_count"] == 4
    assert row["requires_code"] is True
    assert student.post(f"/api/v1/student/exams/{eid}/start/", {"access_code": "nope"}, format="json").status_code == 403
    assert student.post(f"/api/v1/student/exams/{eid}/start/", {"access_code": "s3cret"}, format="json").status_code == 201
    future = (timezone.now() + timedelta(days=1)).isoformat()
    late = build_exam(instructor, starts_at=future)
    r = student.post(f"/api/v1/student/exams/{late}/start/", {}, format="json")
    assert r.status_code == 403 and r.data["code"] == "exam_closed"


def test_draft_exam_is_invisible_to_students(instructor, student):
    eid = build_exam(instructor, publish=False)
    assert student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").status_code == 404
    assert student.get("/api/v1/student/exams/").data == []


def test_server_timer_rejects_late_answers_and_autosubmits(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    assert 0 < attempt["remaining_seconds"] <= 1800
    Attempt.objects.filter(pk=attempt["id"]).update(expires_at=timezone.now() - timedelta(minutes=1))
    q = attempt["questions"][0]
    r = student.put(f"/api/v1/attempts/{attempt['id']}/answers/", {"question": q["id"], "bool_value": True}, format="json")
    assert r.status_code == 409 and r.data["code"] == "attempt_closed"
    assert Attempt.objects.get(pk=attempt["id"]).status == AttemptStatus.EXPIRED


def test_late_submit_expires_attempt_instead_of_accepting_it(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    Attempt.objects.filter(pk=attempt["id"]).update(expires_at=timezone.now() - timedelta(minutes=1))

    r = student.post(f"/api/v1/attempts/{attempt['id']}/submit/")

    assert r.status_code == 409 and r.data["code"] == "attempt_closed"
    saved = Attempt.objects.get(pk=attempt["id"])
    assert saved.status == AttemptStatus.EXPIRED
    assert saved.submitted_at <= saved.expires_at


def test_short_question_rejects_non_list_accepted_answers(instructor):
    eid = instructor.post("/api/v1/exams/", exam_payload(), format="json").data["id"]
    r = instructor.post(
        f"/api/v1/exams/{eid}/questions/",
        {"type": "short", "text": "x", "points": "1", "accepted_answers": "book"},
        format="json",
    )
    assert r.status_code == 400


def test_celery_task_finalizes_abandoned_attempts(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    Attempt.objects.filter(pk=attempt["id"]).update(expires_at=timezone.now() - timedelta(minutes=1))
    assert auto_submit_expired() == 1
    assert Attempt.objects.get(pk=attempt["id"]).status == AttemptStatus.EXPIRED


def test_other_student_cannot_access_attempt(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    other = client_for(make_user("s2@example.com", Role.STUDENT))
    assert other.get(f"/api/v1/attempts/{attempt['id']}/").status_code == 404
    assert other.post(f"/api/v1/attempts/{attempt['id']}/submit/").status_code == 404


def test_choice_from_another_question_rejected(instructor, student):
    eid = build_exam(instructor)
    attempt = student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").data
    mcq = next(q for q in attempt["questions"] if q["type"] == "mcq")
    r = student.put(
        f"/api/v1/attempts/{attempt['id']}/answers/",
        {"question": mcq["id"], "selected_choice": "00000000-0000-0000-0000-000000000000"}, format="json",
    )
    assert r.status_code == 400


def test_questions_locked_after_first_attempt_and_exam_not_deletable(instructor, student):
    eid = build_exam(instructor)
    student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    r = instructor.post(f"/api/v1/exams/{eid}/questions/", {"type": "descriptive", "text": "x", "points": "1"}, format="json")
    assert r.status_code == 409
    assert instructor.delete(f"/api/v1/exams/{eid}/").status_code == 409


def test_instructor_dashboard_counts(instructor, student):
    eid = build_exam(instructor)
    build_exam(instructor, publish=False)
    student.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json")
    d = instructor.get("/api/v1/instructor/dashboard/").data
    assert d["exams"]["total"] == 2 and d["exams"]["published"] == 1 and d["attempts"]["in_progress"] == 1


def test_share_link_is_signed_public_and_never_leaks_access_code(instructor, student):
    eid = build_exam(instructor, access_code="s3cret")
    denied = student.post(f"/api/v1/exams/{eid}/share-link/")
    assert denied.status_code == 403

    share = instructor.post(f"/api/v1/exams/{eid}/share-link/")
    assert share.status_code == 200, share.content
    assert share.data["requires_code"] is True
    assert share.data["access_code"] == "s3cret"
    assert f"/#/join/{share.data['token']}" in share.data["url"]

    public = APIClient().get(f"/api/v1/shared-exams/{share.data['token']}/")
    assert public.status_code == 200, public.content
    assert public.data["id"] == eid
    assert public.data["requires_code"] is True
    assert "access_code" not in public.data
    assert "s3cret" not in str(public.data)
    assert "questions" not in public.data and "attempts" not in public.data
    assert student.post(
        f"/api/v1/student/exams/{eid}/start/", {"access_code": "wrong"}, format="json"
    ).status_code == 403
    assert student.post(
        f"/api/v1/student/exams/{eid}/start/", {"access_code": "s3cret"}, format="json"
    ).status_code == 201

    assert APIClient().get("/api/v1/shared-exams/not-a-valid-token/").status_code == 404


def test_share_link_cannot_expose_a_draft_exam(instructor):
    eid = build_exam(instructor, publish=False)
    assert instructor.post(f"/api/v1/exams/{eid}/share-link/").status_code == 409


def test_share_link_does_not_bypass_organization_access(instructor):
    org_a = Organization.objects.create(name="Organization A", slug="org-a")
    org_b = Organization.objects.create(name="Organization B", slug="org-b")
    instructor_user = make_user("org-teacher@example.com", Role.INSTRUCTOR)
    instructor_user.organization = org_a
    instructor_user.save(update_fields=["organization"])
    teacher = client_for(instructor_user)
    outsider_user = make_user("outsider@example.com", Role.STUDENT)
    outsider_user.organization = org_b
    outsider_user.save(update_fields=["organization"])
    outsider = client_for(outsider_user)
    outsider_user.organization = org_b
    outsider_user.save(update_fields=["organization"])

    eid = build_exam(teacher)
    share = teacher.post(f"/api/v1/exams/{eid}/share-link/")
    assert share.status_code == 200
    assert APIClient().get(f"/api/v1/shared-exams/{share.data['token']}/").status_code == 200
    assert outsider.post(f"/api/v1/student/exams/{eid}/start/", {}, format="json").status_code == 404


def test_rotating_access_code_invalidates_the_previous_code(instructor, student):
    eid = build_exam(instructor, access_code="old-code")
    rotated = instructor.post(f"/api/v1/exams/{eid}/rotate-access-code/")
    assert rotated.status_code == 200, rotated.content
    new_code = rotated.data["access_code"]
    assert new_code and new_code != "old-code"

    assert student.post(
        f"/api/v1/student/exams/{eid}/start/", {"access_code": "old-code"}, format="json"
    ).status_code == 403
    assert student.post(
        f"/api/v1/student/exams/{eid}/start/", {"access_code": new_code}, format="json"
    ).status_code == 201
