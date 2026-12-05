PYTHON ?= python
DEV_SETTINGS ?= config.dev_settings
TEST_SETTINGS ?= config.test_settings

.PHONY: install dev migrate superuser test check collectstatic docker-up docker-down docker-logs

install:
	$(PYTHON) -m pip install -r requirements.txt

dev:
	DJANGO_SETTINGS_MODULE=$(DEV_SETTINGS) $(PYTHON) manage.py migrate
	DJANGO_SETTINGS_MODULE=$(DEV_SETTINGS) $(PYTHON) manage.py runserver 0.0.0.0:8000

migrate:
	DJANGO_SETTINGS_MODULE=$(DEV_SETTINGS) $(PYTHON) manage.py migrate

superuser:
	DJANGO_SETTINGS_MODULE=$(DEV_SETTINGS) $(PYTHON) manage.py createsuperuser

test:
	$(PYTHON) -m pytest -q

check:
	DJANGO_SETTINGS_MODULE=$(TEST_SETTINGS) $(PYTHON) manage.py check
	DJANGO_SETTINGS_MODULE=$(TEST_SETTINGS) $(PYTHON) manage.py makemigrations --check --dry-run

collectstatic:
	DJANGO_SETTINGS_MODULE=$(DEV_SETTINGS) $(PYTHON) manage.py collectstatic --noinput

docker-up:
	docker compose up --build

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f
