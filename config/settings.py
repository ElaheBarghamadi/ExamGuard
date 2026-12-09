import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Optional .env next to manage.py. Real environment variables win, so this only
# fills in what a local developer has not exported (see config/env.py).
from config.env import load_dotenv  # noqa: E402

load_dotenv()


def env(name, default=None, required=False):
    value = os.environ.get(name, default)
    if required and value in (None, ""):
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def env_list(name, default=""):
    return [x.strip() for x in env(name, default).split(",") if x.strip()]


# Zero-config development defaults. Production deployments should override
# these through environment variables (see .env.example).
SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-only-secret-key-change-before-production-1234567890")
DEBUG = env("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "*")

# ASGI (Daphne/Channels) is optional: managed hosts that only run gunicorn + WSGI
# can set EG_ASGI=0 and the project still starts (live WebSocket proctoring then
# degrades to the REST fallback, which every client already supports).
EG_ASGI = env("EG_ASGI", "1") == "1"

INSTALLED_APPS = [
    *(["daphne"] if EG_ASGI else []),
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "drf_spectacular",
    "channels",
    "organizations",
    "accounts",
    "audit",
    "exams",
    "questions",
    "attempts",
    "monitoring",
    "risk_engine",
    "network_intelligence",
    "ui",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application" if EG_ASGI else None

# --- Database ---
if env("DB_ENGINE", "sqlite") == "sqlite":
    # DATA_DIR lets container images keep the SQLite file on a persistent volume.
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": env("SQLITE_PATH", str(BASE_DIR / "db.sqlite3")),
            "OPTIONS": {"timeout": 20, "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;"},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("POSTGRES_DB", "examguard"),
            "USER": env("POSTGRES_USER", "examguard"),
            "PASSWORD": env("POSTGRES_PASSWORD", "examguard"),
            "HOST": env("POSTGRES_HOST", "localhost"),
            "OPTIONS": {"connect_timeout": 5},
            "PORT": env("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": 60,
        }
    }

# --- Redis: channel layer, cache, Celery ---
REDIS_URL = env("REDIS_URL", "redis://redis:6379/0")
if env("CHANNEL_LAYER", "memory") == "memory":
    CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
else:
    CHANNEL_LAYERS = {
        "default": {"BACKEND": "channels_redis.core.RedisChannelLayer", "CONFIG": {"hosts": [REDIS_URL]}}
    }
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL

# --- Auth ---
AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=1),
    "ROTATE_REFRESH_TOKENS": False,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "600/min",
        "auth": env("AUTH_THROTTLE_RATE", "10/min"),
        "events": "240/min",
        "snapshots": "60/min",
    },
}
SPECTACULAR_SETTINGS = {
    "TITLE": "ExamGuard API",
    "DESCRIPTION": "AI-assisted examination and integrity monitoring platform.",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# --- CORS / CSRF: explicit origins only, never wildcard ---
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
)
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
)
# Development convenience: ALLOWED_HOSTS="*" would otherwise reject WebSocket
# connections that arrive through a preview proxy or tunnel, which breaks live
# proctoring in exactly the environment developers test in.
if "*" in ALLOWED_HOSTS:
    CSRF_TRUSTED_ORIGINS.append("https://*")

# --- Security headers / cookies ---
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_HTTPONLY = True
SECURE_SSL_REDIRECT = env("DJANGO_SSL_REDIRECT", "0") == "1"
SECURE_CONTENT_TYPE_NOSNIFF = True
# SAMEORIGIN keeps clickjacking protection while still allowing the app to be
# embedded by its own pages (and by same-origin previews). Set
# EG_FRAME_OPTIONS=DENY to lock it down completely.
X_FRAME_OPTIONS = env("EG_FRAME_OPTIONS", "SAMEORIGIN")
SECURE_REFERRER_POLICY = "same-origin"
# Behind a reverse proxy / managed platform the request arrives over plain HTTP
# with X-Forwarded-Proto: https. Without this, Django thinks the site is insecure
# and SECURE_SSL_REDIRECT would loop forever.
if int(env("TRUSTED_PROXY_COUNT", "0")) > 0 or env("EG_BEHIND_PROXY", "0") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# --- i18n ---
LANGUAGE_CODE = "fa"
TIME_ZONE = "Asia/Tehran"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# Manifest storage gives hashed, cache-busted asset names, but only works when
# collectstatic has actually run (Dockerfile does that; some PaaS hosts do not).
_manifest_path = BASE_DIR / "staticfiles" / "staticfiles.json"
_have_manifest = _manifest_path.exists()
_want_manifest = env("EG_STATIC_MANIFEST", "auto").lower()
if DEBUG:
    staticfiles_backend = "django.contrib.staticfiles.storage.StaticFilesStorage"
