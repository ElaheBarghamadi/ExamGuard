import hmac
import random
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from exams.models import Exam, ExamStatus
from questions.models import Choice, Question, QuestionType

from .grading import matches_any
from .models import Answer, AnswerRevision, Attempt, AttemptStatus

GRACE = timedelta(seconds=5)  # tolerance for network latency on the final save/submit
MAX_TEXT = 10000


class AttemptError(Exception):
    def __init__(self, code, status=400, message=""):
        super().__init__(message or code)
        self.code, self.status, self.message = code, status, message or code


def _is_expired(attempt, now=None):
    return (now or timezone.now()) >= attempt.expires_at + GRACE


@transaction.atomic
def start_attempt(exam_id, student, access_code="", consent_version=""):
    exam = Exam.objects.visible_to_student(student).select_for_update().filter(pk=exam_id).first()
    if exam is None:
        raise AttemptError("exam_unavailable", 404, "آزمون یافت نشد.")
    now = timezone.now()

    existing = Attempt.objects.filter(exam=exam, student=student, status=AttemptStatus.IN_PROGRESS).first()
    if existing:
        if not _is_expired(existing, now):
            return existing, False
        finalize(existing, AttemptStatus.EXPIRED)

    if not exam.is_open(now):
        raise AttemptError("exam_closed", 403, "آزمون در حال حاضر باز نیست.")
    if exam.access_code and not hmac.compare_digest(exam.access_code.encode(), (access_code or "").encode()):
        raise AttemptError("bad_access_code", 403, "کد دسترسی نادرست است.")
    from monitoring.disclosure import DISCLOSURE_VERSION

    if exam.monitoring_mode != "off" and consent_version != DISCLOSURE_VERSION:
        raise AttemptError("consent_required", 400, "برای شروع باید با اطلاعیه‌ی پایش موافقت کنید.")
    used = Attempt.objects.filter(exam=exam, student=student).count()
    if used >= exam.max_attempts:
        raise AttemptError("max_attempts", 409, "سقف تعداد تلاش‌ها پر شده است.")

    questions = list(exam.questions.prefetch_related("choices"))
    if not questions:
        raise AttemptError("exam_empty", 409, "آزمون سوالی ندارد.")
    rng = random.SystemRandom()
    order = [str(q.id) for q in questions]
    if exam.shuffle_questions:
        rng.shuffle(order)
    option_orders = {}
    for q in questions:
        if q.type == QuestionType.MCQ:
            ids = [str(c.id) for c in q.choices.all()]
            if exam.shuffle_options:
                rng.shuffle(ids)
            option_orders[str(q.id)] = ids

    expires = now + timedelta(minutes=exam.duration_minutes)
    if exam.ends_at:
        expires = min(expires, exam.ends_at)
    try:
        with transaction.atomic():
            attempt = Attempt.objects.create(
                exam=exam, student=student, attempt_number=used + 1, started_at=now, expires_at=expires,
                max_score=sum((q.points for q in questions), Decimal("0")),
                question_order=order, option_orders=option_orders,
            )
        if exam.monitoring_mode != "off":
            from monitoring.models import MonitoringConsent

            MonitoringConsent.objects.create(
                attempt=attempt, disclosure_version=consent_version, mode=exam.monitoring_mode, audio=exam.audio_monitoring
            )
    except IntegrityError:  # concurrent start: return the attempt that won the race
        return Attempt.objects.get(exam=exam, student=student, status=AttemptStatus.IN_PROGRESS), False
    return attempt, True


def ensure_active(attempt):
    if attempt.status == AttemptStatus.IN_PROGRESS and _is_expired(attempt):
        # finalize() reloads and locks the row, so use its returned instance;
        # otherwise the stale in-memory instance still says "in_progress".
        attempt = finalize(attempt, AttemptStatus.EXPIRED)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise AttemptError("attempt_closed", 409, "زمان آزمون به پایان رسیده یا آزمون ثبت شده است.")


