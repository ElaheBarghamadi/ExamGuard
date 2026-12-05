"""Self-contained settings for the test suite.

pytest-django loads the settings module before importing conftest.py, so the
test-only environment must be configured here rather than in a fixture file.
"""
import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-production-use-1234567890")
os.environ.setdefault("DB_ENGINE", "sqlite")
os.environ.setdefault("CHANNEL_LAYER", "memory")
os.environ.setdefault("AUTH_THROTTLE_RATE", "1000/min")
os.environ.setdefault("CELERY_EAGER", "1")

from config.settings import *  # noqa: E402,F401,F403
