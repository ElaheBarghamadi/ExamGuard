# آزمون‌گارد (ExamGuard)

پلتفرم برگزاری آزمون آنلاین با پایش هوشمند، تصمیم انسانی، زمان‌بندی سمت سرور و رابط فارسی.

پروژه یک **Django Monolith** است؛ یعنی Backend و Frontend در همین Repository قرار دارند. رابط کاربری یک SPA سبک است که توسط Django از مسیر `ui/` سرو می‌شود و به React/Next.js نیاز ندارد.

## پیش‌نیازها

- Python 3.11 یا جدیدتر
- برای اجرای کامل Production: Docker و Docker Compose
- برای اجرای سریع Development: هیچ سرویس خارجی لازم نیست

## سریع‌ترین روش اجرا (Development)

این حالت از **SQLite + Channel Layer حافظه‌ای + Celery Eager** استفاده می‌کند؛ بنابراین فقط یک Process لازم است. **هیچ متغیر محیطی یا فایل `.env` لازم نیست.**

### Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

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

این روش برای اجرای یکپارچهٔ PostgreSQL و Redis مناسب است و سرویس‌های زیر را بالا می‌آورد. مقادیر پیش‌فرض برای Development هستند؛ پیش از Production حتماً Secret و Password را تغییر دهید.

- `web`: Django + Daphne
- `db`: PostgreSQL
- `redis`: Cache / Channels / Celery Broker
- `worker`: Celery Worker
- `beat`: Celery Beat

```bash
docker compose up --build
```

همهٔ مقادیر پیش‌فرض داخل `docker-compose.yml` قرار دارند و نیازی به `.env` نیست. برای Production می‌توانید `.env.example` را به `.env` کپی و مقادیر امن قرار دهید.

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
| `config/settings.py` | اجرای پیش‌فرض بدون Environment | SQLite | Memory + Eager |
| `config/dev_settings.py` | تنظیمات صریح Development | SQLite | Memory + Eager |
| `config/test_settings.py` | pytest و تست‌های خودکار | SQLite | Memory + Eager |

برای Production باید Secret و Password امن قرار دهید و دیتابیس PostgreSQL و Redis را با متغیرهای محیطی فعال کنید؛ `.env.example` نمونهٔ مقادیر است.

## ساختار پروژه

```text
ExamGuard/
├── config/                 # تنظیمات، URL، ASGI و Celery
│   ├── settings.py         # تنظیمات پیش‌فرض Zero-Config
│   ├── dev_settings.py     # تنظیمات صریح Development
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

### اجرای بدون Environment

از این پس همهٔ دستورها بدون متغیر محیطی کار می‌کنند:

```bash
python manage.py migrate
python manage.py runserver
```

### خطای Static Manifest

در حالت پیش‌فرض `DEBUG=1` است و Static Files مستقیماً سرو می‌شوند. در Production باید Static Files جمع‌آوری شوند؛ Dockerfile این کار را خودکار انجام می‌دهد.

### پورت `8000` اشغال است

پورت دیگری انتخاب کنید:

```bash
python manage.py runserver 8001
```

### WebSocket در Production کار نمی‌کند

مطمئن شوید:

- Daphne اجرا می‌شود، نه Gunicorn/Werkzeug
- `CHANNEL_LAYER=redis` است
- سرویس Redis در دسترس است
- دامنه در `DJANGO_ALLOWED_HOSTS` قرار دارد