def _presence_lock(attempt):
    """Refuse writes while a camera-monitored attempt is paused (no face in frame).

    The decision is server-side state, so it survives a reload and cannot be
    edited away in the browser. ``force`` is never accepted from the client.
    """
    if attempt.paused_at and attempt.exam.monitoring_mode == "camera":
        raise AttemptError(
            "presence_required",
            423,
            "تا زمانی که دوربین چهره‌ی شما را نبیند، امکان پاسخ‌دادن وجود ندارد.",
        )


def save_answer(attempt, data):
    # Expiry finalization must commit before AttemptError is raised; therefore
    # the answer/revision write gets its own narrower transaction below.
    ensure_active(attempt)
    _presence_lock(attempt)
    q = Question.objects.filter(pk=data["question"], exam_id=attempt.exam_id).first()
    if q is None:
        raise AttemptError("unknown_question", 400, "سوال نامعتبر است.")
    fields = {}
    if q.type == QuestionType.MCQ:
        cid = data.get("selected_choice")
        if cid is not None and not Choice.objects.filter(pk=cid, question=q).exists():
            raise AttemptError("invalid_choice", 400, "گزینه نامعتبر است.")
        fields["selected_choice_id"] = cid
    elif q.type == QuestionType.TRUE_FALSE:
        fields["bool_value"] = data.get("bool_value")
    else:
        text = data.get("text_value", "")
        if len(text) > MAX_TEXT:
            raise AttemptError("too_long", 400, "پاسخ بیش از حد طولانی است.")
        fields["text_value"] = text
    with transaction.atomic():
        prev = Answer.objects.filter(attempt=attempt, question=q).first()
        changed = False
        if prev is not None and q.type == QuestionType.MCQ:
            changed = prev.selected_choice_id is not None and prev.selected_choice_id != fields["selected_choice_id"]
        elif prev is not None and q.type == QuestionType.TRUE_FALSE:
            changed = prev.bool_value is not None and prev.bool_value != fields["bool_value"]
        Answer.objects.update_or_create(attempt=attempt, question=q, defaults=fields)
        has_value = bool(fields.get("selected_choice_id") or fields.get("bool_value") is not None or fields.get("text_value", "").strip())
        had_value = prev is not None and bool(prev.selected_choice_id or prev.bool_value is not None or prev.text_value.strip())
        first = has_value and not had_value
        if first or changed:
            AnswerRevision.objects.create(attempt=attempt, question=q, is_first=first, is_change=changed)


def _auto_points(q, a):
    """Points for auto-gradable answers; None means manual grading is required."""
    if q.type == QuestionType.DESCRIPTIVE:
        return None if (a and a.text_value.strip()) else Decimal("0")
    if a is None:
        return Decimal("0")
    if q.type == QuestionType.MCQ:
        ok = a.selected_choice is not None and a.selected_choice.is_correct
    elif q.type == QuestionType.TRUE_FALSE:
        ok = a.bool_value is not None and a.bool_value == q.tf_answer
    else:
        ok = matches_any(a.text_value, q.accepted_answers)
    return q.points if ok else Decimal("0")


def recompute(attempt):
    answers = {a.question_id: a for a in attempt.answers.select_related("selected_choice")}
    total, needs = Decimal("0"), False
    for q in attempt.exam.questions.all():
        a = answers.get(q.id)
        if a is not None and a.points_awarded is not None and q.type == QuestionType.DESCRIPTIVE:
            pts = a.points_awarded  # instructor-assigned
        else:
            pts = _auto_points(q, a)
            if a is not None and pts is not None:
                a.points_awarded = pts
                a.save(update_fields=["points_awarded"])
        if pts is None:
            needs = True
        else:
            total += pts
    attempt.score, attempt.needs_grading = total, needs
    attempt.save(update_fields=["score", "needs_grading"])


