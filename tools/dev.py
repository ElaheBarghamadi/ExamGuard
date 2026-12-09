#!/usr/bin/env python3
"""ExamGuard zero-setup local runner ("jig").

One command, no Docker, no Redis, no PostgreSQL, no .env file:

    python tools/dev.py            # prepare everything and start the server
    python tools/dev.py --no-seed  # skip demo data
    python tools/dev.py --fresh    # throw the local database away first
    python tools/dev.py --port 9000 --host 0.0.0.0

What it does, in order (every step is printed so a failure is never silent):

  1. checks the Python version (3.11+)
  2. creates / reuses a project-local virtualenv (``.venv``)
  3. installs ``requirements.txt`` inside it (only when something is missing)
  4. writes a local ``.env`` with a random SECRET_KEY, DEBUG=1 and SQLite
  5. runs ``migrate`` and ``collectstatic``
  6. creates a ready-to-use admin + demo data (teacher / student / exam)
  7. starts ``runserver`` (Django dev server, auto-reload, WebSocket via Daphne)

Because ``DJANGO_SETTINGS_MODULE`` defaults to ``config.settings`` and every
setting has a safe development default, the project also runs without this
script (``python manage.py migrate && python manage.py runserver``); the script
only removes the boring parts.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV_DIR = ROOT / ".venv"
ENV_FILE = ROOT / ".env"
REQUIREMENTS = ROOT / "requirements.txt"
VENV_MARKER = VENV_DIR / ".examguard-ready"

MIN_PYTHON = (3, 11)
DEFAULT_ADMIN_EMAIL = "admin@examguard.ir"
DEFAULT_ADMIN_PASSWORD = "ExamGuard-2026!"
REQUIRED_MODULES = ("django", "rest_framework", "channels", "whitenoise", "gunicorn")


# --------------------------------------------------------------------------- #
# tiny terminal helpers
# --------------------------------------------------------------------------- #
class C:
    on = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None
    reset = "\033[0m" if on else ""
    bold = "\033[1m" if on else ""
    dim = "\033[2m" if on else ""
    green = "\033[32m" if on else ""
    yellow = "\033[33m" if on else ""
    red = "\033[31m" if on else ""
    cyan = "\033[36m" if on else ""


def step(text: str) -> None:
    print(f"{C.cyan}==>{C.reset} {C.bold}{text}{C.reset}", flush=True)


def ok(text: str) -> None:
    print(f"  {C.green}ok{C.reset} {text}", flush=True)


def warn(text: str) -> None:
    print(f"  {C.yellow}!{C.reset} {text}", flush=True)


def fail(text: str) -> None:
    print(f"  {C.red}x{C.reset} {text}", flush=True)


def die(text: str, hint: str = "") -> "None":
    fail(text)
    if hint:
        print(f"\n{C.dim}{hint}{C.reset}", flush=True)
    raise SystemExit(1)


# --------------------------------------------------------------------------- #
# steps
# --------------------------------------------------------------------------- #
def check_python() -> None:
    step("Python")
    if sys.version_info < MIN_PYTHON:
        die(
            f"Python {'.'.join(map(str, MIN_PYTHON))}+ is required, found {sys.version.split()[0]}.",
            "Install a newer Python (3.12 recommended) and run this script again.",
        )
    ok(f"Python {sys.version.split()[0]} ({sys.executable})")


def in_venv() -> bool:
    return sys.prefix != sys.base_prefix and Path(sys.prefix).resolve() == VENV_DIR.resolve()


def venv_python() -> Path:
    if os.name == "nt":
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def ensure_venv() -> None:
    step("Virtual environment")
    if venv_python().exists():
        ok(f"reusing {VENV_DIR.relative_to(ROOT)}")
        return
    if VENV_DIR.exists():
        warn("existing .venv is broken, recreating it")
        shutil.rmtree(VENV_DIR, ignore_errors=True)
    try:
        venv.EnvBuilder(with_pip=True, clear=True).create(VENV_DIR)
    except Exception as exc:  # pragma: no cover - environment specific
        die(f"could not create a virtualenv: {exc}", "On Debian/Ubuntu: apt install python3-venv")
    ok(f"created {VENV_DIR.relative_to(ROOT)}")


def ensure_dependencies() -> None:
    step("Dependencies")
    py = str(venv_python())
    probe = (
        "import importlib.util as u, sys;"
        f"missing=[m for m in {REQUIRED_MODULES!r} if u.find_spec(m) is None];"
        "sys.exit(1 if missing else 0)"
    )
    # Fast path: everything already importable and requirements unchanged.
    if VENV_MARKER.exists() and VENV_MARKER.stat().st_mtime >= REQUIREMENTS.stat().st_mtime:
        if subprocess.run([py, "-c", probe], capture_output=True).returncode == 0:
            ok("already installed")
            return

    cmd = [py, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", str(REQUIREMENTS)]
    result = subprocess.run(cmd, cwd=ROOT)
    if result.returncode != 0:
        warn("pip install failed, retrying with verbose output…")
        subprocess.run([py, "-m", "pip", "install", "--disable-pip-version-check", "-r", str(REQUIREMENTS)], cwd=ROOT, check=True)
    VENV_MARKER.write_text("ok\n", encoding="utf-8")
    ok("installed from requirements.txt")


def ensure_env_file() -> None:
    """A local .env keeps SECRET_KEY stable between restarts.

    Django does not read .env by itself; this file is a *record* of the local
    defaults plus an easy place to change them. ``manage.py``/``tools/dev.py``
    load it before Django starts (see ``load_env_file``).
    """
    step("Local configuration")
    if ENV_FILE.exists():
        ok(".env found")
        return
    from secrets import token_urlsafe

    ENV_FILE.write_text(
        "# Local development settings generated by tools/dev.py\n"
        "# Django does not need this file, but keeping SECRET_KEY stable avoids\n"
        "# invalidating sessions on every restart.\n"
        f"DJANGO_SECRET_KEY={token_urlsafe(48)}\n"
        "DJANGO_DEBUG=1\n"
        "DJANGO_ALLOWED_HOSTS=*\n"
        "DJANGO_SSL_REDIRECT=0\n"
        "DB_ENGINE=sqlite\n"
        "CHANNEL_LAYER=memory\n"
        "CELERY_EAGER=1\n"
        "EG_ASGI=1\n"
        "EG_AUTO_MIGRATE=0\n",
        encoding="utf-8",
    )
    ok("wrote .env (SQLite + in-memory channels + eager Celery)")


def load_env_file() -> None:
    """Minimal .env loader (no python-dotenv dependency)."""
    if not ENV_FILE.exists():
        return
    for raw in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def run_manage(*args: str) -> None:
    subprocess.run([str(venv_python()), "manage.py", *args], cwd=ROOT, check=True)


def prepare_database(fresh: bool) -> None:
    step("Database")
    db_path = Path(os.environ.get("SQLITE_PATH", ROOT / "db.sqlite3"))
    if fresh and db_path.exists():
        for suffix in ("", "-wal", "-shm"):
            Path(f"{db_path}{suffix}").unlink(missing_ok=True)
        warn("previous database deleted (--fresh)")
    run_manage("migrate", "--noinput")
    ok(f"migrated ({db_path.name})")


def collect_static() -> None:
    step("Static files")
    run_manage("collectstatic", "--noinput", "-v", "0")
    ok("collected")


def ensure_admin() -> None:
    """Create/reset the local admin so the credentials printed below always work.

    The database is a local development file, so resetting a forgotten password
    is the safe behaviour here; ``tools/setup_host.py`` keeps it untouched when
    it is used on a real server.
    """
    env = {
        **os.environ,
        "EG_ADMIN_EMAIL": os.environ.get("EG_ADMIN_EMAIL", DEFAULT_ADMIN_EMAIL),
        "EG_ADMIN_PASSWORD": os.environ.get("EG_ADMIN_PASSWORD", DEFAULT_ADMIN_PASSWORD),
        "EG_ADMIN_KEEP_PASSWORD": "0",
    }
    subprocess.run([str(venv_python()), "tools/setup_host.py"], cwd=ROOT, env=env, check=True)


def seed() -> None:
    step("Demo data")
    subprocess.run([str(venv_python()), "tools/seed_demo.py"], cwd=ROOT, check=True)
    ok("teacher / student accounts and a camera-proctored exam")
    ensure_admin()
    ok(f"admin: {DEFAULT_ADMIN_EMAIL} / {DEFAULT_ADMIN_PASSWORD}")


def show_banner(host: str, port: int) -> None:
    shown_host = "127.0.0.1" if host in ("0.0.0.0", "::") else host
    base = f"http://{shown_host}:{port}"
    line = "─" * 52
    print(f"\n{C.cyan}{line}{C.reset}")
    print(f"  {C.bold}ExamGuard is running{C.reset}")
    print(f"  {C.dim}app{C.reset}      {base}/")
    print(f"  {C.dim}health{C.reset}   {base}/health/")
    print(f"  {C.dim}api docs{C.reset} {base}/api/docs/")
    print(f"  {C.dim}django{C.reset}    {base}/admin/")
    print(f"  {C.dim}admin{C.reset}    {DEFAULT_ADMIN_EMAIL} / {DEFAULT_ADMIN_PASSWORD}")
    print(f"  {C.dim}teacher{C.reset}  teacher@examguard.ir / ExamGuard-2026!")
    print(f"  {C.dim}student{C.reset}  student@examguard.ir / ExamGuard-2026!")
    print(f"{C.cyan}{line}{C.reset}\n  Ctrl+C to stop\n", flush=True)


def serve(host: str, port: int) -> None:
    step("Server")
    print(f"  {C.dim}http://127.0.0.1:{port}/  (Ctrl+C stops it){C.reset}\n", flush=True)
    try:
        run_manage("runserver", f"{host}:{port}")
    except KeyboardInterrupt:
        print("\n  stopped")
    except subprocess.CalledProcessError as exc:
        die(f"the server exited with code {exc.returncode}", "Scroll up for Django's error message.")


# --------------------------------------------------------------------------- #
def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare and run ExamGuard locally.")
    parser.add_argument("--host", default="0.0.0.0", help="bind address (default 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8000, help="port (default 8000)")
    parser.add_argument("--fresh", action="store_true", help="delete the local SQLite database first")
    parser.add_argument("--no-seed", action="store_true", help="do not create demo accounts/exam")
    parser.add_argument("--no-serve", action="store_true", help="prepare everything but do not start the server")
    args = parser.parse_args()

    check_python()
    ensure_venv()
    ensure_dependencies()

    load_env_file()
    ensure_env_file()
    load_env_file()  # pick up values written a moment ago

    prepare_database(args.fresh)
    collect_static()
    if not args.no_seed:
        seed()

    # Editing the .env file is the documented way to change local settings, so
    # make sure the child process sees it even on Windows.
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    if args.no_serve:
        ok("prepared, not started (--no-serve)")
        return
    show_banner(args.host, args.port)
    serve(args.host, args.port)


if __name__ == "__main__":
    main()
