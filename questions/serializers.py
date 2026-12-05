from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from .models import Choice, Question, QuestionType


class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ("id", "text", "is_correct")
        read_only_fields = ("id",)


class QuestionSerializer(serializers.ModelSerializer):
    """Instructor-facing: includes correct answers. Never use for students."""

    choices = ChoiceSerializer(many=True, required=False)

    class Meta:
        model = Question
        fields = ("id", "type", "text", "points", "order", "tf_answer", "accepted_answers", "choices")
        read_only_fields = ("id",)
        extra_kwargs = {"points": {"min_value": Decimal("0.01")}}

    def validate(self, attrs):
        qtype = attrs.get("type", getattr(self.instance, "type", None))
        if self.instance and qtype != self.instance.type:
            raise serializers.ValidationError({"type": "نوع سوال قابل تغییر نیست."})
        if qtype == QuestionType.MCQ:
            choices = attrs.get("choices")
            if choices is None and self.instance:
                return attrs
            choices = choices or []
            if len(choices) < 2:
                raise serializers.ValidationError({"choices": "حداقل دو گزینه لازم است."})
            if sum(1 for c in choices if c.get("is_correct")) != 1:
                raise serializers.ValidationError({"choices": "دقیقاً یک گزینه باید صحیح باشد."})
        elif qtype == QuestionType.TRUE_FALSE:
            if attrs.get("tf_answer", getattr(self.instance, "tf_answer", None)) is None:
                raise serializers.ValidationError({"tf_answer": "پاسخ صحیح الزامی است."})
        elif qtype == QuestionType.SHORT:
            answers = attrs.get("accepted_answers", getattr(self.instance, "accepted_answers", []))
            if not isinstance(answers, list) or not answers or not all(isinstance(a, str) and a.strip() for a in answers):
                raise serializers.ValidationError({"accepted_answers": "حداقل یک پاسخ پذیرفته‌شده لازم است."})
        return attrs

    @staticmethod
    def _clean(attrs, qtype):
        if qtype != QuestionType.TRUE_FALSE:
            attrs.pop("tf_answer", None)
        if qtype != QuestionType.SHORT:
            attrs.pop("accepted_answers", None)
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        choices = validated_data.pop("choices", [])
        validated_data = self._clean(validated_data, validated_data["type"])
        question = Question.objects.create(**validated_data)
        if question.type == QuestionType.MCQ:
            Choice.objects.bulk_create([Choice(question=question, order=i, **c) for i, c in enumerate(choices)])
        return question

    @transaction.atomic
    def update(self, instance, validated_data):
        choices = validated_data.pop("choices", None)
        validated_data = self._clean(validated_data, instance.type)
        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()
        if choices is not None and instance.type == QuestionType.MCQ:
            instance.choices.all().delete()
            Choice.objects.bulk_create([Choice(question=instance, order=i, **c) for i, c in enumerate(choices)])
        return instance
