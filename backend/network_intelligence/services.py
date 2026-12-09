from django.conf import settings
from django.utils import timezone

from attempts.models import Attempt, AttemptStatus
from monitoring import services as mon
from monitoring.models import MonitoringEvent

from .analysis import NOTES, find_shared_ip_groups
from .ip import client_ip, ip_key, is_public, mask_ip
from .models import NetworkObservation


def request_ip(request):
    return client_ip(request.META.get("REMOTE_ADDR", ""), request.META.get("HTTP_X_FORWARDED_FOR", ""), settings.TRUSTED_PROXY_COUNT)


def observe_ip(attempt_id, ip, source):
    """Record an address; returns a server event payload when the address changed mid-attempt (else None)."""
    if not ip:
        return None
    attempt = Attempt.objects.get(pk=attempt_id)
    key = ip_key(ip)
    had_other = NetworkObservation.objects.filter(attempt=attempt).exclude(ip_key=key).exists()
    obs, created = NetworkObservation.objects.get_or_create(attempt=attempt, ip_key=key, defaults={"ip": ip, "source": source})
    Attempt.objects.filter(pk=attempt.pk).update(last_ip=ip, **({} if attempt.start_ip else {"start_ip": ip}))
    if created and had_other and attempt.status == AttemptStatus.IN_PROGRESS:
        prev = NetworkObservation.objects.filter(attempt=attempt).exclude(pk=obs.pk).order_by("-observed_at").first()
        return mon.record_server_event(
            attempt.id, "IP_ADDRESS_CHANGED",
            {"from": mask_ip(prev.ip) if prev else None, "to": mask_ip(ip), "note": "Network changes are common (mobile data, Wi-Fi roaming, VPN)."},
            confidence=0.6, source="network",
        )
    return None


def _sessions(exam_id):
    now = timezone.now()
    out = []
    for o in NetworkObservation.objects.filter(attempt__exam_id=exam_id).select_related("attempt__student"):
        if not is_public(o.ip):
            continue
        a = o.attempt
        out.append({"attempt_id": str(a.id), "student_id": str(a.student_id), "name": a.student.full_name, "ip_key": o.ip_key,
                    "ip": o.ip, "start": a.started_at, "end": a.expires_at if a.status == AttemptStatus.IN_PROGRESS else (a.submitted_at or min(a.expires_at, now))})
    return out


def shared_ip_groups(exam_id):
    return find_shared_ip_groups(_sessions(exam_id))


def correlate_exam(exam_id):
    """Create one low-confidence SHARED_IP_SESSIONS event per member attempt per group (idempotent)."""
    for g in shared_ip_groups(exam_id):
        for m in g["members"]:
            if MonitoringEvent.objects.filter(attempt_id=m["attempt_id"], event_type="SHARED_IP_SESSIONS", metadata__group_key=g["ip_key"]).exists():
                continue
            payload = mon.record_server_event(
                m["attempt_id"], "SHARED_IP_SESSIONS",
                {"group_key": g["ip_key"], "group_size": len(g["members"]), "uncertainty": g["uncertainty"], "note": NOTES[0]},
                confidence=0.2, source="network",
            )
            if payload:
                mon.broadcast(exam_id, "monitor.event", {"event": payload})
