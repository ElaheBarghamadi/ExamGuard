from django.db import models


class NetworkObservation(models.Model):
    """Distinct public addresses seen for an attempt (full address; access restricted to the exam's instructors)."""

    attempt = models.ForeignKey("attempts.Attempt", on_delete=models.CASCADE, related_name="ip_observations")
    ip = models.GenericIPAddressField()
    ip_key = models.CharField(max_length=64)
    source = models.CharField(max_length=20)  # start | websocket | rest
    observed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["attempt", "ip_key"], name="uniq_ip_per_attempt")]
