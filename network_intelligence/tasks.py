from celery import shared_task

from . import services
from risk_engine.services import schedule_recalc
from attempts.models import Attempt


@shared_task
def correlate_exam(exam_id):
    services.correlate_exam(exam_id)
    for a in Attempt.objects.filter(exam_id=exam_id, events__event_type="SHARED_IP_SESSIONS").distinct():
        schedule_recalc(a.id)
