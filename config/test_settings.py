"""Self-contained settings for the test suite.

pytest-django loads the settings module before importing conftest.py, so the
test-only environment must be configured here rather than in a fixture file.
"""
import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-production-use-1234567890")
os.environ.setdefault("DJANGO_DEBUG", "1")
os.environ.setdefault("DB_ENGINE", "sqlite")
os.environ.setdefault("CHANNEL_LAYER", "memory")
os.environ.setdefault("AUTH_THROTTLE_RATE", "1000/min")
os.environ.setdefault("CELERY_EAGER", "1")

from config.settings import *  # noqa: E402,F401,F403

# Tests render templates without a collectstatic pass. Keep production's
# WhiteNoise manifest storage, but use Django's development storage here.
STORAGES = {
    **STORAGES,
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
