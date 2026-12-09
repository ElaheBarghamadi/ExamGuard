# آزمون‌گارد (ExamGuard)

پلتفرم برگزاری آزمون آنلاین با **نظارت کامل**: پایش زنده دوربین، رویدادهای مرورگر، تحلیل شبکه، امتیاز ریسک قابل‌توضیح و تصمیم نهایی انسانی — همراه با رابط فارسی مدرن در پوسته تاریک.

پروژه یک **Django Monolith** است؛ یعنی Backend و Frontend در همین Repository قرار دارند. رابط کاربری یک SPA سبک است که توسط Django از مسیر `ui/` سرو می‌شود و به React/Next.js نیاز ندارد.

## پیش‌نیازها

- Python 3.11 یا جدیدتر
- برای اجرای کامل Production: Docker و Docker Compose
- برای اجرای سریع Development: هیچ سرویس خارجی لازم نیست

## اجرا روی سیستم خودتان (یک دستور)

نیازی به Docker، PostgreSQL، Redis یا فایل `.env` نیست. فقط **Python 3.11+** لازم است.

### Linux / macOS

```bash
./run.sh
```

### Windows

روی فایل `run.bat` دوبار کلیک کنید (یا در PowerShell: `.\run.bat`).

### هر سیستم، با پایتون مستقیم

```bash
python tools/dev.py
```

این اسکریپت (`tools/dev.py`) خودش به‌ترتیب:

1. نسخهٔ پایتون را چک می‌کند (۳٫۱۱+)
2. یک محیط مجازی در `.venv` می‌سازد (اگر نبود)
3. `requirements.txt` را نصب می‌کند (فقط اگر چیزی کم باشد — نصب بار دوم چند ثانیه است)
4. فایل `.env` محلی با `SECRET_KEY` تصادفی می‌نویسد (SQLite + Channel Layer حافظه‌ای + Celery Eager)
5. `migrate` و `collectstatic` را اجرا می‌کند
6. کاربران دمو و یک آزمون نمونه با پایش دوربین می‌سازد
7. سرور را روی `http://127.0.0.1:8000` بالا می‌آورد

پس از بالا آمدن:

| آدرس | چه چیزی |
|---|---|
| `http://127.0.0.1:8000/` | خود برنامه |
| `http://127.0.0.1:8000/health/` | سلامت سرویس → `{"status":"ok"}` |
| `http://127.0.0.1:8000/api/docs/` | مستندات API |
| `http://127.0.0.1:8000/admin/` | پنل مدیریت جنگو |

| کاربر | ایمیل | رمز |
|---|---|---|
| مدرس | `teacher@examguard.ir` | `ExamGuard-2026!` |
| دانشجو | `student@examguard.ir` | `ExamGuard-2026!` |
| مدیر | `admin@examguard.ir` | `ExamGuard-2026!` |

### گزینه‌های اسکریپت

```bash
python tools/dev.py --port 9000        # پورت دیگر
python tools/dev.py --host 127.0.0.1   # فقط روی همین دستگاه
python tools/dev.py --fresh            # دیتابیس محلی را پاک و از نو بساز
python tools/dev.py --no-seed          # بدون داده دمو
python tools/dev.py --no-serve         # فقط آماده‌سازی، بدون اجرای سرور
python tools/dev.py --help
```

با `make` هم می‌شود: `make run`.

### روش دستی (همان کارها، بدون اسکریپت)

```bash
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

### اگر سایت بالا نیامد

| نشانه | علت و راه‌حل |
|---|---|
| `ModuleNotFoundError: No module named 'django'` | محیط مجازی فعال نیست: `source .venv/bin/activate` یا `.venv\Scripts\Activate.ps1` |
| `Error: That port is already in use.` | پورت ۸۰۰۰ اشغال است: `python tools/dev.py --port 8001` |
| `no such table: ...` | دیتابیس مهاجرت نشده: `python manage.py migrate` یا `python tools/dev.py --fresh` |
| صفحه بالا می‌آید ولی استایل ندارد | `python manage.py collectstatic` و بعد ری‌استارت؛ در حالت `DEBUG=0` لازم است |
| خطای `Performing system checks…` و بعد توقف | خودِ پیام خطا دقیقاً می‌گوید چه ماژول یا چه متغیری کم است؛ پیام را بفرستید |
| دوربین باز نمی‌شود | مرورگر فقط روی `https://` یا `localhost` اجازهٔ دوربین می‌دهد؛ با `http://127.0.0.1:8000` کار می‌کند، با `http://192.168.x.x` نه |
| روی ویندوز `python` پیدا نیست | پایتون را با گزینهٔ «Add python.exe to PATH» نصب کنید، یا از `py -3 tools\dev.py` استفاده کنید |

