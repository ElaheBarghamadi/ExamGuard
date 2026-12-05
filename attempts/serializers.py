from rest_framework import serializers


class AnswerInputSerializer(serializers.Serializer):
    question = serializers.UUIDField()
    selected_choice = serializers.UUIDField(required=False, allow_null=True)
    text_value = serializers.CharField(required=False, allow_blank=True)
    bool_value = serializers.BooleanField(required=False, allow_null=True)


class StartInputSerializer(serializers.Serializer):
    access_code = serializers.CharField(required=False, allow_blank=True, default="")
    consent_version = serializers.CharField(required=False, allow_blank=True, default="")


class GradeItemSerializer(serializers.Serializer):
    question = serializers.UUIDField()
    points = serializers.DecimalField(max_digits=6, decimal_places=2)
    feedback = serializers.CharField(required=False, allow_blank=True, default="")


class GradeInputSerializer(serializers.Serializer):
    grades = GradeItemSerializer(many=True, allow_empty=False)
