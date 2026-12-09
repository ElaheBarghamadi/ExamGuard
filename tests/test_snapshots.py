import uuid
from datetime import timedelta

import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from accounts.models import Role
from monitoring import images, tasks
from monitoring.models import CameraSnapshot
from monitoring.storage import get_storage
from tests.helpers import client_for, make_user
from tests.test_monitoring_rest import make_env, start

pytestmark = pytest.mark.django_db


def real_jpeg(width=320, height=240, pad=2048) -> bytes:
    """A minimal but structurally valid JPEG (SOI, SOF0 with real dimensions, SOS, EOI)."""

    sof = b"\xff\xc0" + (17).to_bytes(2, "big") + b"\x08" + height.to_bytes(2, "big") + width.to_bytes(2, "big") + b"\x03" + b"\x01\x11\x00\x02\x11\x01\x03\x11\x01"
    sos = b"\xff\xda\x00\x0c\x03\x01\x00\x02\x11\x03\x11\x00\x3f\x00" + b"\x00" * 32
    return b"\xff\xd8" + sof + sos + b"\x11" * pad + b"\xff\xd9"


def make_env_unique(mode="camera"):
    """make_env() with unique e-mails so several environments can coexist in one test."""
    tag = uuid.uuid4().hex[:8]
    instructor = client_for(make_user(f"teacher-{tag}@example.com", Role.INSTRUCTOR))
    student = client_for(make_user(f"student-{tag}@example.com", Role.STUDENT))
    eid = instructor.post("/api/v1/exams/", {"title": "M", "duration_minutes": 30, "monitoring_mode": mode}, format="json").data["id"]
    instructor.post(f"/api/v1/exams/{eid}/questions/", {"type": "true_false", "text": "q", "points": "1", "tf_answer": True}, format="json")
    instructor.post(f"/api/v1/exams/{eid}/publish/")
    return instructor, student, eid


def upload(client, attempt_id, data=None, **fields):
    payload = {"frame": SimpleUploadedFile("frame.jpg", data or real_jpeg(), content_type="image/jpeg"), **fields}
    return client.post(f"/api/v1/attempts/{attempt_id}/snapshots/", payload, format="multipart")


def test_jpeg_probe_reads_real_dimensions():
    info = images.probe(real_jpeg(320, 240))

    assert info["width"] == 320 and info["height"] == 240
    assert info["size_bytes"] > images.MIN_BYTES


@pytest.mark.parametrize(
    "payload,code",
    [
        (b"x" * 4000, "not_jpeg"),
        (b"\xff\xd8\xff\xd9" + b"0" * 4000, "not_jpeg"),
        (real_jpeg(40, 30, pad=400), "too_small"),
        (real_jpeg(10, 10), "too_small_resolution"),
    ],
)
def test_jpeg_probe_rejects_junk(payload, code):
    with pytest.raises(images.ImageError) as err:
        images.probe(payload)

    assert code in str(err.value)


def test_brightness_and_face_count_hints_are_clamped():
    assert images.clamp_brightness("0.2") == 0.2
    assert images.clamp_brightness(9) == 1.0
    assert images.clamp_brightness("nan") is None
    assert images.clamp_face_count("2") == 2
    assert images.clamp_face_count(-1) is None
    assert images.clamp_face_count(99) is None
    assert images.looks_dark(0.01) is True


def test_student_uploads_a_snapshot_and_it_lands_in_storage():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()

    response = upload(student, aid, face_count=1, brightness=0.42, trigger="interval")

    assert response.status_code == 201, response.content
    snapshot = CameraSnapshot.objects.get(pk=response.data["id"])
    assert str(snapshot.attempt_id) == str(aid)
    assert snapshot.brightness == 0.42 and snapshot.face_count == 1
    assert snapshot.trigger == "interval"
    assert snapshot.captured_at <= timezone.now()
    stored = get_storage().read(snapshot.image.name)
    assert stored.startswith(b"\xff\xd8")


def test_snapshot_upload_is_rate_gated_per_attempt():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()

    assert upload(student, aid).status_code == 201
    second = upload(student, aid)

    assert second.status_code == 429 and second.data["code"] == "too_fast"