برای گزارش کامل: `python tools/dev.py --no-serve` را اجرا کنید و خروجی را بفرستید؛ هر مرحله با `ok` یا `x` علامت خورده است.

## پایش زنده دوربین (Proctoring)

آزمون‌هایی که نوع پایش آن‌ها `camera` باشد، علاوه بر رویدادهای مرورگر، تصویر دوربین را هم ثبت می‌کنند:

- **سمت دانشجو:** فایل `ui/static/ui/js/proctor.js` دوربین را با `getUserMedia` روشن می‌کند، هر ۹۰ ثانیه یک فریم JPEG (۴۸۰×۳۶۰) می‌فرستد، حضور و تعداد چهره را «روی دستگاه» با Shape Detection API می‌سنجد و رویدادها را روی WebSocket (با fallback به REST) ارسال می‌کند.
- **سمت مدرس:** در «پایش زنده» نوار «آخرین تصاویر دوربین»، دکمهٔ «درخواست تصویر» (ارسال فرمان به دستگاه دانشجو از طریق کانال WebSocket) و گالری شواهد در گزارش شرکت‌کننده وجود دارد.
- **سمت سرور:** `CameraSnapshot` فریم را در Storage ذخیره می‌کند؛ تصویر فقط از مسیر احراز‌شدهٔ `/api/v1/snapshots/<id>/image/` و برای مدرس همان آزمون در دسترس است. هیچ تحلیل هویتی روی سرور انجام نمی‌شود.

### قفل آزمون وقتی چهره دیده نمی‌شود (Presence Gate)

برای آزمون‌های `camera`، اگر دوربین چند ثانیه چهره‌ای نبیند، آزمون **از سمت سرور** متوقف می‌شود:

1. دستگاه دانشجو هر ۱٫۲ ثانیه چهره را **روی همان دستگاه** می‌سنجد (Shape Detection API؛ اگر مرورگر نداشته باشد،
   یک تشخیص‌گر سبک حرکت/روشنایی/پوشیدگی لنز) و نتیجهٔ خام را هر ۴ ثانیه به سرور می‌فرستد.
2. **سرور** تصمیم می‌گیرد. بعد از `PRESENCE_HOLD_OFF_SECONDS` بدون چهره، تلاش `paused` می‌شود.
3. در حالت paused، صفحه دانشجو **کم‌رنگ و بلور** می‌شود، یک کارت «آزمون موقتاً متوقف شده است» روی همه‌چیز می‌آید و
   **هر ذخیرهٔ پاسخ با خطای ۴۲۳ `presence_required` رد می‌شود** — نه فقط در رابط، بلکه در API.
4. با بازگشت چهره (یا دکمهٔ «من در کادر هستم») تلاش ادامه می‌یابد. قفل با رفرش صفحه یا دستگاه جدید باز نمی‌شود،
   چون وضعیت روی خود Attempt ذخیره شده است.
5. هر بار خروج از کادر یک `strike` می‌گیرد و به‌عنوان رویداد (`FACE_NOT_DETECTED` / `FACE_PRESENCE_RESTORED`) در
   گزارش مدرس ثبت می‌شود.

> زمان آزمون در حالت paused **متوقف نمی‌شود** — ساعت همچنان کار می‌کند تا مکث هرگز به نفع دانشجو نباشد.

| متغیر | پیش‌فرض | معنا |
|---|---|---|
| `REQUIRE_FACE_PRESENCE` | `1` | `0` = این قفل کاملاً خاموش می‌شود |
| `PRESENCE_HOLD_OFF_SECONDS` | `5` | چند ثانیه بی‌چهره بودن، پیش از قفل (برای گرم‌شدن دوربین و یک نگاه کوتاه) |
| `PRESENCE_GRACE_SECONDS` | `4` | مهلت یک هارت‌بیت بدون چهره پیش از شمارش |
| `PRESENCE_MAX_SECONDS` | `0` | `0` = بدون محدودیت؛ عدد = ارسال خودکار آزمون پس از این مدت پنهان بودن |
| `PRESENCE_STRIKE_LIMIT` | `10` | آستانهٔ هشدار (فقط نمایش/گزارش) |

