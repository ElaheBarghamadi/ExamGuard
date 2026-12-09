#!/bin/sh
# ExamGuard entrypoint for the single-container profile.
#
# Everything it does is logged prefixed with "[web]" so that an EMPTY log is
# itself a diagnosis: the container was killed before Python started (usually
# out of memory), not a Django traceback.
set -eu

started_at=$(date -u +%H:%M:%S)
echo "[web] $started_at booting"
echo "[web] uid=$(id -u) python=$(python -V 2>&1)"
echo "[web] settings=${DJANGO_SETTINGS_MODULE:-config.settings} debug=${DJANGO_DEBUG:-?} db=${DB_ENGINE:-sqlite} asgi=${EG_ASGI:-1}"

# Container memory (helps tell OOM apart from a code error). Best effort.
if [ -r /sys/fs/cgroup/memory.max ]; then
  echo "[web] cgroup memory.max=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || echo unknown)"
elif [ -r /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then
  echo "[web] cgroup memory.limit=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo unknown)"
fi
if [ -r /proc/meminfo ]; then
  echo "[web] $(awk '/MemTotal/ {printf "host MemTotal=%.0f MB", $2/1024}' /proc/meminfo)"
fi

if [ -z "${DJANGO_SECRET_KEY:-}" ]; then
  echo "[web] WARNING: DJANGO_SECRET_KEY is not set; using the development default."
fi

echo "[web] running migrations..."
python manage.py migrate --noinput || { echo "[web] FATAL: migrate failed"; exit 1; }

echo "[web] collecting static files..."
python manage.py collectstatic --noinput --clear >/dev/null 2>&1 || echo "[web] collectstatic skipped (non-fatal)"

PORT="${PORT:-8000}"
echo "[web] starting server on 0.0.0.0:${PORT}"

if [ "${EG_ASGI:-1}" = "1" ]; then
  exec daphne -b 0.0.0.0 -p "${PORT}" config.asgi:application
fi

exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT}" \
  --workers "${WEB_CONCURRENCY:-1}" \
  --threads "${WEB_THREADS:-4}" \
  --timeout 120 \
  --max-requests 500 \
  --max-requests-jitter 80 \
  --access-logfile - \
  --error-logfile -
