from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsInstructor
from attempts.models import Attempt
from audit.services import record
from exams.views import scoped_exams

from . import services
from .analysis import NOTES
from .ip import mask_ip
from .models import NetworkObservation


class NetworkReportView(APIView):
    """Instructor-facing correlation report. Every group carries an explicit uncertainty level and caveats."""

    permission_classes = [IsInstructor]

    def get(self, request, pk):
        exam = get_object_or_404(scoped_exams(request.user), pk=pk)
        record(request.user, "network.report_viewed", request=request, target=exam)
        groups = []
        for g in services.shared_ip_groups(exam.id):
            groups.append({"ip_masked": g["ip_key"].split("/")[0] if ":" in g["ip_key"] else mask_ip(g["ip_key"]),
                           "members": [{"attempt_id": m["attempt_id"], "name": m["name"]} for m in g["members"]],
                           "overlap_minutes": round(g["overlap_seconds"] / 60, 1), "uncertainty": g["uncertainty"], "notes": g["notes"]})
        changes = []
        for a in Attempt.objects.filter(exam=exam).select_related("student"):
            ips = list(NetworkObservation.objects.filter(attempt=a).order_by("observed_at").values_list("ip", flat=True))
            if len(ips) > 1:
                changes.append({"attempt_id": str(a.id), "student_name": a.student.full_name, "addresses": [mask_ip(i) for i in ips]})
        return Response({"groups": groups, "ip_changes": changes, "limitations": NOTES,
                         "scope": "فقط آدرس‌های عمومی (قابل مسیریابی) در نظر گرفته می‌شوند؛ موقعیت جغرافیایی دقیق جمع‌آوری نمی‌شود."})
