import os

# Test-only environment: SQLite + in-memory layers, so tests need no Postgres/Redis.
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-production-use-1234567890")
os.environ.setdefault("DB_ENGINE", "sqlite")
os.environ.setdefault("CHANNEL_LAYER", "memory")
os.environ.setdefault("AUTH_THROTTLE_RATE", "1000/min")
os.environ.setdefault("CELERY_EAGER", "1")
