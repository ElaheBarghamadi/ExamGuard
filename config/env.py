"""Tiny, dependency-free ``.env`` support.

The project is deliberately zero-config: every setting has a safe default, so
``.env`` is optional. When the file exists (created by ``tools/dev.py`` or copied
from ``.env.example``) it is loaded *without overriding* variables that are
already set, which means a platform or a shell export always wins.
"""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def parse_env_text(text: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if key.startswith("export "):
            key = key[len("export ") :].strip()
        if not key:
            continue
        values[key] = value.strip().strip('"').strip("'")
    return values


def load_dotenv(path: Path | None = None) -> list[str]:
    """Load ``.env`` next to the project root. Returns the keys that were used."""
    env_file = Path(path) if path else BASE_DIR / ".env"
    if not env_file.exists():
        return []
    try:
        text = env_file.read_text(encoding="utf-8", errors="replace")
    except OSError:  # unreadable file must never break the boot
        return []
    applied = []
    for key, value in parse_env_text(text).items():
        if key in os.environ:
            continue
        os.environ[key] = value
        applied.append(key)
    return applied
