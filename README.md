# ExamGuard

## Run with Docker
    cp .env.example .env   # edit secrets
    docker compose up --build
    docker compose exec backend python manage.py makemigrations organizations accounts audit exams questions attempts
    docker compose exec backend python manage.py migrate
    docker compose exec backend python manage.py createsuperuser

Frontend: http://localhost:5173 · API docs: http://localhost:8000/api/docs/

## Backend tests (no Postgres/Redis needed)
    cd backend && pip install -r requirements.txt
    python manage.py makemigrations organizations accounts audit exams questions attempts
    pytest

## Frontend
    cd frontend && npm install && npm test && npm run build
