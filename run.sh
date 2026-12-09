#!/usr/bin/env sh
# ExamGuard one-command launcher for macOS / Linux.
#
#   ./run.sh          # start on http://127.0.0.1:8000
#   ./run.sh --fresh  # wipe the local database and rebuild demo data
#
# Any argument is forwarded to tools/dev.py (see --help).
set -eu

cd "$(dirname "$0")"

PYTHON=""
for candidate in python3.13 python3.12 python3.11 python3 python; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PYTHON="$candidate"
    break
  fi
done

if [ -z "$PYTHON" ]; then
  echo "[x] Python was not found."
  echo "    Install Python 3.11+ first:"
  echo "      macOS:  brew install python@3.12"
  echo "      Ubuntu: sudo apt install python3 python3-venv"
  exit 1
fi

exec "$PYTHON" tools/dev.py "$@"
