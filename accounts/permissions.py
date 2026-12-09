from rest_framework.permissions import BasePermission

from .models import Role


class HasRole(BasePermission):
    allowed_roles: tuple = ()

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role in self.allowed_roles)


class IsStudent(HasRole):
    allowed_roles = (Role.STUDENT,)


class IsInstructor(HasRole):
    allowed_roles = (Role.INSTRUCTOR, Role.ADMIN)


class IsAdminRole(HasRole):
    allowed_roles = (Role.ADMIN,)
