# آزمون‌گارد (ExamGuard)

پلتفرم برگزاری آزمون آنلاین با پایش هوشمند، تصمیم انسانی، زمان‌بندی سمت سرور و رابط فارسی.

پروژه یک **Django Monolith** است؛ یعنی Backend و Frontend در همین Repository قرار دارند. رابط کاربری یک SPA سبک است که توسط Django از مسیر `ui/` سرو می‌شود و به React/Next.js نیاز ندارد.

## پیش‌نیازها

- Python 3.11 یا جدیدتر
- برای اجرای کامل Production: Docker و Docker Compose
- برای اجرای سریع Development: هیچ سرویس خارجی لازم نیست

## سریع‌ترین روش اجرا (Development)

این حالت از **SQLite + Channel Layer حافظه‌ای + Celery Eager** استفاده می‌کند؛ بنابراین فقط یک Process لازم است.

### Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

export DJANGO_SETTINGS_MODULE=config.dev_settings
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

سپس باز کنید:

```text
http://127.0.0.1:8000
```

### Windows PowerShell

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

$env:DJANGO_SETTINGS_MODULE="config.dev_settings"
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

### با Makefile

اگر `make` نصب دارید:

```bash
make install
make dev
```

ساخت ابرکاربر:

```bash
make superuser
```

## اجرای تست‌ها

تست‌ها به‌صورت خودکار از `config.test_settings` استفاده می‌کنند و به Postgres/Redis نیاز ندارند:

```bash
python -m pytest -q
```

یا:

```bash
make test
```

بررسی سلامت Django و Migrationها:

```bash
make check
```

## اجرا با Docker Compose

این روش مناسب Production یا تیم است و سرویس‌های زیر را بالا می‌آورد:

- `web`: Django + Daphne
- `db`: PostgreSQL
- `redis`: Cache / Channels / Celery Broker
- `worker`: Celery Worker
- `beat`: Celery Beat

```bash
cp .env.example .env
# فایل .env را ویرایش کنید؛ حداقل SECRET_KEY و POSTGRES_PASSWORD را تغییر دهید.
docker compose up --build
```

سپس:

```text
http://localhost:8000
```

ساخت ابرکاربر:

```bash
docker compose exec web python manage.py createsuperuser
```

مشاهده لاگ‌ها:

```bash
docker compose logs -f
```

توقف سرویس‌ها:

```bash
docker compose down
```

## سه مدل Settings

| فایل | کاربرد | دیتابیس | Redis/Celery |
|---|---|---|---|
| `config/dev_settings.py` | اجرای محلی بدون تنظیمات پیچیده | SQLite | Memory + Eager |
| `config/test_settings.py` | pytest و تست‌های خودکار | SQLite | Memory + Eager |
| `config/settings.py` | Production/Docker | PostgreSQL | Redis + Worker |

در Production حتماً از `config.settings` استفاده کنید و متغیرهای محیطی را از `.env.example` تنظیم کنید.

## ساختار پروژه

```text
ExamGuard/
├── config/                 # تنظیمات، URL، ASGI و Celery
│   ├── settings.py         # تنظیمات Production
│   ├── dev_settings.py     # تنظیمات اجرای سریع محلی
│   └── test_settings.py    # تنظیمات تست
├── accounts/               # کاربران، نقش‌ها و احراز هویت
├── organizations/          # سازمان‌ها و سطح دسترسی
├── exams/                  # آزمون‌ها، دسته‌بندی و لینک اشتراک
├── questions/              # سوالات و گزینه‌ها
├── attempts/               # شروع آزمون، پاسخ‌ها، تصحیح و نتایج
├── monitoring/             # رویدادها، WebSocket و پایش
├── risk_engine/            # امتیاز ریسک و بررسی انسانی
├── network_intelligence/   # تحلیل IP و شبکه
├── audit/                  # لاگ حسابرسی
├── ui/                     # رابط کاربری فارسی و Static Files
│   ├── templates/ui/
│   └── static/ui/
├── tests/                  # تست‌های Backend و UI
├── docker-compose.yml
├── Dockerfile
├── Makefile
└── requirements.txt
```

## رفع خطاهای رایج

### `Missing required environment variable: DJANGO_SECRET_KEY`

یعنی دارید از `config.settings` بدون Environment اجرا می‌کنید. برای اجرای محلی از `config.dev_settings` استفاده کنید:

```bash
DJANGO_SETTINGS_MODULE=config.dev_settings python manage.py runserver
```

### خطای Static Manifest

در Development از `config.dev_settings` استفاده کنید. در Production باید Static Files جمع‌آوری شوند؛ Dockerfile این کار را خودکار انجام می‌دهد.

### پورت `8000` اشغال است

پورت دیگری انتخاب کنید:

```bash
DJANGO_SETTINGS_MODULE=config.dev_settings python manage.py runserver 8001
```

### WebSocket در Production کار نمی‌کند

مطمئن شوید:

- Daphne اجرا می‌شود، نه Gunicorn/Werkzeug
- `CHANNEL_LAYER=redis` است
- سرویس Redis در دسترس است
- دامنه در `DJANGO_ALLOWED_HOSTS` قرار دارد
