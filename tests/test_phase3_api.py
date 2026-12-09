import pytest
from rest_framework.test import APIClient

from accounts.models import Role
from attempts.models import Attempt
from attempts.services import finalize
from audit.models import AuditLog, ImmutableRecordError
from monitoring.disclosure import DISCLOSURE_VERSION
from monitoring.models import MonitoringConsent, MonitoringEvent
from risk_engine.analysis import analyze_attempt
from risk_engine.models import EventReview, RiskAssessment
from tests.helpers import client_for, make_user
from tests.test_monitoring_rest import ev, make_env, start

pytestmark = pytest.mark.django_db
IP_A, IP_B = "8.8.8.8", "1.1.1.1"  # globally routable literals (never contacted)


def post_events(client, aid, events, ip=None):
    extra = {"REMOTE_ADDR": ip} if ip else {}
    return client.post(f"/api/v1/attempts/{aid}/events/", {"events": events}, format="json", **extra)


def start_from(client, eid, ip):
    return client.post(f"/api/v1/student/exams/{eid}/start/", {"consent_version": DISCLOSURE_VERSION}, format="json", REMOTE_ADDR=ip)


def types(attempt_id):
    return list(MonitoringEvent.objects.filter(attempt_id=attempt_id).values_list("event_type", flat=True))


# ---------- server-only events / IP ----------
def test_clients_cannot_forge_server_generated_events():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    forged = [ev("IP_ADDRESS_CHANGED"), ev("ANSWER_SIMILARITY_FLAG"), ev("SHARED_IP_SESSIONS")]
    r = post_events(student, aid, forged)
    assert r.data["accepted"] == [] and len(r.data["rejected"]) == 3


def test_ip_change_creates_one_masked_server_event():
    _, student, eid = make_env()
    aid = start_from(student, eid, IP_A).data["id"]
    assert Attempt.objects.get(pk=aid).start_ip == IP_A
    post_events(student, aid, [ev()], ip=IP_A)
    assert "IP_ADDRESS_CHANGED" not in types(aid)
    post_events(student, aid, [ev()], ip=IP_B)
    post_events(student, aid, [ev()], ip=IP_B)
    changed = MonitoringEvent.objects.filter(attempt_id=aid, event_type="IP_ADDRESS_CHANGED")
    assert changed.count() == 1
    e = changed.get()
    assert e.source_module == "network" and e.metadata["to"] == "1.1.x.x" and e.severity == "medium" and e.confidence < 1


def test_shared_public_ip_is_reported_with_uncertainty_and_private_ips_are_not():
    instructor, s1, eid = make_env()
    s2 = client_for(make_user("s2@example.com", Role.STUDENT))
    a1 = start_from(s1, eid, IP_A).data["id"]
    a2 = start_from(s2, eid, IP_A).data["id"]
    for a in (a1, a2):
        e = MonitoringEvent.objects.get(attempt_id=a, event_type="SHARED_IP_SESSIONS")
        assert e.severity == "low" and e.confidence <= 0.3 and e.metadata["uncertainty"] == "high"
    rep = instructor.get(f"/api/v1/exams/{eid}/network-report/").data
    assert len(rep["groups"]) == 1 and rep["groups"][0]["uncertainty"] == "high" and len(rep["limitations"]) >= 3
    assert rep["groups"][0]["ip_masked"] == "8.8.x.x"


def test_private_addresses_never_form_groups():
    instructor, s1, eid = make_env()
    s2 = client_for(make_user("s2@example.com", Role.STUDENT))
    start_from(s1, eid, "192.168.1.10")
    start_from(s2, eid, "192.168.1.10")
    assert instructor.get(f"/api/v1/exams/{eid}/network-report/").data["groups"] == []
    assert not MonitoringEvent.objects.filter(event_type="SHARED_IP_SESSIONS").exists()


def test_network_report_authorization():
    instructor, student, eid = make_env()
    other = client_for(make_user("t2@example.com", Role.INSTRUCTOR))
    assert other.get(f"/api/v1/exams/{eid}/network-report/").status_code == 404
    assert student.get(f"/api/v1/exams/{eid}/network-report/").status_code == 403


# ---------- risk ----------
def test_risk_is_computed_explained_and_shown_in_snapshot():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    post_events(student, aid, [ev("MULTIPLE_FACES_DETECTED"), ev("TAB_VISIBILITY_CHANGED", seq=1)])
    r = RiskAssessment.objects.get(attempt_id=aid)
    assert r.score > 0 and r.level in ("low", "medium", "high") and "چند چهره" in r.summary
    rep = instructor.get(f"/api/v1/attempts/{aid}/report/").data
    assert rep["risk"]["contributions"] and "اثبات تقلب نیست" in rep["disclaimer"]
    snap = instructor.get(f"/api/v1/exams/{eid}/monitor/").data["participants"][0]
    assert snap["risk"]["score"] == r.score


