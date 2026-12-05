"""Django glue for behavioural analysis: collects data, calls the pure rules, stores server-generated events."""
from collections import Counter, defaultdict

from attempts.grading import normalize_text
from attempts.models import Answer, Attempt, AttemptStatus, AnswerRevision
from monitoring import services as mon
from monitoring.models import MonitoringEvent
from questions.models import QuestionType

from . import behavior
from .services import schedule_recalc


def _emit(attempt, event_type, metadata, confidence, dedupe_key=None):
    qs = MonitoringEvent.objects.filter(attempt=attempt, event_type=event_type)
    if dedupe_key:
        qs = qs.filter(metadata__dedupe=dedupe_key)
    if qs.exists():
        return
    metadata = {**metadata, **({"dedupe": dedupe_key} if dedupe_key else {})}
    payload = mon.record_server_event(attempt.id, event_type, metadata, confidence=confidence, source="behavior", require_open=False)
    if payload:
        mon.broadcast(attempt.exam_id, "monitor.event", {"event": payload})


def _tokens(attempt):
    """{question_id: (token, is_wrong)} for auto-gradable answers (MCQ and short answer)."""
    out = {}
    for a in Answer.objects.filter(attempt=attempt, question__type__in=[QuestionType.MCQ, QuestionType.SHORT]).select_related("question"):
        if a.question.type == QuestionType.MCQ and a.selected_choice_id:
            out[str(a.question_id)] = (str(a.selected_choice_id), a.points_awarded == 0)
        elif a.question.type == QuestionType.SHORT and a.text_value.strip():
            out[str(a.question_id)] = (normalize_text(a.text_value), a.points_awarded == 0)
    return out


def analyze_attempt(attempt_id):
    attempt = Attempt.objects.select_related("exam").get(pk=attempt_id)
    if attempt.status == AttemptStatus.IN_PROGRESS:
        return
    revs = list(AnswerRevision.objects.filter(attempt=attempt).order_by("saved_at"))
    firsts = [(r.saved_at - attempt.started_at).total_seconds() for r in revs if r.is_first]
    rapid = behavior.rapid_answers(firsts)
    if rapid:
        _emit(attempt, "UNUSUAL_ANSWER_TIMING", {"reason": "rapid_answers", **rapid}, 0.5)
    changes = Counter(str(r.question_id) for r in revs if r.is_change)
    rep = behavior.repeated_changes(changes)
    if rep:
        _emit(attempt, "REPEATED_ANSWER_CHANGES", rep, 0.6)

    # similarity against other finished attempts of the same exam
    qinfo = {}
    for q in attempt.exam.questions.prefetch_related("choices"):
        if q.type == QuestionType.MCQ:
            qinfo[str(q.id)] = {"k": q.choices.count()}
        elif q.type == QuestionType.SHORT:
            qinfo[str(q.id)] = {"k": 20}  # many possible wrong texts: matching is rarer by chance
    data = {str(attempt.id): _tokens(attempt)}
    others = Attempt.objects.filter(exam=attempt.exam).exclude(pk=attempt.pk).exclude(status=AttemptStatus.IN_PROGRESS).exclude(student=attempt.student)
    for o in others:
        data[str(o.id)] = _tokens(o)
    for pair in behavior.similarity_pairs(data, qinfo):
        if str(attempt.id) not in (pair["a"], pair["b"]):
            continue
        other_id = pair["b"] if pair["a"] == str(attempt.id) else pair["a"]
        meta = {"shared_wrong": pair["shared_wrong"], "both_wrong": pair["both_wrong"], "chance_probability": pair["chance_probability"]}
        for mine, theirs in ((str(attempt.id), other_id), (other_id, str(attempt.id))):
            a = Attempt.objects.select_related("exam").get(pk=mine)
            _emit(a, "ANSWER_SIMILARITY_FLAG", meta, min(0.6, 1 - pair["chance_probability"]), dedupe_key=f"pair:{theirs}")
            schedule_recalc(a.id)
    schedule_recalc(attempt.id)
