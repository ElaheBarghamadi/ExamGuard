PYTHON ?= python

.PHONY: install run dev dev-server migrate superuser seed setup-host prod test check collectstatic docker-up docker-down docker-logs

install:
	$(PYTHON) -m pip install -r requirements.txt

# Zero-setup local run: creates .venv, installs, migrates, seeds, serves.
run:
	$(PYTHON) tools/dev.py

dev: run

# Django dev server only (assumes the environment is already prepared).
dev-server:
	$(PYTHON) manage.py runserver 0.0.0.0:8000

migrate:
	$(PYTHON) manage.py migrate

superuser:
	$(PYTHON) manage.py createsuperuser

seed:
	$(PYTHON) tools/seed_demo.py

setup-host:
	$(PYTHON) tools/setup_host.py

prod:
	$(PYTHON) manage.py migrate --noinput
	$(PYTHON) manage.py collectstatic --noinput
	gunicorn config.wsgi:application --bind 0.0.0.0:$${PORT:-8000} --workers 2 --threads 4 --timeout 120

test:
	$(PYTHON) -m pytest -q

check:
	$(PYTHON) manage.py check
	$(PYTHON) manage.py makemigrations --check --dry-run

collectstatic:
	$(PYTHON) manage.py collectstatic --noinput

docker-up:
	docker compose up --build

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f
