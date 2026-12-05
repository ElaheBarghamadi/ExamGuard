from rest_framework import serializers

from risk_engine.scoring import merge_config

from .models import Category, Exam


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ("id", "name")

    def validate_name(self, value):
        user = self.context["request"].user
        qs = Category.objects.filter(owner=user, name=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("این دسته‌بندی قبلاً ثبت شده است.")
        return value


class ExamSerializer(serializers.ModelSerializer):
    question_count = serializers.SerializerMethodField()
    total_points = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = (
            "id", "title", "description", "category", "duration_minutes", "starts_at", "ends_at",
            "max_attempts", "shuffle_questions", "shuffle_options", "passing_score", "access_code",
            "status", "results_published", "monitoring_mode", "audio_monitoring", "risk_config", "created_at", "question_count", "total_points",
        )
        read_only_fields = ("id", "status", "results_published", "created_at")
        extra_kwargs = {
            "duration_minutes": {"min_value": 1, "max_value": 1440},
            "max_attempts": {"min_value": 1, "max_value": 20},
            "passing_score": {"min_value": 0, "max_value": 100},
        }

    def get_question_count(self, obj):
        return obj.questions.count()

    def get_total_points(self, obj):
        return str(sum((q.points for q in obj.questions.all()), 0))

    def validate_category(self, value):
        user = self.context["request"].user
        if value is not None and value.owner_id != user.id and user.role != "admin":
            raise serializers.ValidationError("دسته‌بندی نامعتبر است.")
        return value

    def validate_risk_config(self, value):
        try:
            merge_config(value)
        except ValueError as e:
            raise serializers.ValidationError(str(e))
        return value

    def validate(self, attrs):
        mode = attrs.get("monitoring_mode", getattr(self.instance, "monitoring_mode", "off"))
        if attrs.get("audio_monitoring", getattr(self.instance, "audio_monitoring", False)) and mode == "off":
            raise serializers.ValidationError({"audio_monitoring": "پایش صوتی نیازمند فعال بودن پایش است."})
        starts = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        ends = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if starts and ends and ends <= starts:
            raise serializers.ValidationError({"ends_at": "پایان باید بعد از شروع باشد."})
        return attrs
