from django.urls import re_path

from .consumers import AttemptEventsConsumer, MonitorConsumer

UUID = r"[0-9a-fA-F-]{36}"
websocket_urlpatterns = [
    re_path(rf"^ws/attempts/(?P<attempt_id>{UUID})/events/$", AttemptEventsConsumer.as_asgi()),
    re_path(rf"^ws/exams/(?P<exam_id>{UUID})/monitor/$", MonitorConsumer.as_asgi()),
]
