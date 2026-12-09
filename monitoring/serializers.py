import json

from rest_framework import serializers

from .events import CLIENT_EVENT_TYPES

MAX_METADATA_BYTES = 2048


class EventInSerializer(serializers.Serializer):
    """Validates one client-reported event. Unknown fields (e.g. severity, risk) are ignored by design."""

    client_event_id = serializers.UUIDField()
    event_type = serializers.ChoiceField(choices=CLIENT_EVENT_TYPES)
    confidence = serializers.FloatField(min_value=0, max_value=1, required=False, default=1.0)
    client_timestamp = serializers.DateTimeField()
    sequence = serializers.IntegerField(min_value=0, required=False, allow_null=True, default=None)
    metadata = serializers.DictField(required=False, default=dict)

    def validate_metadata(self, value):
        if len(json.dumps(value, ensure_ascii=False).encode()) > MAX_METADATA_BYTES:
            raise serializers.ValidationError("metadata too large")
        return value


class BatchSerializer(serializers.Serializer):
    events = serializers.ListField(child=serializers.DictField(), max_length=50, allow_empty=False)


class SnapshotUploadSerializer(serializers.Serializer):
    """A single frame plus the on-device hints that come with it.

    ``face_count`` and ``brightness`` are computed in the browser (Shape Detection API /
    canvas sampling). They are hints for a human reviewer; the server never trusts them
    as proof and never derives a verdict from them.
    """

    frame = serializers.FileField()
    trigger = serializers.ChoiceField(
        choices=["interval", "event", "request", "consent", "live"], required=False, default="interval"
    )
    captured_at = serializers.DateTimeField(required=False, allow_null=True, default=None)
    face_count = serializers.IntegerField(required=False, allow_null=True, default=None, min_value=0, max_value=20)
    brightness = serializers.FloatField(required=False, allow_null=True, default=None, min_value=0, max_value=1)
