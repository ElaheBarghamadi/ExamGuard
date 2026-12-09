"""One-time setup for a managed host (no shell needed on some platforms).

Run after deploy:
    python manage.py shell < tools/setup_host.py
or  python tools/setup_host.py

It never touches existing data. By default it also *keeps* an existing password,
so re-running it (for example from ``tools/dev.py``) cannot lock you out; set
``EG_ADMIN_KEEP_PASSWORD=0`` to force a password reset.
"""

import os
import sys
from pathlib import Path

import django

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from accounts.models import Role, User  # noqa: E402

EMAIL = os.environ.get("EG_ADMIN_EMAIL", "elahebarghamady@gmail.com")
PASSWORD = os.environ.get("EG_ADMIN_PASSWORD", "")
KEEP_PASSWORD = os.environ.get("EG_ADMIN_KEEP_PASSWORD", "0") == "1"


def main():
    if not PASSWORD:
        print("EG_ADMIN_PASSWORD is empty: export it before running this script.")
        return
    user = User.objects.filter(email__iexact=EMAIL).first()
    if user is None:
        user = User(email=EMAIL, full_name="مدیر سامانه", role=Role.ADMIN)
    user.role = Role.ADMIN
    if not (KEEP_PASSWORD and user.has_usable_password()):
        user.set_password(PASSWORD)
    user.is_staff = True
    user.is_superuser = True
    user.save()
    print(f"admin ready: {user.email}")


if __name__ == "__main__":
    main()
