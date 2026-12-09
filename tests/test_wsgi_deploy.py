"""Guards for WSGI-only hosting (gunicorn on managed platforms)."""

import importlib

from django.conf import settings


def test_client_engine_has_a_rest_fallback_when_websockets_are_unavailable():
    from pathlib import Path

    from django.contrib.staticfiles import finders

    source = Path(finders.find("ui/js/proctor.js")).read_text(encoding="utf-8")

    assert "socketDisabled" in source
    assert "snapshot-request/" in source
    assert 'transport: session.socketDisabled ? "rest" : "websocket"' in source


def test_wsgi_entrypoint_imports_without_asgi():
    wsgi = importlib.import_module("config.wsgi")

    assert callable(wsgi.application)


def test_bootstrap_runs_only_once(monkeypatch, tmp_path):
    from pathlib import Path

    import config.wsgi as wsgi_module

    marker = tmp_path / "boot-ok"
    calls = []
    monkeypatch.setenv("EG_AUTO_MIGRATE", "1")
    monkeypatch.setenv("EG_BOOT_MARKER", str(marker))
    monkeypatch.setattr("django.core.management.call_command", lambda *a, **k: calls.append(a[0]))

    wsgi_module._bootstrap_once()
    wsgi_module._bootstrap_once()

    assert calls == ["migrate", "collectstatic"]
    assert Path(marker).exists()


def test_bootstrap_can_be_disabled(monkeypatch):
    import config.wsgi as wsgi_module

    calls = []
    monkeypatch.setenv("EG_AUTO_MIGRATE", "0")
    monkeypatch.setattr("django.core.management.call_command", lambda *a, **k: calls.append(a[0]))

    wsgi_module._bootstrap_once()

    assert calls == []


def test_frame_options_default_is_embed_friendly_but_not_wildcard():
    assert settings.X_FRAME_OPTIONS in {"SAMEORIGIN", "DENY"}


def test_static_storage_never_requires_a_manifest_that_does_not_exist():
    backend = settings.STORAGES["staticfiles"]["BACKEND"]

    # Manifest storage is only selected when staticfiles.json was actually produced.
    if "Manifest" in backend:
        assert (settings.BASE_DIR / "staticfiles" / "staticfiles.json").exists()