elif _want_manifest in ("1", "true", "yes") or (_want_manifest == "auto" and _have_manifest):
    # Hashed, immutable asset names. Requires a collectstatic pass (Dockerfile does it).
    staticfiles_backend = "whitenoise.storage.CompressedManifestStaticFilesStorage"
else:
    # Fresh PaaS deploy without collectstatic: serve the original files through
    # WhiteNoise instead of crashing with a missing-manifest error.
    staticfiles_backend = "whitenoise.storage.CompressedStaticFilesStorage"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": staticfiles_backend},
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Presence gate (camera proctoring) ---
# While a camera-monitored attempt is running, the examinee's answers are locked
# and the page is dimmed as soon as the server stops seeing a live face. The
# lock is server-side state, so it holds across a page reload or a new device.
#   REQUIRE_FACE_PRESENCE=1  lock answers when no face is visible
#   PRESENCE_HOLD_OFF_SECONDS  how long to wait before locking (camera warm-up,
#                              a quick lean out of frame, a blink of the detector)
#   PRESENCE_GRACE_SECONDS     how long a heartbeat without a face keeps the
#                              attempt unlocked
#   PRESENCE_MAX_SECONDS       0 = wait indefinitely; otherwise auto-submit the
#                              attempt after being hidden this long
PRESENCE_REQUIRED = env("REQUIRE_FACE_PRESENCE", "1") == "1"
PRESENCE_HOLD_OFF_SECONDS = int(env("PRESENCE_HOLD_OFF_SECONDS", "5"))
PRESENCE_GRACE_SECONDS = int(env("PRESENCE_GRACE_SECONDS", "4"))
PRESENCE_MAX_SECONDS = int(env("PRESENCE_MAX_SECONDS", "0"))
PRESENCE_STRIKE_LIMIT = int(env("PRESENCE_STRIKE_LIMIT", "10"))  # 0 disables the strike rule
PRESENCE_TICKET_TTL = 90  # seconds a paused student may remain unlocked without a fresh face

CELERY_BEAT_SCHEDULE = {
    "auto-submit-expired-attempts": {"task": "attempts.tasks.auto_submit_expired", "schedule": 60.0},
}

MONITORING_RETENTION_DAYS = int(env("MONITORING_RETENTION_DAYS", "180"))

# --- Proctoring snapshots (camera evidence for human review) ---
MEDIA_ROOT = BASE_DIR / "media"
MEDIA_URL = "media/"
SNAPSHOT_STORAGE = env("SNAPSHOT_STORAGE", "local").lower()  # local | s3
SNAPSHOT_S3_BUCKET = env("SNAPSHOT_S3_BUCKET", "")
SNAPSHOT_S3_ENDPOINT = env("SNAPSHOT_S3_ENDPOINT", "")
SNAPSHOT_S3_REGION = env("SNAPSHOT_S3_REGION", "")
SNAPSHOT_INTERVAL_SECONDS = int(env("SNAPSHOT_INTERVAL_SECONDS", "90"))
SNAPSHOT_EVENT_MIN_GAP_SECONDS = int(env("SNAPSHOT_EVENT_MIN_GAP_SECONDS", "20"))
CELERY_BEAT_SCHEDULE["purge-old-monitoring-events"] = {"task": "monitoring.tasks.purge_old_events", "schedule": 86400.0}
CELERY_BEAT_SCHEDULE["purge-old-proctoring-snapshots"] = {"task": "monitoring.tasks.purge_old_snapshots", "schedule": 86400.0}

# Reverse proxies in front of the app whose X-Forwarded-For entries may be trusted (0 = use the socket address).
TRUSTED_PROXY_COUNT = int(env("TRUSTED_PROXY_COUNT", "0"))
CELERY_TASK_ALWAYS_EAGER = env("CELERY_EAGER", "1") == "1"  # zero-config development default
CELERY_TASK_EAGER_PROPAGATES = True
