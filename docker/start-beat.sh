#!/bin/sh
# Celery beat entrypoint (scheduler only; tiny RSS).
set -eu
if [ "${CELERY_EAGER:-0}" = "1" ]; then
  echo "[beat] CELERY_EAGER=1: scheduled tasks run on request, beat is idle."
  while true; do sleep 3600; done
fi
exec celery -A config beat --loglevel="${CELERY_LOG_LEVEL:-info}"
