"""Optional explicit development settings.

config.settings already defaults to SQLite, in-memory channels, eager Celery,
and development static storage. This module only narrows hosts and CORS origins
for local development.
"""

from config.settings import *  # noqa: E402,F401,F403


ALLOWED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "testserver", "[::1]"]

CORS_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS.copy()

REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {
        **REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],
        "auth": "1000/min",
    },
}

# runserver serves static files through Django's finders in DEBUG mode. Avoid
# requiring a collectstatic pass just to render the UI locally.
STORAGES = {
    **STORAGES,
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
