"""Zero-config local development settings.

Use: DJANGO_SETTINGS_MODULE=config.dev_settings python manage.py runserver

This mode uses SQLite, an in-memory channel layer and eager Celery tasks so a
single developer process can run the whole application without Postgres/Redis.
Production continues to use config.settings and requires explicit environment
variables.
"""

import os

os.environ.setdefault("DJANGO_SECRET_KEY", "dev-only-secret-key-not-for-production-1234567890")
os.environ.setdefault("DJANGO_DEBUG", "1")
os.environ.setdefault("DJANGO_SSL_REDIRECT", "0")
os.environ.setdefault("DB_ENGINE", "sqlite")
os.environ.setdefault("CHANNEL_LAYER", "memory")
os.environ.setdefault("CELERY_EAGER", "1")
os.environ.setdefault("AUTH_THROTTLE_RATE", "1000/min")

from config.settings import *  # noqa: E402,F401,F403


# Local development only. Set DJANGO_DEV_ALLOW_ALL_HOSTS=1 for sandbox previews.
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "testserver", "[::1]"]
if os.environ.get("DJANGO_DEV_ALLOW_ALL_HOSTS") == "1":
    ALLOWED_HOSTS = ["*"]

CORS_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS.copy()

# runserver serves static files through Django's finders in DEBUG mode. Avoid
# requiring a collectstatic pass just to render the UI locally.
STORAGES = {
    **STORAGES,
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
