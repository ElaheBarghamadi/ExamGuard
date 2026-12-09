import json
import time
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from network_intelligence import services as net
from network_intelligence.ip import client_ip

from . import services

MAX_MESSAGES_PER_MINUTE = 240
CLIENT_CLOSE = 4000  # intentional close by our client: no "interrupted" event


def attempt_group(attempt_id) -> str:
    """Per-attempt group used to push on-demand instructions (e.g. "take a photo now")."""
    return f"attempt_{attempt_id}"


class _TicketedConsumer(AsyncJsonWebsocketConsumer):
    kind = ""

    async def _authenticate(self, key, expected):
        token = parse_qs(self.scope["query_string"].decode()).get("ticket", [""])[0]
        ctx = await database_sync_to_async(services.consume_ticket)(token)
        if ctx and ctx.get("kind") == self.kind and str(ctx.get(key)) == str(expected):
            return ctx
        return None

    async def receive(self, text_data=None, bytes_data=None, **kwargs):
        try:
            content = json.loads(text_data or "")
        except ValueError:
            return await self.close(code=4400)
        if not isinstance(content, dict):
            return await self.close(code=4400)
        await self.receive_json(content)


class AttemptEventsConsumer(_TicketedConsumer):
    kind = "attempt"

    async def connect(self):
        self.attempt_id = self.scope["url_route"]["kwargs"]["attempt_id"]
        self.accepted = False
        self.stamps = []
        if not await self._authenticate("attempt_id", self.attempt_id):
            return await self.close(code=4401)
        info = await database_sync_to_async(services.attempt_info)(self.attempt_id)
        if info is None or info["status"] != "in_progress" or not info["open"]:
            return await self.close(code=4404)
        self.exam_id = info["exam_id"]
        await self.accept()
        self.accepted = True
        await self.channel_layer.group_add(attempt_group(self.attempt_id), self.channel_name)
        status = await database_sync_to_async(services.set_ws)(self.attempt_id, True)
        await self._to_monitors("monitor.status", {"status": status})
        await self._observe_ip()

    async def _observe_ip(self):
        from django.conf import settings

        headers = dict(self.scope.get("headers", []))
        ip = client_ip((self.scope.get("client") or [""])[0], headers.get(b"x-forwarded-for", b"").decode(), settings.TRUSTED_PROXY_COUNT)
        ev = await database_sync_to_async(net.observe_ip)(self.attempt_id, ip, "websocket")
        if ev:
            await self._to_monitors("monitor.event", {"event": ev})
            from risk_engine.services import schedule_recalc

            await database_sync_to_async(schedule_recalc)(self.attempt_id)

    async def _to_monitors(self, kind, payload):
        await self.channel_layer.group_send(services.exam_group(self.exam_id), {"type": kind, **payload})

    async def receive_json(self, content, **kwargs):
        now = time.monotonic()
        self.stamps = [t for t in self.stamps if now - t < 60] + [now]
        if len(self.stamps) > MAX_MESSAGES_PER_MINUTE:
            return await self.close(code=4429)
        kind = content.get("type")
        if kind == "events":
            try:
                result = await database_sync_to_async(services.ingest_events)(self.attempt_id, content.get("events"))
            except services.ClosedError:
                await self.send_json({"type": "closed"})
                return await self.close(code=4410)
            new = result.pop("new_events")
            await self.send_json({"type": "ack", **result})
            for e in new:
                await self._to_monitors("monitor.event", {"event": e})
        elif kind == "heartbeat":
            status = await database_sync_to_async(services.record_heartbeat)(
                self.attempt_id, content.get("camera"), content.get("microphone")
            )
            await self._to_monitors("monitor.status", {"status": status})

    async def attempt_snapshot_request(self, message):
        """An instructor asked for a fresh frame from this device."""
        await self.send_json({"type": "snapshot_request", "reason": message.get("reason", "instructor_request")})

    async def disconnect(self, code):
        if not getattr(self, "accepted", False):
            return
        await self.channel_layer.group_discard(attempt_group(self.attempt_id), self.channel_name)
        status = await database_sync_to_async(services.set_ws)(self.attempt_id, False)
        await self._to_monitors("monitor.status", {"status": status})
        if code != CLIENT_CLOSE:
            ev = await database_sync_to_async(services.record_server_event)(
                self.attempt_id, "CONNECTION_INTERRUPTED", {"reason": "websocket_closed", "code": code}
            )
            if ev:
                await self._to_monitors("monitor.event", {"event": ev})


class MonitorConsumer(_TicketedConsumer):
    """Instructor live feed for one exam. Read-only: inbound messages are ignored."""

    kind = "monitor"

    async def connect(self):
        self.exam_id = self.scope["url_route"]["kwargs"]["exam_id"]
        self.joined = False
        if not await self._authenticate("exam_id", self.exam_id):
            return await self.close(code=4401)
        await self.channel_layer.group_add(services.exam_group(self.exam_id), self.channel_name)
        self.joined = True
        await self.accept()

    async def receive_json(self, content, **kwargs):
        """The only thing an instructor may send: "take a photo from this participant"."""
        if content.get("type") != "snapshot_request":
            return None
        attempt_id = str(content.get("attempt_id") or "")
        if not attempt_id or not await self._owns(attempt_id):
            return await self.send_json({"type": "error", "detail": "attempt_not_in_exam"})
        await self.channel_layer.group_send(
            attempt_group(attempt_id),
            {"type": "attempt.snapshot_request", "reason": "instructor_request"},
        )
        return await self.send_json({"type": "snapshot_requested", "attempt_id": attempt_id})

    async def _owns(self, attempt_id) -> bool:
        from attempts.models import Attempt

        def check():
            return Attempt.objects.filter(pk=attempt_id, exam_id=self.exam_id).exists()

        return await database_sync_to_async(check)()

    async def monitor_snapshot(self, message):
        await self.send_json({"type": "snapshot", "snapshot": message["snapshot"]})

    async def disconnect(self, code):
        if getattr(self, "joined", False):
            await self.channel_layer.group_discard(services.exam_group(self.exam_id), self.channel_name)

    async def monitor_event(self, message):
        await self.send_json({"type": "event", "event": message["event"]})

    async def monitor_status(self, message):
        await self.send_json({"type": "status", "status": message["status"]})

    async def monitor_risk(self, message):
        await self.send_json({"type": "risk", "risk": message["risk"]})