### نمای زندهٔ مدرس (دیوار زندهٔ کلاس)

در «پایش زنده» هر آزمون، یک **دیوار زنده** هست: آخرین تصویر هر شرکت‌کننده، هر ۵ ثانیه تازه می‌شود
(یک درخواست برای کل آزمون: `GET /api/v1/exams/<id>/live-snapshots/`). روی هر تصویر یا ردیف که بزنید،
نمای بزرگ همان دانشجو باز می‌شود و تا وقتی باز است هر ۵ ثانیه عکس تازه می‌گیرد. کنار هر شرکت‌کننده:

- **در کادر / خارج از کادر** (با تعداد دفعات خروج)
- تعداد تصاویر ثبت‌شده و زمان آخرین تصویر
- وضعیت اتصال، دوربین و ریسک
- دکمهٔ «درخواست تصویر تازه» (روی WebSocket یا از طریق polling روی WSGI)

### تنظیمات مرتبط

| متغیر محیطی | پیش‌فرض | توضیح |
|---|---|---|
| `SNAPSHOT_STORAGE` | `local` | `local` (پوشهٔ `media/`) یا `s3` |
| `SNAPSHOT_S3_BUCKET` | – | نام Bucket در حالت `s3` |
| `SNAPSHOT_S3_ENDPOINT` | – | برای S3-compatible مثل MinIO/R2 |
| `SNAPSHOT_INTERVAL_SECONDS` | `90` | فاصلهٔ عکس‌برداری خودکار |
| `MONITORING_RETENTION_DAYS` | `180` | پس از این مدت تصاویر و رویدادها حذف می‌شوند |

تصاویر هرگز از مسیر عمومی `MEDIA_URL` سرو نمی‌شوند و هدر `Cache-Control: private, no-store` دارند.

### نکات مرورگر

- دوربین فقط روی `https://` یا `http://localhost` در دسترس است. برای تست روی شبکهٔ محلی، از HTTPS یا یک تونل استفاده کنید.
- اگر دستگاه دانشجو متصل نباشد، دکمهٔ «درخواست تصویر» صادقانه پیام «دستگاه متصل نیست» می‌دهد و تصویر بعدی طبق زمان‌بندی می‌رسد.

### داده نمونه برای دیدن سریع پنل

```bash
python tools/seed_demo.py
```

سپس با `teacher@examguard.ir` / `ExamGuard-2026!` (مدرس) و `student@examguard.ir` / `ExamGuard-2026!` (دانشجو) وارد شوید.

## تقویم شمسی و آمار

### تقویم

- مسیر `#/calendar` (و کارت تقویم در داشبورد مدرس): نمای ماهانهٔ **شمسی** با هفتهٔ شنبه‌محور،
  برجسته‌سازی امروز/روز انتخابی، جمعه به‌عنوان ستون تعطیل، نقطه‌های رخداد روی هر روز و
  **برنامهٔ همان روز** (شروع/پایان هر آزمون + تعداد آزمون‌های شروع‌شده).
- همهٔ تاریخ‌ها در کل برنامه (گزارش‌ها، پایش، آزمون‌ها) با تقویم شمسی نمایش داده می‌شوند.
- پیاده‌سازی: `ui/static/ui/js/jalali.js` — بدون کتابخانه. اگر مرورگر تقویم رسمی
  (ICU/`Intl`) را داشته باشد از آن استفاده می‌کند و در غیر آن صورت یک الگوریتم محاسباتی
  ۳۳ساله؛ هر دو در `tests/test_jalali.py` با تاریخ‌های مرجع (نوروز ۱۳۹۵ تا ۱۴۰۴،
  ۲۰۰۰-۰۱-۰۱، ۱۹۷۹-۰۲-۱۱) و با رفت‌وبرگشت کل سه سال کامل تست می‌شوند.
- API: `GET /api/v1/instructor/calendar/?start=YYYY-MM-DD&end=YYYY-MM-DD&day=YYYY-MM-DD`
  (بازهٔ میلادی معادل ماه شمسی؛ خروجی شامل `state` هر آزمون: `live` / `scheduled` / `finished` / `open`).

