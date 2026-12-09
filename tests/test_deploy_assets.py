"""Deployment assets must stay consistent between the two compose profiles."""

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def compose(name):
    return yaml.safe_load((ROOT / name).read_text(encoding="utf-8"))


def test_both_profiles_use_the_logging_entrypoint():
    for name in ("docker-compose.yml", "docker-compose.host.yml"):
        services = compose(name)["services"]
        assert services["web"]["command"].endswith("docker/entrypoint.sh"), name


def test_entrypoint_scripts_exist_and_are_executable():
    import os

    for script in ("entrypoint.sh", "start-worker.sh", "start-beat.sh"):
        path = ROOT / "docker" / script
        assert path.exists(), script
        assert os.access(path, os.X_OK), f"{script} is not executable"


def test_full_profile_is_memory_reasonable():
    services = compose("docker-compose.yml")["services"]

    # A prefork worker defaults to one process per CPU; on shared hosts that is
    # how the stack silently OOMs, so the cap must be explicit somewhere.
    worker_script = (ROOT / "docker" / "start-worker.sh").read_text(encoding="utf-8")
    assert "--concurrency" in worker_script or "--concurrency" in str(services["worker"].get("command", ""))
    assert "--save" in " ".join(services["redis"]["command"])
    assert any("shared_buffers" in part for part in services["db"]["command"])
    assert services["web"].get("healthcheck"), "web needs a healthcheck, an empty log is not a status"


def test_host_profile_single_container_defaults():
    services = compose("docker-compose.host.yml")["services"]
    env = services["web"]["environment"]

    assert list(services) == ["web"]
    assert env["DB_ENGINE"] == "sqlite"
    assert env["EG_ASGI"] == "0"
    assert env["CHANNEL_LAYER"] == "memory"
    assert env["CELERY_EAGER"] == "1"
    assert "/app/data" in env["SQLITE_PATH"]


def test_dockerignore_keeps_secrets_and_state_out_of_the_image():
    ignored = (ROOT / ".dockerignore").read_text(encoding="utf-8")

    for pattern in (".git", ".env", "db.sqlite3*", "media", "staticfiles", ".venv"):
        assert pattern in ignored
