import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import Role
from attempts.models import Attempt
from monitoring.disclosure import DISCLOSURE_VERSION
from monitoring.models import MonitoringConsent, MonitoringEvent
from tests.helpers import client_for, make_user

pytestmark = pytest.mark.django_db


def make_env(mode="camera"):
    instructor = client_for(make_user("teacher@example.com", Role.INSTRUCTOR))
    student = client_for(make_user("student@example.com", Role.STUDENT))
    eid = instructor.post("/api/v1/exams/", {"title": "M", "duration_minutes": 30, "monitoring_mode": mode}, format="json").data["id"]
    instructor.post(f"/api/v1/exams/{eid}/questions/", {"type": "true_false", "text": "q", "points": "1", "tf_answer": True}, format="json")
    instructor.post(f"/api/v1/exams/{eid}/publish/")
    return instructor, student, eid


def start(student, eid, consent=True):
    body = {"consent_version": DISCLOSURE_VERSION} if consent else {}
    return student.post(f"/api/v1/student/exams/{eid}/start/", body, format="json")


def ev(event_type="TAB_VISIBILITY_CHANGED", seq=0, ts=None, **extra):
    return {
        "client_event_id": str(uuid.uuid4()), "event_type": event_type, "confidence": 0.9, "sequence": seq,
        "client_timestamp": (ts or timezone.now()).isoformat(), "metadata": {"state": "hidden"}, **extra,
    }


def test_consent_is_required_for_monitored_exams_and_recorded():
    _, student, eid = make_env()
    r = start(student, eid, consent=False)
    assert r.status_code == 400 and r.data["code"] == "consent_required"
    ok = start(student, eid)
    assert ok.status_code == 201 and ok.data["monitoring_mode"] == "camera"
    c = MonitoringConsent.objects.get(attempt_id=ok.data["id"])
    assert c.disclosure_version == DISCLOSURE_VERSION and c.mode == "camera"


def test_unmonitored_exam_needs_no_consent():
    _, student, eid = make_env(mode="off")
    assert start(student, eid, consent=False).status_code == 201


def test_ingest_assigns_severity_server_side_and_ignores_client_claims():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    r = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev(severity="info", risk_score=0, review_status="dismissed")]}, format="json")
    assert r.status_code == 200 and len(r.data["accepted"]) == 1
    e = MonitoringEvent.objects.get(attempt_id=aid)
    assert e.severity == "medium" and e.source_module == "browser" and e.review_status == "pending"
    assert str(e.student_id) == str(Attempt.objects.get(pk=aid).student_id)  # participant derived from the token


def test_replayed_and_duplicate_events_are_stored_once():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    e1 = ev()
    first = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [e1, e1]}, format="json")
    assert len(first.data["accepted"]) == 1 and len(first.data["duplicates"]) == 1
    replay = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [e1]}, format="json")
    assert replay.data["accepted"] == [] and len(replay.data["duplicates"]) == 1
    assert MonitoringEvent.objects.filter(attempt_id=aid).count() == 1


def test_out_of_order_events_are_all_stored_and_timeline_is_chronological():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    now = timezone.now()
    late = ev(seq=5, ts=now - timedelta(seconds=1))
    early = ev("WINDOW_FOCUS_LOST", seq=2, ts=now - timedelta(seconds=30))
    student.post(f"/api/v1/attempts/{aid}/events/", {"events": [late, early]}, format="json")
    tl = instructor.get(f"/api/v1/attempts/{aid}/timeline/").data
    assert [e["event_type"] for e in tl] == ["WINDOW_FOCUS_LOST", "TAB_VISIBILITY_CHANGED"]


def test_invalid_events_are_rejected_without_blocking_valid_ones():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    bad_type = ev("FACE_RECOGNIZED")
    huge = ev(); huge["metadata"] = {"x": "a" * 5000}
    good = ev()
    r = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [bad_type, huge, good]}, format="json")
    assert r.status_code == 200
    assert len(r.data["accepted"]) == 1 and len(r.data["rejected"]) == 2


def test_skewed_client_clock_does_not_control_timeline():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev(ts=timezone.now() - timedelta(days=1))]}, format="json")
    e = MonitoringEvent.objects.get(attempt_id=aid)
    assert abs((e.occurred_at - timezone.now()).total_seconds()) < 30 and "clock_skew_seconds" in e.metadata


def test_events_rejected_after_attempt_closed():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    student.post(f"/api/v1/attempts/{aid}/submit/")
    Attempt.objects.filter(pk=aid).update(submitted_at=timezone.now() - timedelta(minutes=1))
    r = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev()]}, format="json")
    assert r.status_code == 409


def test_expired_in_progress_attempt_rejects_events_and_ws_tickets():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    Attempt.objects.filter(pk=aid).update(expires_at=timezone.now() - timedelta(minutes=1))

    events = student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev()]}, format="json")
    ticket = student.post(f"/api/v1/attempts/{aid}/ws-ticket/")

    assert events.status_code == 409 and events.data["code"] == "attempt_closed"
    assert ticket.status_code == 409 and ticket.data["code"] == "attempt_closed"
    assert Attempt.objects.get(pk=aid).status == "expired"
    assert not MonitoringEvent.objects.filter(attempt_id=aid).exists()


def test_authorization_boundaries():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    other_student = client_for(make_user("s2@example.com", Role.STUDENT))
    other_teacher = client_for(make_user("t2@example.com", Role.INSTRUCTOR))
    assert other_student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev()]}, format="json").status_code == 404
    assert other_student.post(f"/api/v1/attempts/{aid}/ws-ticket/").status_code == 404
    assert other_teacher.get(f"/api/v1/exams/{eid}/monitor/").status_code == 404
    assert other_teacher.post(f"/api/v1/exams/{eid}/monitor-ticket/").status_code == 404
    assert other_teacher.get(f"/api/v1/attempts/{aid}/timeline/").status_code == 404
    assert student.get(f"/api/v1/exams/{eid}/monitor/").status_code == 403
    assert instructor.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev()]}, format="json").status_code == 403


def test_monitor_snapshot_reports_counts_and_recent_events():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    student.post(f"/api/v1/attempts/{aid}/events/", {"events": [ev(), ev("MULTIPLE_FACES_DETECTED", seq=1)]}, format="json")
    snap = instructor.get(f"/api/v1/exams/{eid}/monitor/").data
    p = snap["participants"][0]
    assert p["attempt_id"] == aid and p["counts"]["high"] == 1 and p["counts"]["medium"] == 1
    assert len(p["recent_events"]) == 2 and snap["exam"]["monitoring_mode"] == "camera"


def test_disclosure_endpoint_reports_version_and_retention():
    _, student, _ = make_env()
    d = student.get("/api/v1/monitoring/disclosure/").data
    assert d["version"] == DISCLOSURE_VERSION and d["retention_days"] > 0
