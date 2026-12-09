"""Create a demo exam with camera proctoring so the UI can be explored immediately.

Usage:
    python manage.py shell < tools/seed_demo.py
    # or, with the venv active:
    DJANGO_SETTINGS_MODULE=config.settings python tools/seed_demo.py
"""

import os
import sys
from pathlib import Path

import django

# Allow `python tools/seed_demo.py` from the repository root.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.utils import timezone  # noqa: E402

from accounts.models import User  # noqa: E402
from exams.models import Exam, ExamStatus, MonitoringMode  # noqa: E402
from questions.models import Choice, Question, QuestionType  # noqa: E402

PASSWORD = "ExamGuard-2026!"


def upsert_user(email, role, name):
    user, created = User.objects.get_or_create(email=email, defaults={"full_name": name, "role": role})
    user.full_name = name
    user.role = role
    user.set_password(PASSWORD)
    user.save()
    return user, created


def main():
    instructor, _ = upsert_user("teacher@examguard.ir", "instructor", "سارا احمدی")
    upsert_user("student@examguard.ir", "student", "علی رضایی")
    upsert_user("second@examguard.ir", "student", "مریم کریمی")

    exam, _ = Exam.objects.get_or_create(
        owner=instructor,
        title="آزمون میان‌ترم امنیت نرم‌افزار",
        defaults={
            "description": "آزمون نمونه با پایش زنده دوربین، تحلیل رویدادهای مرورگر و امتیاز ریسک قابل‌توضیح.",
            "duration_minutes": 45,
            "max_attempts": 2,
            "passing_score": 50,
            "status": ExamStatus.PUBLISHED,
            "monitoring_mode": MonitoringMode.CAMERA,
            "audio_monitoring": True,
            "starts_at": timezone.now() - timezone.timedelta(minutes=5),
        },
    )
    exam.status = ExamStatus.PUBLISHED
    exam.monitoring_mode = MonitoringMode.CAMERA
    exam.audio_monitoring = True
    exam.save()

    if not exam.questions.exists():
        mcq = Question.objects.create(
            exam=exam, type=QuestionType.MCQ, text="کدام مورد بهترین دفاع در برابر حمله XSS است؟", points=2
        )
        for text, correct in [
            ("خروجی‌گیری امن و اعتبارسنجی ورودی", True),
            ("استفاده از HTTPS به‌تنهایی", False),
            ("مخفی کردن کد جاوااسکریپت", False),
            ("افزودن هدر CORS باز", False),
        ]:
            Choice.objects.create(question=mcq, text=text, is_correct=correct)
        Question.objects.create(
            exam=exam,
            type=QuestionType.TRUE_FALSE,
            text="زمان‌بندی آزمون باید در سمت سرور کنترل شود.",
            points=1,
            tf_answer=True,
        )
        Question.objects.create(
            exam=exam,
            type=QuestionType.SHORT,
            text="یکی از سیگنال‌های پایش مرورگر را نام ببرید.",
            points=1,
            accepted_answers=["تغییر تب", "خروج از تمام‌صفحه", "از دست دادن تمرکز پنجره"],
        )
        Question.objects.create(
            exam=exam,
            type=QuestionType.DESCRIPTIVE,
            text="روش‌های مقابله با تقلب آنلاین را توضیح دهید.",
            points=6,
        )

    print("Demo ready")
    print(f"  instructor: teacher@examguard.ir / {PASSWORD}")
    print(f"  student:    student@examguard.ir / {PASSWORD}")
    print(f"  exam:       {exam.title} ({exam.id})")


if __name__ == "__main__":
    main()
