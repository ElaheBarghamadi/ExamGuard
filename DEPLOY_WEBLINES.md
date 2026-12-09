# راهنمای دیپلوی روی Weblines Cloud

این راهنما برای سرویسی نوشته شده که مستقیم از مخزن GitHub ساخته می‌شود و با
**gunicorn / WSGI** اجرا می‌شود (مثل سرویس `examguard` روی دامنه
`https://examguard.weblines.ir`).

---

## ۰) نکتهٔ مهم: WebSocket

Weblines فایل `wsgi.py` را پیدا و با گunicorn اجرا می‌کند و **WebSocket را پشتیبانی نمی‌کند**.
پروژه برای همین حالت آماده شده است:

| قابلیت | با WebSocket (دیفالت پروژه) | روی WSGI-only (حالت Weblines) |
|---|---|---|
| ارسال رویدادهای پایش | فوری روی سوکت | صف + ارسال دوره‌ای به REST (۴ ثانیه) |
| عکس دوره‌ای دوربین | ✅ | ✅ (زمان‌بندی سرور) |
| «درخواست تصویر فوری» مدرس | فوری روی سوکت | تا ۱۲ ثانیه بعد، با polling خودکار |
| پنل پایش زندهٔ مدرس | realtime | به‌روزرسانی هر ۸ ثانیه (از قبل همین بود) |

یعنی هیچ قابلیتی «خراب» نمی‌شود؛ فقط فوریتِ رویدادها از ثبه‌ای به چندثانیه‌ای می‌رسد.
برای همین روی هاست فقط دو متغیر `EG_ASGI=0` و `CHANNEL_LAYER=memory` را ست می‌کنیم و
Redis/Celery لازم نیست (روی پلن کوچک، حافظهٔ رم مهم است).

---

## ۰.۵) خطای `container db-... is unhealthy` در حالت Docker Compose

اگر در لاگ دیپلوی این را دیدید:

```
Container db-... Error
dependency failed to start: container db-... is unhealthy
```

یعنی پلتفرم به‌جای «Django ساده»، `docker-compose.yml` را انتخاب کرده است. آن فایل
**پنج کانتینر** بالا می‌آورد (db, redis, web, worker, beat) و روی پلن ۵۱۲ مگابایتی،
Postgres یا در healthcheck خودش بالا نمی‌آید یا اول از همه OOM می‌شود.

### راه‌حل: فایل سبک را انتخاب کنید

در بخش انتخاب فایل Compose/Dockerfile، **`docker-compose.host.yml`** را انتخاب کنید
(تازه اضافه شده). این فایل یک کانتینر دارد:

| قبلاً | حالا |
|---|---|
| ۵ کانتینر: Postgres + Redis + web + worker + beat | **۱ کانتینر** |
| RAM لازم: ~۱ گیگ | **~۲۵۰ مگ** |
| دیتابیس: Postgres با volume | **SQLite روی volume `/app/data`** |
| WebSocket: Daphne | gunicorn/WSGI + fallback REST (کار می‌کند) |
| تسک‌های زمان‌بندی: Celery worker/beat | eager، هم‌زمان با درخواست |

دستور اجرا (اگر ترمینال دارید):

```bash
docker compose -f docker-compose.host.yml up -d --build
```

با این فایل، متغیرهای زیر به‌صورت پیش‌فرض داخل Compose ست می‌شوند و لازم نیست در پنل
وارد کنید: `DB_ENGINE=sqlite`، `SQLITE_PATH=/app/data/db.sqlite3`، `EG_ASGI=0`،
`CHANNEL_LAYER=memory`، `CELERY_EAGER=1`.

فقط این‌ها را ست کنید:

```dotenv
DJANGO_SECRET_KEY=<مقدار تصادفی>
DJANGO_DEBUG=0
DJANGO_ALLOWED_HOSTS=examguard.weblines.ir
DJANGO_SSL_REDIRECT=0
CORS_ALLOWED_ORIGINS=https://examguard.weblines.ir
CSRF_TRUSTED_ORIGINS=https://examguard.weblines.ir
TRUSTED_PROXY_COUNT=1
SNAPSHOT_STORAGE=local
```

> پوشه‌های دائمی: `examguard_data` (دیتابیس) و `examguard_media` (عکس‌های پایش).
> این‌ها هنگام انتشار دوباره پاک نمی‌شوند، پس داده‌ها می‌مانند. **حواستان باشد اگر
> volume را از پنل حذف کنید، دیتابیس هم می‌رود.**

### اگر لاگ کانتینر `web` خالی است

یعنی کانتینر **قبل از اجرای پایتون** متوقف شده؛ این تقریباً همیشه کمبود حافظه (OOM)
است، نه خطای کد. سه چیز را چک کنید:

1. **`worker` با `concurrency: 24`** — روی هاست مشترک به تعداد هسته‌های هاست، ۲۴ پروسهٔ
   پایتون بالا می‌آورد و پیش از `web` رم را می‌خورد. الان سقف آن `2` است
   (`CELERY_CONCURRENCY`).
2. **Postgres** — با `shared_buffers=128MB` (پیش‌فرض) به‌تنهایی حدود ۲۰۰ مگ می‌گرفت.
   الان `48MB` و `max_connections=40` است.
3. **Redis** — بدون `maxmemory` بی‌حد رشد می‌کرد. الان `64MB` با سیاست `allkeys-lru` و
   بدون ذخیره روی دیسک.

همچنین `web` الان یک `healthcheck` واقعی روی `/health/` دارد و اسکریپت
`docker/entrypoint.sh` هر مرحله را لاگ می‌کند:

```
[web] 13:27:02 booting
[web] uid=1000 python=Python 3.12.x
[web] settings=config.settings debug=0 db=sqlite asgi=0
[web] cgroup memory.max=536870912
[web] running migrations...
[web] starting server on 0.0.0.0:8000
```

اگر باز هم لاگ خالی بود، پلن را یک پله بالا ببرید (۰٫۵ هسته / ۱ گیگ) یا در همان پنل
مقدار `WEB_CONCURRENCY=1` و `WEB_THREADS=2` را ست کنید.

### سازگاری با نسخهٔ اصلی Compose

فایل `docker-compose.yml` هم اصلاح شد و دیگر روی هاست کوچک به‌طور خاموش نمی‌میرد:
`worker` با concurrency محدود، Redis با سقف حافظه، Postgres سبک‌تر، و `web` با
healthcheck روی `/health/`. یعنی هر دو مسیر (پنج‌کانتینری و تک‌کانتینری) از یک
entrypoint لاگ‌دار استفاده می‌کنند.

### اگر بعداً پلن بزرگ‌تر گرفتید

همان `docker-compose.yml` اصلی + `EG_ASGI=1` و `CHANNEL_LAYER=redis` را استفاده کنید
تا WebSocket واقعی و Postgres داشته باشید. داده‌های SQLite را می‌توانید با
`python manage.py dumpdata` منتقل کنید.

### اگر پلتفرم هیچ انتخاب فایلی نداد

ناچاراً همان `docker-compose.yml` اجرا می‌شود. دو کار کمک می‌کند:
- `POSTGRES_PASSWORD` را حتماً ست کنید (خالی نماند).
- سرویس‌های `worker` و `beat` را از فایل حذف کنید و `CELERY_EAGER=1` بگذارید تا
  فقط ۳ کانتینر بالا بیاید.

---

## ۱) پیش از ساخت سرویس: یک فایل روی مخزن

مخزن را با استقرار روی هاست، جنگو برای اولین بار نصب و می‌شود. یک فایل اضافه کنید
(همین حالا در همین برنچ اضافه شده است):

```
runtime.txt        →  python-3.12
```

