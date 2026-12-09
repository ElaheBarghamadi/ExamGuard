FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DJANGO_DEBUG=0 \
    # Single-container / small-host defaults: SQLite + in-memory channel layer.
    # docker-compose.yml overrides these for the full Postgres/Redis stack.
    DB_ENGINE=sqlite \
    EG_ASGI=0 \
    EG_AUTO_MIGRATE=0 \
    EG_BOOT_MARKER=/app/data/.boot-ok

WORKDIR /app

# System deps kept intentionally tiny: psycopg binary wheels need libpq at runtime
# only in the Postgres profile, curl is used by the container healthcheck.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

RUN chmod +x docker/*.sh

# Writable, volume-backed locations (see the compose files).
RUN mkdir -p /app/data /app/media /app/staticfiles \
    && DJANGO_SECRET_KEY=build-only EG_STATIC_MANIFEST=1 \
       python manage.py collectstatic --noinput --settings=config.settings

EXPOSE 8000

# Default command matches the lightweight single-container setup. The full
# docker-compose.yml overrides it with Daphne for WebSocket proctoring.
#   --workers 1 keeps RSS under ~250 MB on a 512 MB plan; threads handle I/O.
CMD ["sh", "-c", "python manage.py migrate --noinput && gunicorn config.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers ${WEB_CONCURRENCY:-1} --threads 4 --timeout 120 --access-logfile - --error-logfile -"]
