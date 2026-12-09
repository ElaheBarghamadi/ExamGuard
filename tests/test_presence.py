"""Presence gate: "if the camera cannot see the examinee, the exam is paused".

These tests drive the server, not the browser. The rule they lock down is the one
that matters: a hidden student cannot keep answering, a reload does not unlock
anything, and the instructor can always go and look at the student.
"""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils import timezone

from accounts.models import Role
from attempts.models import Attempt
from exams.models import Exam, ExamStatus, MonitoringMode
from monitoring import presence
from monitoring.models import CameraSnapshot
from questions.models import Question, QuestionType
from tests.helpers import client_for, make_user


# --------------------------------------------------------------------------- #
# fixtures
# --------------------------------------------------------------------------- #
@pytest.fixture
def instructor(db):
    return make_user("presence-teacher@example.com", Role.INSTRUCTOR)


@pytest.fixture
def student(db):
    return make_user("presence-student@example.com", Role.STUDENT)


@pytest.fixture
def second_student(db):
    return make_user("presence-other@example.com", Role.STUDENT)


@pytest.fixture
def camera_exam(instructor, student):
    exam = Exam.objects.create(
        owner=instructor,
        title="آزمون پایش دوربین",
        duration_minutes=30,
        status=ExamStatus.PUBLISHED,
        monitoring_mode=MonitoringMode.CAMERA,
    )
    question = Question.objects.create(
        exam=exam, type=QuestionType.SHORT, text="یک پاسخ کوتاه بنویسید.", points=1
    )
    return exam, question


@pytest.fixture
def attempt(camera_exam, student):
    exam, _ = camera_exam
    return Attempt.objects.create(
        exam=exam,
        student=student,
        attempt_number=1,
        started_at=timezone.now(),
        expires_at=timezone.now() + timedelta(minutes=30),
        question_order=[str(q.id) for q in exam.questions.all()],
    )


def _as(user):
    return client_for(user)


# --------------------------------------------------------------------------- #
# the gate itself
# --------------------------------------------------------------------------- #
def test_face_reported_pauses_the_attempt_after_the_hold_off(attempt, settings):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0  # no warm-up in the test
    cache.clear()

    state = presence.observe(attempt, False, face_count=0)

    attempt.refresh_from_db()
    assert attempt.paused_at is not None
    assert state["paused"] is True
    assert attempt.presence_strikes == 1


def test_short_absence_does_not_pause(attempt, settings):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 30  # long hold-off
    cache.clear()

    presence.observe(attempt, False)

    attempt.refresh_from_db()
    assert attempt.paused_at is None, "a glance away must not lock the exam"


def test_paused_answers_are_rejected_by_the_server(attempt, settings, student):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    presence.observe(attempt, False)
    attempt.refresh_from_db()

    question = attempt.exam.questions.first()
    response = _as(student).put(
        f"/api/v1/attempts/{attempt.id}/answers/",
        {"question": str(question.id), "text_value": "پاسخ مخفیانه"},
        format="json",
    )

    assert response.status_code == 423
    assert response.json()["code"] == "presence_required"


def test_face_seen_again_resumes_the_attempt(attempt, settings):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    presence.observe(attempt, False)
    attempt.refresh_from_db()
    assert attempt.paused_at is not None

    presence.observe(attempt, True, face_count=1)

    attempt.refresh_from_db()
    assert attempt.paused_at is None
    assert attempt.presence_strikes == 1, "strikes accumulate, they are not reset by resuming"


def test_a_stale_face_signal_cannot_unlock_a_paused_attempt(attempt, settings):
    """The unlock ticket is short-lived and single-use."""
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    presence.observe(attempt, False)
    attempt.refresh_from_db()

    # A face was reported long ago, then the key expired.
    cache.delete(f"presence:unlock:{attempt.id}")
    resumed = presence.resume(attempt, reason="student_confirmed")

    assert resumed.paused_at is not None, "resume must require a fresh observation"


def test_reloading_the_page_does_not_unlock_anything(attempt, settings):
    """A page reload is a new session but the same attempt, so the pause survives."""
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    presence.observe(attempt, False)

    fresh = Attempt.objects.get(pk=attempt.pk)  # what a reloaded client sees
    assert fresh.paused_at is not None
    assert presence.payload(fresh)["paused"] is True


def test_pausing_never_extends_the_deadline(attempt, settings):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    before = attempt.expires_at

    presence.observe(attempt, False)
    attempt.refresh_from_db()

    assert attempt.expires_at == before


def test_gate_is_ignored_for_non_camera_exams(attempt, settings):
    settings.PRESENCE_REQUIRED = True
    attempt.exam.monitoring_mode = MonitoringMode.BROWSER
    attempt.exam.save(update_fields=["monitoring_mode"])
    cache.clear()

    state = presence.observe(attempt, False)

    attempt.refresh_from_db()
    assert attempt.paused_at is None
    assert state["payload"]["required"] is False


def test_gate_can_be_switched_off_globally(attempt, settings):
    settings.PRESENCE_REQUIRED = False
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()

    presence.observe(attempt, False)

    attempt.refresh_from_db()
    assert attempt.paused_at is None


