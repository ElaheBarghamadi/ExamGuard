import asyncio
import uuid
from datetime import timedelta

import pytest
from asgiref.sync import sync_to_async
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.utils import timezone

from accounts.models import Role
from attempts.models import Attempt
from config.asgi import application
from monitoring.models import MonitoringEvent
from tests.helpers import client_for, make_user
from tests.test_monitoring_rest import make_env, start

ORIGIN = [(b"origin", b"http://localhost:5173")]


def comm(path):
    return WebsocketCommunicator(application, path, headers=ORIGIN)


async def next_of(c, kind, limit=6):
    """Next message of a given type (risk updates may interleave with events)."""
    for _ in range(limit):
        msg = await c.receive_json_from()
        if msg["type"] == kind:
            return msg
    raise AssertionError(f"no {kind} message")


def wire_event(event_type="FULLSCREEN_EXITED", seq=0):
    return {
        "client_event_id": str(uuid.uuid4()), "event_type": event_type, "confidence": 1.0, "sequence": seq,
        "client_timestamp": timezone.now().isoformat(), "metadata": {},
    }


@pytest.fixture
def env(transactional_db):
    instructor, student, eid = make_env()
    aid = start(student, eid).data["id"]
    return {
        "aid": aid, "eid": eid,
        "student_ticket": lambda: student.post(f"/api/v1/attempts/{aid}/ws-ticket/").data["ticket"],
        "monitor_ticket": lambda: instructor.post(f"/api/v1/exams/{eid}/monitor-ticket/").data["ticket"],
        "snapshot": lambda: instructor.get(f"/api/v1/exams/{eid}/monitor/").data,
    }


@pytest.mark.django_db(transaction=True)
async def test_connection_without_valid_ticket_is_rejected(env):
    for q in ("", "?ticket=garbage"):
        c = comm(f"/ws/attempts/{env['aid']}/events/{q}")
        connected, _ = await c.connect()
        assert connected is False


@pytest.mark.django_db(transaction=True)
async def test_ticket_is_single_use_and_bound_to_its_attempt(env):
    t = await sync_to_async(env["student_ticket"])()
    ok = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    assert (await ok.connect())[0] is True
    await ok.disconnect(code=4000)
    reuse = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    assert (await reuse.connect())[0] is False
    t2 = await sync_to_async(env["student_ticket"])()
    wrong = comm(f"/ws/attempts/{uuid.uuid4()}/events/?ticket={t2}")
    assert (await wrong.connect())[0] is False


@pytest.mark.django_db(transaction=True)
async def test_preissued_ticket_cannot_connect_after_attempt_expires(env):
    t = await sync_to_async(env["student_ticket"])()
    await database_sync_to_async(Attempt.objects.filter(pk=env["aid"]).update)(
        expires_at=timezone.now() - timedelta(minutes=1)
    )
    c = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    assert (await c.connect())[0] is False


@pytest.mark.django_db(transaction=True)
async def test_events_are_acked_deduplicated_and_persisted(env):
    t = await sync_to_async(env["student_ticket"])()
    c = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    assert (await c.connect())[0]
    e = wire_event()
    await c.send_json_to({"type": "events", "events": [e]})
    ack = await c.receive_json_from()
    assert ack["type"] == "ack" and ack["accepted"] == [e["client_event_id"]]
    await c.send_json_to({"type": "events", "events": [e]})  # replay, e.g. after reconnect
    ack2 = await c.receive_json_from()
    assert ack2["accepted"] == [] and ack2["duplicates"] == [e["client_event_id"]]
    assert await database_sync_to_async(MonitoringEvent.objects.filter(attempt_id=env["aid"], event_type="FULLSCREEN_EXITED").count)() == 1
    await c.disconnect(code=4000)


@pytest.mark.django_db(transaction=True)
async def test_instructor_monitor_receives_events_and_status(env):
    mt = await sync_to_async(env["monitor_ticket"])()
    monitor = comm(f"/ws/exams/{env['eid']}/monitor/?ticket={mt}")
    assert (await monitor.connect())[0]
    st = await sync_to_async(env["student_ticket"])()
    student = comm(f"/ws/attempts/{env['aid']}/events/?ticket={st}")
    assert (await student.connect())[0]
    first = await monitor.receive_json_from()
    assert first["type"] == "status" and first["status"]["connection"] == "online"
    await student.send_json_to({"type": "heartbeat", "camera": "ok", "microphone": "off"})
    hb = await next_of(monitor, "status")
    assert hb["status"]["camera"] == "ok"
    await student.send_json_to({"type": "events", "events": [wire_event("MULTIPLE_FACES_DETECTED")]})
    await student.receive_json_from()
    msg = await next_of(monitor, "event")
    assert msg["type"] == "event" and msg["event"]["event_type"] == "MULTIPLE_FACES_DETECTED" and msg["event"]["severity"] == "high"
    await student.disconnect(code=4000)
    await monitor.disconnect()


@pytest.mark.django_db(transaction=True)
async def test_unexpected_disconnect_creates_server_event_but_clean_stop_does_not(env):
    t = await sync_to_async(env["student_ticket"])()
    c = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    await c.connect()
    await c.disconnect(code=1006)
    count = lambda: MonitoringEvent.objects.filter(attempt_id=env["aid"], event_type="CONNECTION_INTERRUPTED", source_module="server").count()
    assert await database_sync_to_async(count)() == 1
    t2 = await sync_to_async(env["student_ticket"])()
    c2 = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t2}")
    await c2.connect()
    await c2.disconnect(code=4000)
    assert await database_sync_to_async(count)() == 1


@pytest.mark.django_db(transaction=True)
async def test_garbage_messages_do_not_crash_the_consumer(env):
    t = await sync_to_async(env["student_ticket"])()
    c = comm(f"/ws/attempts/{env['aid']}/events/?ticket={t}")
    await c.connect()
    await c.send_to(text_data="not json")
    out = await c.receive_output(timeout=2)
    assert out["type"] == "websocket.close" and out["code"] == 4400