def test_non_jpeg_upload_is_rejected_without_storing_anything():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()

    response = upload(student, aid, data=b"not an image" * 100)

    assert response.status_code == 400 and response.data["code"] == "invalid_frame"
    assert CameraSnapshot.objects.count() == 0


def test_snapshots_stop_when_the_attempt_is_closed():
    from attempts.models import Attempt, AttemptStatus

    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    Attempt.objects.filter(pk=aid).update(status=AttemptStatus.SUBMITTED, submitted_at=timezone.now() - timedelta(hours=1))
    cache.clear()

    response = upload(student, aid)

    assert response.status_code == 409 and response.data["code"] == "attempt_closed"


def test_only_the_owning_instructor_can_read_the_image_bytes():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()
    sid = upload(student, aid).data["id"]

    owner = instructor.get(f"/api/v1/snapshots/{sid}/image/")
    assert owner.status_code == 200
    assert owner["Content-Type"] == "image/jpeg"
    assert "no-store" in owner["Cache-Control"]

    stranger = client_for(make_user("other@example.com", Role.INSTRUCTOR))
    assert stranger.get(f"/api/v1/snapshots/{sid}/image/").status_code == 404
    assert student.get(f"/api/v1/snapshots/{sid}/image/").status_code == 403
    assert str(uuid.UUID(sid)) == sid


def test_gallery_lists_frames_for_the_owning_instructor_only():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()
    upload(student, aid)

    listed = instructor.get(f"/api/v1/attempts/{aid}/snapshots/list/")
    assert listed.status_code == 200 and len(listed.data) == 1
    assert listed.data[0]["trigger"] == "interval"

    stranger = client_for(make_user("other2@example.com", Role.INSTRUCTOR))
    assert stranger.get(f"/api/v1/attempts/{aid}/snapshots/list/").status_code == 404


def test_instructor_can_request_an_on_demand_frame():
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]

    response = instructor.post(f"/api/v1/exams/{eid}/request-snapshot/", {"attempt_id": aid}, format="json")

    assert response.status_code == 200
    # No websocket consumer is connected in tests, so delivery reports itself honestly.
    assert response.data["delivered"] is False and response.data["attempt_id"] == aid

    stranger = client_for(make_user("other3@example.com", Role.INSTRUCTOR))
    assert stranger.post(f"/api/v1/exams/{eid}/request-snapshot/", {"attempt_id": aid}, format="json").status_code == 404


def test_retention_task_deletes_both_rows_and_bytes():
    _, student, eid = make_env()
    aid = start(student, eid).data["id"]
    cache.clear()
    sid = upload(student, aid).data["id"]
    snapshot = CameraSnapshot.objects.get(pk=sid)
    name = snapshot.image.name
    CameraSnapshot.objects.filter(pk=sid).update(captured_at=timezone.now() - timedelta(days=400))

    deleted = tasks.purge_old_snapshots()

    assert deleted == 1 and not CameraSnapshot.objects.exists()
    with pytest.raises(Exception):
        get_storage().read(name)


def test_attempt_payload_advertises_the_snapshot_interval_only_for_camera_exams():
    _, student, eid = make_env_unique("camera")
    camera = start(student, eid).data
    _, student2, eid2 = make_env_unique("browser")
    browser = start(student2, eid2).data

    assert camera["snapshot_interval_seconds"] > 0
    assert browser["snapshot_interval_seconds"] == 0


def test_disclosure_version_mentions_camera_snapshots():
    """The consent text version must move whenever what is collected changes.

    v3 added periodic snapshots, v4 added the presence gate (the exam pauses when
    the camera cannot see a face). If either behaviour changes again, bump it and
    update this assertion so every student re-consents explicitly.
    """
    from monitoring.disclosure import DISCLOSURE_VERSION

    assert DISCLOSURE_VERSION == "2026-12-v4"


def test_snapshot_upload_requires_a_logged_in_student():
    from rest_framework.test import APIClient

    _, student, eid = make_env()
    response = APIClient().post(
        f"/api/v1/attempts/{uuid.uuid4()}/snapshots/",
        {"frame": SimpleUploadedFile("f.jpg", real_jpeg(), content_type="image/jpeg")},
        format="multipart",
    )

    assert response.status_code in (401, 403)
