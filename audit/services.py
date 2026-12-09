from .models import AuditLog


def record(actor, action, request=None, target=None, **metadata):
    """Append an audit entry. IP comes from REMOTE_ADDR (proxy trust is configured at the proxy layer)."""
    ip = request.META.get("REMOTE_ADDR") if request is not None else None
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        actor_email=getattr(actor, "email", "") or "",
        action=action,
        target_type=target.__class__.__name__ if target is not None else "",
        target_id=str(getattr(target, "pk", "")) if target is not None else "",
        metadata=metadata,
        ip_address=ip,
    )
