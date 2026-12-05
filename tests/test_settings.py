import os
import subprocess
import sys
from pathlib import Path


def test_settings_work_without_any_environment_variables():
    env = os.environ.copy()
    for key in list(env):
        if (
            key.startswith("DJANGO_")
            or key.startswith("POSTGRES_")
            or key in {
                "DB_ENGINE",
                "CHANNEL_LAYER",
                "REDIS_URL",
                "CELERY_EAGER",
                "CORS_ALLOWED_ORIGINS",
                "CSRF_TRUSTED_ORIGINS",
                "TRUSTED_PROXY_COUNT",
                "AUTH_THROTTLE_RATE",
                "MONITORING_RETENTION_DAYS",
            }
        ):
            env.pop(key, None)

    code = """
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django
django.setup()

from django.core.management import call_command
call_command('check')

import config.settings as s
assert s.SECRET_KEY
assert s.DEBUG is True
assert s.ALLOWED_HOSTS == ['*']
assert s.DATABASES['default']['ENGINE'] == 'django.db.backends.sqlite3'
assert s.CHANNEL_LAYERS['default']['BACKEND'] == 'channels.layers.InMemoryChannelLayer'
assert s.CELERY_TASK_ALWAYS_EAGER is True
assert s.STORAGES['staticfiles']['BACKEND'] == 'django.contrib.staticfiles.storage.StaticFilesStorage'
"""
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
    )

    assert result.returncode == 0, result.stderr
