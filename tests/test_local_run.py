"""The local runner (``tools/dev.py``) and the optional ``.env`` loader.

These tests are cheap: they never install anything and never start a server.
They only guarantee that the "one command" path stays trustworthy — a broken
jig would be the first thing a new developer meets.
"""

import os
import subprocess
import sys
from pathlib import Path

import pytest

from config.env import load_dotenv, parse_env_text

ROOT = Path(__file__).resolve().parents[1]
DEV = ROOT / "tools" / "dev.py"


# --------------------------------------------------------------------------- #
# .env parsing
# --------------------------------------------------------------------------- #
def test_parse_env_text_handles_comments_quotes_and_export():
    values = parse_env_text(
        """
        # a comment
        DJANGO_DEBUG=1
        export DJANGO_ALLOWED_HOSTS="examguard.weblines.ir"
        EMPTY=
        DJANGO_SECRET_KEY='abc=def'
        not a pair
        """
    )
    assert values["DJANGO_DEBUG"] == "1"
    assert values["DJANGO_ALLOWED_HOSTS"] == "examguard.weblines.ir"
    assert values["EMPTY"] == ""
    assert values["DJANGO_SECRET_KEY"] == "abc=def"
    assert "not a pair" not in values


def test_load_dotenv_never_overrides_real_environment(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text("DJANGO_DEBUG=0\nEG_JIG_TEST_ONLY=from-file\n", encoding="utf-8")
    monkeypatch.setenv("DJANGO_DEBUG", "1")
    monkeypatch.delenv("EG_JIG_TEST_ONLY", raising=False)

    applied = load_dotenv(env_file)

    assert os.environ["DJANGO_DEBUG"] == "1"  # real env wins
    assert os.environ["EG_JIG_TEST_ONLY"] == "from-file"
    assert applied == ["EG_JIG_TEST_ONLY"]


def test_load_dotenv_is_a_noop_without_a_file(tmp_path):
    assert load_dotenv(tmp_path / "missing.env") == []


# --------------------------------------------------------------------------- #
# settings still boot from an .env file alone
# --------------------------------------------------------------------------- #
def test_settings_boot_with_only_a_dotenv_file(tmp_path):
    """A developer who edits .env (no exports) must get exactly those settings."""
    env_file = tmp_path / ".env"
    env_file.write_text(
        "DJANGO_SECRET_KEY=jig-dotenv-secret\n"
        "DJANGO_DEBUG=0\n"
        "DJANGO_ALLOWED_HOSTS=localhost\n"
        "DB_ENGINE=sqlite\n",
        encoding="utf-8",
    )
    code = f"""
import os
from pathlib import Path
from config.env import load_dotenv
load_dotenv(Path({str(env_file)!r}))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django; django.setup()
import config.settings as s
assert s.SECRET_KEY == 'jig-dotenv-secret', s.SECRET_KEY
assert s.DEBUG is False
assert s.ALLOWED_HOSTS == ['localhost']
assert s.DATABASES['default']['ENGINE'] == 'django.db.backends.sqlite3'
print('ok')
"""
    env = {k: v for k, v in os.environ.items() if not k.startswith(("DJANGO_", "SQLITE_"))}
    env.pop("DB_ENGINE", None)
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=ROOT, env=env, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
    assert "ok" in result.stdout


# --------------------------------------------------------------------------- #
# the runner itself
# --------------------------------------------------------------------------- #
def test_dev_runner_exposes_help_and_documented_flags():
    result = subprocess.run(
        [sys.executable, str(DEV), "--help"], cwd=ROOT, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
    for flag in ("--host", "--port", "--fresh", "--no-seed", "--no-serve"):
        assert flag in result.stdout


def test_dev_runner_refuses_old_python(monkeypatch):
    sys.path.insert(0, str(ROOT))
    import importlib

    dev = importlib.import_module("tools.dev")
    monkeypatch.setattr(dev.sys, "version_info", (3, 8, 0))
    with pytest.raises(SystemExit) as excinfo:
        dev.check_python()
    assert excinfo.value.code == 1


def test_launcher_scripts_exist_and_point_to_the_runner():
    sh = (ROOT / "run.sh").read_text(encoding="utf-8")
    bat = (ROOT / "run.bat").read_text(encoding="utf-8")
    assert "tools/dev.py" in sh and "tools/dev.py" in bat
    assert "python3.12" in sh, "run.sh must prefer modern interpreters"
    assert "py -3" in bat, "run.bat should work through the Windows py launcher"
    assert os.access(ROOT / "run.sh", os.X_OK), "run.sh must be executable"


def test_makefile_documents_the_one_command_runner():
    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    assert "tools/dev.py" in makefile


def test_demo_seed_stays_idempotent():
    """The jig runs the seed on every start; it must not duplicate data."""
    code = """
import os, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.test_settings')
django.setup()
from django.core.management import call_command
call_command('migrate', interactive=False, verbosity=0)
import importlib.util, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('seed_demo', Path('tools/seed_demo.py'))
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
mod.main(); mod.main()
from accounts.models import User
from exams.models import Exam
assert User.objects.filter(email='teacher@examguard.ir').count() == 1
assert Exam.objects.filter(owner__email='teacher@examguard.ir').count() == 1
print('ok')
"""
    env = {k: v for k, v in os.environ.items() if not k.startswith(("DJANGO_", "SQLITE_", "DB_ENGINE"))}
    env["DJANGO_SETTINGS_MODULE"] = "config.test_settings"
    env["PYTHONPATH"] = str(ROOT)
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=ROOT, env=env, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
    assert "ok" in result.stdout