@transaction.atomic
def finalize(attempt, status=AttemptStatus.SUBMITTED):
    attempt = Attempt.objects.select_for_update().get(pk=attempt.pk)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        return attempt
    attempt.status = status
    attempt.submitted_at = min(timezone.now(), attempt.expires_at) if status == AttemptStatus.EXPIRED else timezone.now()
    attempt.save(update_fields=["status", "submitted_at"])
    recompute(attempt)
    pk = attempt.pk

    def _analyze():
        from risk_engine.tasks import analyze_attempt

        analyze_attempt.delay(str(pk))

    transaction.on_commit(_analyze)
    return attempt


def manual_grade(attempt, grades):
    if attempt.status == AttemptStatus.IN_PROGRESS:
        raise AttemptError("attempt_open", 409, "آزمون هنوز در حال انجام است.")
    qs = {q.id: q for q in attempt.exam.questions.filter(type=QuestionType.DESCRIPTIVE)}
    with transaction.atomic():
        for g in grades:
            q = qs.get(g["question"])
            if q is None:
                raise AttemptError("not_manual", 400, "این سوال نمره‌دهی دستی ندارد.")
            if g["points"] < 0 or g["points"] > q.points:
                raise AttemptError("bad_points", 400, "نمره خارج از محدوده است.")
            a, _ = Answer.objects.get_or_create(attempt=attempt, question=q)
            a.points_awarded, a.feedback = g["points"], g.get("feedback", "")
            a.save(update_fields=["points_awarded", "feedback"])
        recompute(attempt)


# ---------- payloads ----------
def attempt_payload(attempt):
    now = timezone.now()
    exam = attempt.exam
    qs = {str(q.id): q for q in exam.questions.prefetch_related("choices")}
    questions = []
    for qid in attempt.question_order:
        q = qs[qid]
        item = {"id": qid, "type": q.type, "text": q.text, "points": str(q.points)}
        if q.type == QuestionType.MCQ:
            by_id = {str(c.id): c for c in q.choices.all()}
            order = attempt.option_orders.get(qid) or list(by_id)
            item["choices"] = [{"id": cid, "text": by_id[cid].text} for cid in order if cid in by_id]
        questions.append(item)
    answers = {
        str(a.question_id): {
            "selected_choice": str(a.selected_choice_id) if a.selected_choice_id else None,
            "text_value": a.text_value, "bool_value": a.bool_value,
        }
        for a in attempt.answers.all()
    }
    in_progress = attempt.status == AttemptStatus.IN_PROGRESS
    remaining = max(0, int((attempt.expires_at - now).total_seconds())) if in_progress else 0
    from monitoring import presence as presence_service

    payload_presence = presence_service.payload(attempt) if in_progress else {"required": False, "paused": False}
    return {
        "id": str(attempt.id), "exam": {"id": str(exam.id), "title": exam.title},
        "status": attempt.status, "monitoring_mode": exam.monitoring_mode, "audio_monitoring": exam.audio_monitoring,
        "presence": payload_presence,
        "snapshot_interval_seconds": getattr(settings, "SNAPSHOT_INTERVAL_SECONDS", 90) if exam.monitoring_mode == "camera" else 0,
        "started_at": attempt.started_at, "expires_at": attempt.expires_at,
        "server_time": now, "remaining_seconds": remaining,
        "questions": questions, "answers": answers, "result": result_payload(attempt),
    }


def result_payload(attempt):
    exam = attempt.exam
    available = (
        exam.results_published and attempt.status != AttemptStatus.IN_PROGRESS and not attempt.needs_grading
    )
    r = {"results_available": available, "submitted_at": attempt.submitted_at}
    if available:
        pct = (attempt.score / attempt.max_score * 100) if attempt.max_score else Decimal("0")
        r.update(score=str(attempt.score), max_score=str(attempt.max_score),
                 percent=str(pct.quantize(Decimal("0.01"))), passed=pct >= exam.passing_score)
    return r
