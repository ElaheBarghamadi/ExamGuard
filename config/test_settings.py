"""Self-contained settings for the test suite.

pytest-django loads the settings module before importing conftest.py, so the
test-only overrides live here rather than in a fixture file.
"""

from config.settings import *  # noqa: E402,F401,F403


SECRET_KEY = "test-only-secret-key-not-for-production-use-1234567890"
DEBUG = True
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

# The suite must never touch a real database, Redis or Celery broker, whatever a
# developer's local .env happens to say.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
        "OPTIONS": {"timeout": 20},
    }
}
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
CELERY_TASK_ALWAYS_EAGER = True

REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {
        **REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],
        "auth": "1000/min",
    },
}

# Tests render templates without a collectstatic pass. Keep production's
# WhiteNoise manifest storage, but use Django's development storage here.
STORAGES = {
    **STORAGES,
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


# Snapshot evidence is written to a throwaway directory during tests.
import tempfile  # noqa: E402

MEDIA_ROOT = tempfile.mkdtemp(prefix="examguard-test-media-")
SNAPSHOT_STORAGE = "local"
