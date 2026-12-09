from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import Role, User


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Normalize email before authentication.

    Registration stores lowercase emails, so login must accept the same email
    with uppercase letters or surrounding whitespace.
    """

    def validate(self, attrs):
        username = attrs.get(self.username_field)
        if isinstance(username, str):
            attrs[self.username_field] = username.strip().lower()
        return super().validate(attrs)


class RegisterSerializer(serializers.ModelSerializer):
    """Public self-registration. Always creates a student; any `role` input is ignored."""

    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    class Meta:
        model = User
        fields = ("id", "email", "full_name", "password", "role")
        read_only_fields = ("id", "role")
        extra_kwargs = {"email": {"validators": []}}

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("این ایمیل قبلاً ثبت شده است.")
        return value

    def validate(self, attrs):
        validate_password(attrs["password"], User(email=attrs["email"], full_name=attrs["full_name"]))
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(role=Role.STUDENT, **validated_data)


class AdminCreateUserSerializer(RegisterSerializer):
    """Admin-only: create users with an explicit role (e.g. instructors)."""

    role = serializers.ChoiceField(choices=Role.choices)

    class Meta(RegisterSerializer.Meta):
        read_only_fields = ("id",)

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class MeSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "full_name", "role", "date_joined")
        read_only_fields = ("id", "email", "role", "date_joined")