اگر پلتفرم نسخهٔ پایتون را از `runtime.txt` نمی‌خواند، در تنظیمات سرویس همان
**Python 3.12** را انتخاب کنید.

`Procfile` هم اضافه شده: `web: gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`
(اگر پلتفرم هزینهٔ اجرای دستور را ندارد، نیاز به Procfile نیست؛ خودش `wsgi.py` را
با gunicorn اجرا می‌کند.)

---

## ۲) متغیرهای محیطی — کپی و پیست

جداول زیر دقیقاً همان ۲۰ متغیری هستند که پنل Weblines در کادر «متغیرهای محیطی» نشان می‌دهد.

### الزامی

```dotenv
DJANGO_SECRET_KEY=توسط-دکمهٔ-«ساخت-مقدار-تصادفی»-پنل-ساخته-شود
DJANGO_DEBUG=0
DJANGO_ALLOWED_HOSTS=examguard.weblines.ir,examguard.weblines.com
DJANGO_SSL_REDIRECT=0
DB_ENGINE=sqlite
```

> `DJANGO_SECRET_KEY` را هرگز از نمونه‌های اینترنت کپی نکنید. دکمهٔ «ساخت مقدار تصادفی»
> در همان پنل، دقیقاً برای همین است. اگر در گیک‌مود ترمینال دارید:
> `python -c "import secrets;print(secrets.token_urlsafe(64))"`

> `DJANGO_SSL_REDIRECT` را `0` بگذارید. دامنه را خودِ پلتفرم با TLS سرو می‌کند و
> در غیر این صورت درخواست‌های داخلی در حلقهٔ ریدایرکت می‌افتند. اگر
> `TRUSTED_PROXY_COUNT=1` بگذارید می‌توانید مقدار را `1` کنید (پروژه
> `SECURE_PROXY_SSL_HEADER` را خودکار ست می‌کند).

### حالت اجرا روی WSGI (بدون Redis)

```dotenv
CHANNEL_LAYER=memory
CELERY_EAGER=1
REDIS_URL=redis://localhost:6379/0
EG_ASGI=0
```

- `CHANNEL_LAYER=memory` → برای Redis هزینه/حافظه نمی‌دهیم.
- `CELERY_EAGER=1` → تسک‌ها (تصحیح خودکار زمان انقضا، پاک‌سازی نگهداری) در همان پروسه
  اجرا می‌شوند؛ worker جدا لازم نیست.
- `REDIS_URL` فقط چون جنگو آن را از env می‌خواند؛ با `CHANNEL_LAYER=memory` استفاده
  نمی‌شود و می‌توانید همان مقدار پیش‌فرض را بگذارید یا خالی رها کنید.
- `EG_ASGI=0` → اپ `daphne` غیرفعال می‌شود تا جنگو روی gunicorn بدون خطا بالا بیاید.

### پایگاه داده

پلن پیشنهادی (۰٫۲۵ هسته · ۵۱۲ مگ) **SQLite** را پیشنهاد می‌کند:

```dotenv
DB_ENGINE=sqlite
```

اگر دیتابیس مدیریت‌شدهٔ Postgres گرفتید (توصیه‌شده برای تعداد کاربر بیشتر):

```dotenv
DB_ENGINE=postgres
POSTGRES_DB=examguard
POSTGRES_USER=examguard
POSTGRES_PASSWORD=یک-رمز-قوی
POSTGRES_HOST=آدرس-هاست-دیتابیس
POSTGRES_PORT=5432
```

### امنیت/شبکه

```dotenv
CORS_ALLOWED_ORIGINS=https://examguard.weblines.ir
CSRF_TRUSTED_ORIGINS=https://examguard.weblines.ir
TRUSTED_PROXY_COUNT=1
AUTH_THROTTLE_RATE=20/min
```

### نظارت و نگهداری

