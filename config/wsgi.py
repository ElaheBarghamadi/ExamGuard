"""WSGI entrypoint.

Managed Django hosts (Weblines Cloud, Render, Railway, ...) discover this file and
run it with gunicorn. On such hosts there is no build step, so schema and static
files are prepared on the first boot instead of at deploy time.

Set ``EG_AUTO_MIGRATE=0`` if your platform already runs ``migrate`` in its own
release command.
"""

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")


def _bootstrap_once():
    """Idempotent first-boot preparation: migrate, then collect static files."""

    if os.environ.get("EG_AUTO_MIGRATE", "1") != "1":
        return
    marker = os.environ.get("EG_BOOT_MARKER", "/tmp/examguard-boot-ok")
    if os.path.exists(marker):
        return
    try:
        import django

        django.setup()
        from django.core.management import call_command

        call_command("migrate", interactive=False, verbosity=1)
        call_command("collectstatic", interactive=False, verbosity=0, clear=False)
        with open(marker, "w", encoding="utf-8") as handle:
            handle.write("ok")
    except Exception as exc:  # pragma: no cover - deployment guard
        # Never crash the worker: the app still serves and the platform logs the reason.
        print(f"[examguard] first-boot preparation skipped: {exc}", flush=True)


_bootstrap_once()

application = get_wsgi_application()