def test_risk_never_changes_grade_or_attempt_status():
    instructor, student, eid = make_env()
    start_data = start(student, eid).data
    aid = start_data["id"]
    q = start_data["questions"][0]
    student.put(f"/api/v1/attempts/{aid}/answers/", {"question": q["id"], "bool_value": True}, format="json")
    post_events(student, aid, [ev("MULTIPLE_FACES_DETECTED", seq=i) for i in range(5)])
    done = student.post(f"/api/v1/attempts/{aid}/submit/")
    a = Attempt.objects.get(pk=aid)
    assert str(a.score) == "1.00" and a.status == "submitted" and done.data["status"] == "submitted"
    assert RiskAssessment.objects.get(attempt_id=aid).score > 0


def test_exam_risk_config_is_validated_and_applied():
    instructor, student, eid = make_env()
    bad = instructor.patch(f"/api/v1/exams/{eid}/", {"risk_config": {"weights": {"NOPE": 5}}}, format="json")
    assert bad.status_code in (400, 409)
    bad_shape = instructor.patch(f"/api/v1/exams/{eid}/", {"risk_config": {"weights": []}}, format="json")
    assert bad_shape.status_code == 400
    exam = instructor.post("/api/v1/exams/", {"title": "C", "duration_minutes": 10, "monitoring_mode": "browser",
                                              "risk_config": {"thresholds": {"medium": 1, "high": 2}}}, format="json")
    assert exam.status_code == 201
    instructor.post(f"/api/v1/exams/{exam.data['id']}/questions/", {"type": "true_false", "text": "q", "points": "1", "tf_answer": True}, format="json")
    instructor.post(f"/api/v1/exams/{exam.data['id']}/publish/")
    aid = start(student, exam.data["id"]).data["id"]
    # The event weight is 2 and confidence scales the score, so use full
    # confidence to reach the configured high threshold exactly.
    post_events(student, aid, [ev("FACE_OUT_OF_FRAME", confidence=1.0)])
    assert RiskAssessment.objects.get(attempt_id=aid).level == "high"


def test_audio_monitoring_requires_monitoring_and_is_recorded_in_consent():
    instructor, student, _ = make_env()
    r = instructor.post("/api/v1/exams/", {"title": "A", "duration_minutes": 10, "monitoring_mode": "off", "audio_monitoring": True}, format="json")
    assert r.status_code == 400
    ok = instructor.post("/api/v1/exams/", {"title": "A", "duration_minutes": 10, "monitoring_mode": "camera", "audio_monitoring": True}, format="json")
    eid = ok.data["id"]
    instructor.post(f"/api/v1/exams/{eid}/questions/", {"type": "true_false", "text": "q", "points": "1", "tf_answer": True}, format="json")
    instructor.post(f"/api/v1/exams/{eid}/publish/")
    data = start(student, eid).data
    assert data["audio_monitoring"] is True and MonitoringConsent.objects.get(attempt_id=data["id"]).audio is True


# ---------- review workflow ----------
def test_review_workflow_updates_status_log_audit_and_risk():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    post_events(student, aid, [ev("MULTIPLE_FACES_DETECTED")])
    before = RiskAssessment.objects.get(attempt_id=aid).score
    event = MonitoringEvent.objects.get(attempt_id=aid, event_type="MULTIPLE_FACES_DETECTED")
    r = instructor.patch(f"/api/v1/monitoring/events/{event.id}/review/", {"status": "false_positive", "note": "family member walked by"}, format="json")
    assert r.status_code == 200
    event.refresh_from_db()
    assert event.review_status == "false_positive"
    log = EventReview.objects.get(event=event)
    assert (log.old_status, log.new_status, log.note) == ("pending", "false_positive", "family member walked by")
    assert RiskAssessment.objects.get(attempt_id=aid).score < before
    assert AuditLog.objects.filter(action="monitoring.event_reviewed").exists()
    with pytest.raises(ImmutableRecordError):
        log.note = "tampered"
        log.save()
    with pytest.raises(ImmutableRecordError):
        log.delete()
    with pytest.raises(ImmutableRecordError):
        EventReview.objects.all().delete()


def test_review_input_validation_and_authorization():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    post_events(student, aid, [ev()])
    event = MonitoringEvent.objects.get(attempt_id=aid)
    url = f"/api/v1/monitoring/events/{event.id}/review/"
    assert instructor.patch(url, {"status": "guilty"}, format="json").status_code == 400
    assert instructor.patch(url, {"status": "pending"}, format="json").status_code == 400
    assert student.patch(url, {"status": "dismissed"}, format="json").status_code == 403
    other = client_for(make_user("t2@example.com", Role.INSTRUCTOR))
    assert other.patch(url, {"status": "dismissed"}, format="json").status_code == 404
    for choice in ("confirmed_concern", "needs_review", "dismissed"):
        assert instructor.patch(url, {"status": choice}, format="json").status_code == 200
    assert EventReview.objects.filter(event=event).count() == 3