```dotenv
MONITORING_RETENTION_DAYS=180
SNAPSHOT_STORAGE=local
SNAPSHOT_INTERVAL_SECONDS=90
```

> **مهم دربارهٔ عکس‌ها:** روی پلن ۱ تا ۵ گیگ، `local` فقط برای تست است. هر آزمون با
> ۳۰ نفر و ۹۰ ثانیه فاصلهٔ عکس، در ۱ ساعت حدود **۷۲۰ عکس × ~۴۰ کیلوبایت ≈ ۳۰ مگابایت**
> تولید می‌کند؛ چند آزمون در ماه دیسک را پر می‌کند. برای استفادهٔ واقعی یکی را انتخاب کنید:
> - پلن با دیسک بیشتر (۵ یا ۱۰ گیگ) و `SNAPSHOT_STORAGE=local`، یا
> - آبجکت‌استوریج S3-compatible و `SNAPSHOT_STORAGE=s3` +
>   `SNAPSHOT_S3_BUCKET` / `SNAPSHOT_S3_ENDPOINT` / `SNAPSHOT_S3_REGION`.
>
> در حالت `local` پوشهٔ `media/` باید بین دیپلوی‌ها پایدار بماند (روی PaaS فایل‌سیستم
> ممکن است با هر دیپلوی بازنشانی شود؛ در آن صورت S3-safe است).

---

## ۳) بعد از اولین ساخت

1. آدرس `https://examguard.weblines.ir/health/` باید `{"status":"ok"}` برگرداند.
2. اگر پنل «ترمینال» در گیک‌مود دارد، یک‌بار ادمین بسازید:

```bash
EG_ADMIN_EMAIL=elahebarghamady@gmail.com \
EG_ADMIN_PASSWORD='یک-رمز-قوی-حداقل-۱۰-کاراکتر' \
python tools/setup_host.py
```

بدون ترمینال: از پنل ادمین جنگو (`/admin/`) نمی‌توانید کاربر بسازید چون هیچ کاربری
وجود ندارد؛ در این حالت موقتاً `EG_ADMIN_EMAIL`/`EG_ADMIN_PASSWORD` را در متغیرهای
محیطی بگذارید و در `Procfile` این خط را بالای اجرای gunicorn اضافه کنید:

```
release: python manage.py collectstatic --noinput && python tools/setup_host.py
```

3. ورود: `https://examguard.weblines.ir/#/login`

---

## ۴) چک‌لیست سریع

- [ ] حالت Docker: `docker-compose.host.yml` انتخاب شده باشد (نه فایل ۵ کانتینری)
- [ ] `runtime.txt` در ریشهٔ مخزن (Python 3.12)
- [ ] `DJANGO_SECRET_KEY` تصادفی
- [ ] `DJANGO_DEBUG=0`
- [ ] `DJANGO_ALLOWED_HOSTS` شامل دامنهٔ دقیق سرویس
- [ ] `EG_ASGI=0` و `CHANNEL_LAYER=memory` (روی WSGI)
- [ ] `CSRF_TRUSTED_ORIGINS` شامل `https://examguard.weblines.ir`
- [ ] `DJANGO_SSL_REDIRECT=0` (یا `1` همراه `TRUSTED_PROXY_COUNT=1`)
- [ ] کاربر ادمین ساخته شد
- [ ] `/health/` جواب ۲۰۰ می‌دهد و `#/login` باز می‌شود

---

## ۵) اگر خواستید WebSocket واقعاً فعال شود

فقط وقتی پلتفرم ASGI/Daphne را پشتیبانی کند:

```dotenv
EG_ASGI=1
CHANNEL_LAYER=redis
REDIS_URL=redis://<host>:6379/0
CELERY_EAGER=0
```

و در دستور اجرا، `daphne -b 0.0.0.0 -p $PORT config.asgi:application` به جای gunicorn.
در غیر این صورت همان مسیر REST/WSGI که بالا توضیح داده شد، کاملاً کار می‌کند.
