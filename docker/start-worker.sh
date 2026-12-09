#!/bin/sh
# Celery worker entrypoint: refuses to explode on tiny hosts and supports an
# instant "eager mode" so the whole stack can run on a 512 MB plan.
set -eu
echo "[worker] $(date -u +%H:%M:%S) eager=${CELERY_EAGER:-0} concurrency=${CELERY_CONCURRENCY:-2}"

if [ "${CELERY_EAGER:-0}" = "1" ]; then
  echo "[worker] CELERY_EAGER=1: tasks run inside the web process, no worker needed."
  # Idle instead of exiting so the platform does not keep restarting us.
  while true; do sleep 3600; done
fi

exec celery -A config worker \
  --loglevel="${CELERY_LOG_LEVEL:-info}" \
  --concurrency="${CELERY_CONCURRENCY:-2}" \
  --max-tasks-per-child=50