def test_annotations_and_unified_report_timeline():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    post_events(student, aid, [ev()])
    event = MonitoringEvent.objects.get(attempt_id=aid)
    assert instructor.post(f"/api/v1/attempts/{aid}/annotations/", {"text": "Student confirmed a power cut", "event": str(event.id)}, format="json").status_code == 201
    instructor.patch(f"/api/v1/monitoring/events/{event.id}/review/", {"status": "needs_review"}, format="json")
    student.post(f"/api/v1/attempts/{aid}/submit/")
    rep = instructor.get(f"/api/v1/attempts/{aid}/report/").data
    kinds = [i["kind"] for i in rep["items"]]
    assert {"marker", "event", "annotation", "review"} <= set(kinds)
    assert [i["at"] for i in rep["items"]] == sorted(i["at"] for i in rep["items"])
    other = client_for(make_user("t2@example.com", Role.INSTRUCTOR))
    assert other.get(f"/api/v1/attempts/{aid}/report/").status_code == 404
    assert other.post(f"/api/v1/attempts/{aid}/annotations/", {"text": "x"}, format="json").status_code == 404
    assert student.get(f"/api/v1/attempts/{aid}/report/").status_code == 403


# ---------- behavioural analysis ----------
def mcq_exam(n=6):
    instructor = client_for(make_user("teacher@example.com", Role.INSTRUCTOR))
    eid = instructor.post("/api/v1/exams/", {"title": "B", "duration_minutes": 30, "monitoring_mode": "browser"}, format="json").data["id"]
    for i in range(n):
        instructor.post(f"/api/v1/exams/{eid}/questions/", {"type": "mcq", "text": f"q{i}", "points": "1", "choices": [
            {"text": "right", "is_correct": True}, {"text": "w1", "is_correct": False}, {"text": "w2", "is_correct": False}, {"text": "w3", "is_correct": False}]}, format="json")
    instructor.post(f"/api/v1/exams/{eid}/publish/")
    return instructor, eid


def answer_all(student, attempt, pick):
    for q in attempt["questions"]:
        cid = next(c["id"] for c in q["choices"] if c["text"] == pick)
        student.put(f"/api/v1/attempts/{attempt['id']}/answers/", {"question": q["id"], "selected_choice": cid}, format="json")


def test_rapid_answers_and_repeated_changes_are_flagged_for_review():
    _, eid = mcq_exam()
    student = client_for(make_user("s1@example.com", Role.STUDENT))
    att = start(student, eid).data
    answer_all(student, att, "right")  # all six answered within milliseconds
    q = att["questions"][0]
    for pick in ("w1", "w2", "w3", "w1", "right"):
        cid = next(c["id"] for c in q["choices"] if c["text"] == pick)
        student.put(f"/api/v1/attempts/{att['id']}/answers/", {"question": q["id"], "selected_choice": cid}, format="json")
    finalize(Attempt.objects.get(pk=att["id"]))
    analyze_attempt(att["id"])
    t = types(att["id"])
    assert "UNUSUAL_ANSWER_TIMING" in t and "REPEATED_ANSWER_CHANGES" in t
    e = MonitoringEvent.objects.get(attempt_id=att["id"], event_type="UNUSUAL_ANSWER_TIMING")
    assert e.source_module == "behavior" and e.confidence <= 0.6 and e.severity == "low"
    analyze_attempt(att["id"])  # idempotent
    assert types(att["id"]).count("UNUSUAL_ANSWER_TIMING") == 1


def test_identical_wrong_answers_are_flagged_but_different_ones_are_not():
    _, eid = mcq_exam()
    s1 = client_for(make_user("s1@example.com", Role.STUDENT))
    s2 = client_for(make_user("s2@example.com", Role.STUDENT))
    s3 = client_for(make_user("s3@example.com", Role.STUDENT))
    ids = []
    for client, pick in ((s1, "w1"), (s2, "w1"), (s3, "w2")):
        att = start(client, eid).data
        answer_all(client, att, pick)
        finalize(Attempt.objects.get(pk=att["id"]))
        analyze_attempt(att["id"])
        ids.append(att["id"])
    for flagged in ids[:2]:
        e = MonitoringEvent.objects.get(attempt_id=flagged, event_type="ANSWER_SIMILARITY_FLAG")
        assert e.metadata["chance_probability"] < 0.01 and e.severity == "medium" and e.confidence <= 0.6
    assert "ANSWER_SIMILARITY_FLAG" not in types(ids[2])
    risk = RiskAssessment.objects.get(attempt_id=ids[0])
    assert "شباهت" in risk.summary and risk.level in ("low", "medium")  # a similarity flag alone is never "high"