# --------------------------------------------------------------------------- #
# REST surface used by the device and by the instructor
# --------------------------------------------------------------------------- #
def test_presence_endpoint_pauses_and_reports(attempt, settings, student):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    client = _as(student)

    response = client.post(
        f"/api/v1/attempts/{attempt.id}/presence/",
        {"face_present": False, "face_count": 0, "camera": "ok"},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["presence"]["paused"] is True
    assert "remaining_seconds" in response.json()

    back = client.post(
        f"/api/v1/attempts/{attempt.id}/presence/",
        {"face_present": True, "face_count": 1, "camera": "ok"},
        format="json",
    )
    assert back.json()["presence"]["paused"] is False


def test_resume_endpoint_needs_a_face_first(attempt, settings, student):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    client = _as(student)
    client.post(f"/api/v1/attempts/{attempt.id}/presence/", {"face_present": False}, format="json")

    refused = client.post(f"/api/v1/attempts/{attempt.id}/presence/resume/", {}, format="json")
    assert refused.json()["resumed"] is False

    client.post(f"/api/v1/attempts/{attempt.id}/presence/", {"face_present": True}, format="json")
    accepted = client.post(f"/api/v1/attempts/{attempt.id}/presence/resume/", {}, format="json")
    assert accepted.json()["resumed"] is True


def test_attempt_payload_exposes_the_gate_to_the_client(attempt, settings, student):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    _as(student).post(f"/api/v1/attempts/{attempt.id}/presence/", {"face_present": False}, format="json")

    payload = _as(student).get(f"/api/v1/attempts/{attempt.id}/").json()

    assert payload["presence"]["required"] is True
    assert payload["presence"]["paused"] is True


def test_instructor_sees_presence_of_every_participant(attempt, settings, instructor):
    settings.PRESENCE_REQUIRED = True
    settings.PRESENCE_HOLD_OFF_SECONDS = 0
    cache.clear()
    presence.observe(attempt, False)

    rows = _as(instructor).get(f"/api/v1/exams/{attempt.exam_id}/monitor/").json()["participants"]

    assert rows[0]["presence"]["paused"] is True
    assert rows[0]["presence"]["strikes"] == 1


def test_student_cannot_read_another_students_presence(attempt, second_student):
    foreign = _as(second_student).get(f"/api/v1/attempts/{attempt.id}/presence/")
    assert foreign.status_code == 404


# --------------------------------------------------------------------------- #
# instructor live view
# --------------------------------------------------------------------------- #
def _frame(attempt, name="proctoring/frame.jpg"):
    return CameraSnapshot.objects.create(
        attempt=attempt,
        exam_id=attempt.exam_id,
        student_id=attempt.student_id,
        image=name,
        trigger="interval",
        size_bytes=100,
        captured_at=timezone.now(),
    )


def test_live_snapshot_wall_lists_newest_frames_per_exam(attempt, instructor, second_student):
    _frame(attempt, "proctoring/a.jpg")
    newer = _frame(attempt, "proctoring/b.jpg")

    data = _as(instructor).get(f"/api/v1/exams/{attempt.exam_id}/live-snapshots/").json()

    assert data["frames"][0]["id"] == str(newer.id)
    assert data["frames"][0]["student_name"] == attempt.student.full_name
    assert "server_time" in data


def test_live_snapshot_wall_is_scoped_to_the_owner(attempt, second_student):
    _frame(attempt)
    response = _as(second_student).get(f"/api/v1/exams/{attempt.exam_id}/live-snapshots/")
    assert response.status_code == 403


def test_live_snapshot_since_filter_returns_only_new_frames(attempt, instructor):
    old = _frame(attempt, "proctoring/old.jpg")
    cutoff = timezone.now() + timedelta(seconds=1)

    data = _as(instructor).get(
        f"/api/v1/exams/{attempt.exam_id}/live-snapshots/?since={cutoff.isoformat()}"
    ).json()

    assert all(frame["id"] != str(old.id) for frame in data["frames"])


# --------------------------------------------------------------------------- #
# live preview: "watch this student right now" instead of waiting 90 s
# --------------------------------------------------------------------------- #
def test_instructor_can_start_a_live_preview(attempt, instructor, student, settings):
    settings.CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
    from monitoring import services

    response = _as(instructor).post(
        f"/api/v1/exams/{attempt.exam_id}/live-preview/",
        {"attempt_id": str(attempt.id), "seconds": 30},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["attempt_id"] == str(attempt.id)
    # The flag is what makes it work on hosts without WebSockets.
    assert services.take_live_preview(attempt.id) == 30


def test_live_preview_flag_is_single_use(attempt, settings):
    from monitoring import services

    services.request_live_preview(attempt.id, 20)
    assert services.take_live_preview(attempt.id) == 20
    assert services.take_live_preview(attempt.id) is None


def test_live_preview_is_clamped(attempt, instructor, settings):
    settings.CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
    from monitoring import services

    services.request_live_preview(attempt.id, 9999)
    assert services.take_live_preview(attempt.id) == 120
    services.request_live_preview(attempt.id, 1)
    assert services.take_live_preview(attempt.id) == 5


def test_student_polling_receives_the_live_preview_request(attempt, instructor, student):
    from monitoring import services

    services.request_live_preview(attempt.id, 30)
    data = _as(student).get(f"/api/v1/attempts/{attempt.id}/snapshot-request/").json()

    assert data["live_preview_seconds"] == 30


def test_live_frames_are_accepted_as_evidence():
    """The 'live' trigger must be a valid frame kind (streamed preview, not periodic)."""
    from monitoring.serializers import SnapshotUploadSerializer

    field = SnapshotUploadSerializer().fields["trigger"]
    assert "live" in field.choices
    assert "interval" in field.choices


def test_other_instructors_cannot_watch_someone_elses_exam(attempt, second_student):
    response = _as(second_student).post(
        f"/api/v1/exams/{attempt.exam_id}/live-preview/",
        {"attempt_id": str(attempt.id)},
        format="json",
    )
    assert response.status_code == 403
