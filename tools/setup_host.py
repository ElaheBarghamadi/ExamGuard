"""One-time setup for a managed host (no shell needed on some platforms).

Run after deploy:
    python manage.py shell < tools/setup_host.py
or  python tools/setup_host.py

It only creates the admin user if it is missing; it never touches existing data.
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


def main():
    if not PASSWORD:
        print("EG_ADMIN_PASSWORD is empty: export it before running this script.")
        return
    user = User.objects.filter(email__iexact=EMAIL).first()
    if user is None:
        user = User(email=EMAIL, full_name="مدیر سامانه", role=Role.ADMIN)
    user.role = Role.ADMIN
    user.set_password(PASSWORD)
    user.is_staff = True
    user.is_superuser = True
    user.save()
    print(f"admin ready: {user.email}")


if __name__ == "__main__":
    main()
