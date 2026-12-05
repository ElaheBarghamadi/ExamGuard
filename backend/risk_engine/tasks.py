from celery import shared_task

from . import analysis, services


@shared_task
def recalculate_risk(attempt_id):
    services.recalculate(attempt_id)


@shared_task
def analyze_attempt(attempt_id):
    analysis.analyze_attempt(attempt_id)