### آمار

مسیر `#/stats` با انتخاب بازهٔ ۷/۳۰/۹۰ روزه:

| بخش | چه می‌گوید |
|---|---|
| چهار کارت اصلی | کل آزمون‌ها (و تعداد پیش‌رو)، شرکت‌کنندگان یکتا (و تازه‌واردها)، تلاش‌های ثبت‌شده، میانگین درصد نمره |
| روند شروع آزمون‌ها | نمودار خطی ۳۰ روزهٔ تعداد شروع‌ها |
| نتیجه و کیفیت | نرخ قبولی، میانگین نمره، سهم نیازمند تصحیح |
| پایش و سلامت | کل رویدادها، رویدادهای مهم، تصاویر دوربین، تعداد خروج از کادر |
| شش ماه گذشته | تعداد تلاش و میانگین نمره در هر ماه (برچسب شمسی) |

API: `GET /api/v1/instructor/statistics/?days=30` — همهٔ اعداد به همان آزمون‌هایی محدودند
که کاربر مجاز به دیدنشان است.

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

### پلن کوچک / هاست مدیریت‌شده (~۵۱۲ مگ رم)

فایل پنج‌کانتینری بالا روی ۵۱۲ مگ رم به‌احتمال زیاد با خطای
`container db-... is unhealthy` متوقف می‌شود. برای این حالت از فایل سبک تک‌کانتینری
استفاده کنید (SQLite + حافظهٔ داخلی + gunicorn، حدود ۲۵۰ مگ رم):

```bash
docker compose -f docker-compose.host.yml up -d --build
```

جزئیات در `DEPLOY_WEBLINES.md`.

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
| `config/test_settings.py` | pytest و تست‌های خودکار | SQLite (`:memory:`) | Memory + Eager |

`config/settings.py` اگر فایل `.env` کنار `manage.py` باشد آن را می‌خواند (`config/env.py`)،
ولی متغیرهای واقعی محیط همیشه اولویت دارند. `tools/dev.py` همین فایل را می‌سازد.

برای Production باید Secret و Password امن قرار دهید و دیتابیس PostgreSQL و Redis را با متغیرهای محیطی فعال کنید؛ `.env.example` نمونهٔ مقادیر است.

## ساختار پروژه

```text
ExamGuard/
├── config/                 # تنظیمات، URL، ASGI و Celery
│   ├── settings.py         # تنظیمات پیش‌فرض Zero-Config
│   ├── env.py              # خواندن اختیاری فایل .env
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
│       ├── css/tokens.css  # توکن‌های طراحی (رنگ، فاصله، سایه، پوسته تاریک/روشن)
│       ├── css/app.css     # کل استایل رابط
│       └── js/proctor.js   # موتور پایش دستگاه دانشجو (دوربین، رویداد، چهره)
├── tests/                  # تست‌های Backend و UI
├── tools/dev.py            # جیگزار اجرای محلی (venv + install + migrate + seed + serve)
├── tools/seed_demo.py      # ساخت آزمون نمونه با پایش دوربین
├── tools/setup_host.py     # ساخت/بازنشانی کاربر مدیر
├── run.sh / run.bat        # اجرای یک‌کلیکی (Linux/macOS و Windows)
├── docker-compose.yml
├── Dockerfile
├── Makefile
└── requirements.txt
```

## مستندات فنی

طراحی و سیاست‌های سامانه در پوشهٔ `docs/` است (این فایل‌ها از نسخهٔ اولیهٔ پروژه
آمده‌اند و همان معماری فعلی را توضیح می‌دهند):

| فایل | موضوع |
|---|---|
| `docs/ARCHITECTURE.md` | معماری کلی، مدل داده، نقش‌ها، جریان احراز هویت |
| `docs/MONITORING.md` | جریان رویدادهای پایش، WebSocket و fallback به REST |
| `docs/RISK_AND_NETWORK.md` | موتور ریسک، تحلیل رفتاری و هوش شبکه |
| `docs/PRIVACY.md` | چه داده‌ای جمع می‌شود، چه چیزی نه، مدت نگهداری |
| `docs/SECURITY.md` | وضعیت امنیتی و شکاف‌های شناخته‌شده پیش از Production |
| `DEPLOY_WEBLINES.md` | دیپلوی روی Weblines (WSGI و Docker) |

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
