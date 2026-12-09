from pathlib import Path

from django.contrib.staticfiles import finders
from django.test import Client


def test_ui_index_is_served_at_root():
    response = Client().get("/")

    assert response.status_code == 200
    html = response.content.decode()
    assert 'lang="fa"' in html
    assert 'dir="rtl"' in html
    assert "آزمون‌گارد" in html
    assert "ui/js/app.js" in html
    assert "ambient-bg" in html
    assert "ui/css/app.css" in html


def test_ui_static_assets_are_discoverable():
    assert finders.find("ui/css/tokens.css")
    assert finders.find("ui/css/app.css")
    assert finders.find("ui/js/app.js")
    assert finders.find("ui/fonts/Vazirmatn-Variable.woff2")


def test_api_helper_sends_json_content_type_for_string_bodies():
    source = Path(finders.find("ui/js/app.js")).read_text(encoding="utf-8")

    assert 'headers = { Accept: "application/json"' in source
    assert 'typeof FormData !== "undefined"' in source
    assert 'headers["Content-Type"] = "application/json"' in source


def test_proctor_engine_is_shipped_and_wired():
    from pathlib import Path

    from django.contrib.staticfiles import finders

    source = Path(finders.find("ui/js/proctor.js")).read_text(encoding="utf-8")
    html = Client().get("/").content.decode()

    assert "ui/js/proctor.js" in html
    # The engine reports signals only; severity must never be decided on the client.
    assert "window.ExamGuardProctor" in source
    assert "getUserMedia" in source
    assert "snapshots/" in source
    assert "FaceDetector" in source
    assert "severity" not in source


def test_presence_gate_is_shipped_in_the_student_ui():
    """A hidden student must be stopped in the UI too (the server enforces it as well)."""
    source = Path(finders.find("ui/js/app.js")).read_text(encoding="utf-8")
    css = Path(finders.find("ui/css/app.css")).read_text(encoding="utf-8")

    assert "presence-gate" in source
    assert "presence-paused" in source and "presence-paused" in css
    assert "data-action=\"presence-resume\"" in source
    assert "پایش حضور" in source


def test_proctor_engine_reports_presence_without_a_shape_detector():
    """Firefox/Safari have no FaceDetector; the gate must still have a signal."""
    source = Path(finders.find("ui/js/proctor.js")).read_text(encoding="utf-8")

    assert "heuristic" in source
    assert "sampleGrid" in source
    assert "/presence/" in source
    assert "presence/resume/" in source
    # The pause decision itself must stay on the server.
    assert "paused = " not in source.replace("const paused = ", "")


def test_instructor_has_a_live_wall_and_a_single_student_view():
    source = Path(finders.find("ui/js/app.js")).read_text(encoding="utf-8")
    css = Path(finders.find("ui/css/app.css")).read_text(encoding="utf-8")

    assert "live-snapshots/" in source
    assert "live-wall" in source and "live-wall" in css
    assert "watchLive" in source and "live-watch-modal" in css
