"""Calendar feed and statistics dashboard (Jalali calendar, instructor scoped)."""

from datetime import timedelta

import pytest
from django.utils import timezone
from django.utils.dateparse import parse_date

from accounts.models import Role
from attempts.models import Attempt, Answer
from exams.models import Exam, ExamStatus, MonitoringMode
from monitoring.models import MonitoringEvent
from questions.models import Question, QuestionType
from tests.helpers import client_for, make_user


@pytest.fixture
def instructor(db):
    return make_user("cal-teacher@example.com", Role.INSTRUCTOR)


@pytest.fixture
def other_teacher(db):
    return make_user("cal-other@example.com", Role.INSTRUCTOR)


@pytest.fixture
def student(db):
    return make_user("cal-student@example.com", Role.STUDENT)


@pytest.fixture
def exam(instructor):
    now = timezone.now()
    exam = Exam.objects.create(
        owner=instructor,
        title="آزمون تقویم",
        duration_minutes=60,
        status=ExamStatus.PUBLISHED,
        monitoring_mode=MonitoringMode.CAMERA,
        starts_at=now - timedelta(hours=1),
        ends_at=now + timedelta(hours=1),
    )
    Question.objects.create(exam=exam, type=QuestionType.SHORT, text="پاسخ", points=10)
    return exam


@pytest.fixture
def finished_attempt(exam, student, instructor):
    attempt = Attempt.objects.create(
        exam=exam,
        student=student,
        attempt_number=1,
        started_at=timezone.now() - timedelta(minutes=30),
        expires_at=timezone.now() + timedelta(minutes=30),
        question_order=[],
        status="submitted",
        score=8,
        max_score=10,
        submitted_at=timezone.now() - timedelta(minutes=5),
        presence_strikes=2,
    )
    q = exam.questions.first()
    Answer.objects.create(attempt=attempt, question=q, text_value="x", points_awarded=8)
    MonitoringEvent.objects.create(
        exam=exam,
        attempt=attempt,
        student=student,
        event_type="FACE_NOT_DETECTED",
        severity="high",
        source_module="face",
        occurred_at=timezone.now(),
    )
    return attempt


# --------------------------------------------------------------------------- #
# calendar
# --------------------------------------------------------------------------- #
def test_calendar_requires_an_instructor(student):
    assert client_for(student).get("/api/v1/instructor/calendar/").status_code == 403


def test_calendar_lists_exams_with_days_and_state(exam, instructor):
    data = client_for(instructor).get("/api/v1/instructor/calendar/").json()

    event = next(e for e in data["events"] if e["id"] == str(exam.id))
    assert event["title"] == "آزمون تقویم"
    assert event["state"] == "live"  # started an hour ago, ends in an hour
    assert event["start_day"] and event["end_day"]
    assert event["monitoring_mode"] == "camera"
    assert "server_time" in data


def test_calendar_is_scoped_to_the_owner(exam, other_teacher):
    data = client_for(other_teacher).get("/api/v1/instructor/calendar/").json()
    assert all(e["id"] != str(exam.id) for e in data["events"])


def test_calendar_range_filters_events(exam, instructor):
    client = client_for(instructor)
    past = (timezone.now() - timedelta(days=400)).date().isoformat()
    past_end = (timezone.now() - timedelta(days=390)).date().isoformat()
    data = client.get(f"/api/v1/instructor/calendar/?start={past}&end={past_end}").json()
    assert all(e["id"] != str(exam.id) for e in data["events"])


def test_calendar_rejects_a_bad_range(instructor):
    response = client_for(instructor).get("/api/v1/instructor/calendar/?start=not-a-date")
    assert response.status_code == 400


def test_calendar_agenda_for_a_day(exam, instructor):
    day = exam.starts_at.date().isoformat()
    data = client_for(instructor).get(f"/api/v1/instructor/calendar/?day={day}").json()

    assert data["agenda"]["day"] == day
    assert any(item["label"] == "شروع" for item in data["agenda"]["items"])


def test_scheduled_and_finished_states(instructor):
    now = timezone.now()
    scheduled = Exam.objects.create(
        owner=instructor, title="بعداً", duration_minutes=30, status=ExamStatus.PUBLISHED,
        starts_at=now + timedelta(days=2), ends_at=now + timedelta(days=3),
    )
    finished = Exam.objects.create(
        owner=instructor, title="گذشته", duration_minutes=30, status=ExamStatus.PUBLISHED,
        starts_at=now - timedelta(days=3), ends_at=now - timedelta(days=2),
    )
    rows = {e["id"]: e for e in client_for(instructor).get("/api/v1/instructor/calendar/").json()["events"]}

    assert rows[str(scheduled.id)]["state"] == "scheduled"
    assert rows[str(finished.id)]["state"] == "finished"


# --------------------------------------------------------------------------- #
# statistics
# --------------------------------------------------------------------------- #
def test_statistics_headline_numbers(exam, finished_attempt, instructor):
    data = client_for(instructor).get("/api/v1/instructor/statistics/").json()

    stats = data["stats"]
    assert stats["exams"]["total"] == 1
    assert stats["participants"]["unique"] == 1
    assert stats["attempts"]["finished"] == 1
    assert stats["attempts"]["average_percent"] == 80.0
    assert stats["attempts"]["pass_rate"] == 100.0
    assert stats["monitoring"]["events"] == 1
    assert stats["monitoring"]["high_severity_events"] == 1
    assert stats["monitoring"]["presence_pauses"] == 1


def test_statistics_trend_has_one_bucket_per_day(instructor):
    data = client_for(instructor).get("/api/v1/instructor/statistics/?days=7").json()

    assert len(data["trend"]["points"]) == 7
    assert data["trend"]["total"] == sum(p["count"] for p in data["trend"]["points"])


def test_statistics_monthly_has_six_months(instructor):
    data = client_for(instructor).get("/api/v1/instructor/statistics/").json()

    assert len(data["monthly"]) == 6
    assert all("month" in row and "total" in row for row in data["monthly"])


def test_statistics_is_scoped(exam, finished_attempt, other_teacher):
    data = client_for(other_teacher).get("/api/v1/instructor/statistics/").json()
    assert data["stats"]["exams"]["total"] == 0
    assert data["stats"]["attempts"]["finished"] == 0


def test_statistics_requires_an_instructor(student):
    assert client_for(student).get("/api/v1/instructor/statistics/").status_code == 403
