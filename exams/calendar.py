"""Calendar + statistics for the dashboard.

The UI is a Jalali (Solar Hijri) calendar, so the API speaks Jalali months and
returns every exam as an *event with a Gregorian ISO date* plus the Jalali date
pre-computed on the server. The browser never has to guess a calendar rule, and a
headline number here can be checked against the same query in tests.
"""

from collections import defaultdict
from datetime import timedelta

from django.db.models import Avg, Count, Q
from django.utils import timezone

from attempts.models import Attempt, AttemptStatus

from .models import Exam, ExamStatus


def _month_key(dt):
    return dt.strftime("%Y-%m")


def month_stats(exams, attempts, *, days=30):
    """Headline numbers for the statistics cards."""
    now = timezone.now()
    since = now - timedelta(days=days)
    finished = attempts.exclude(status=AttemptStatus.IN_PROGRESS)
    scored = finished.filter(score__isnull=False)

    return {
        "window_days": days,
        "exams": {
            "total": exams.count(),
            "published": exams.filter(status=ExamStatus.PUBLISHED).count(),
            "draft": exams.filter(status=ExamStatus.DRAFT).count(),
            "archived": exams.filter(status=ExamStatus.ARCHIVED).count(),
            "upcoming": exams.filter(
                status=ExamStatus.PUBLISHED, starts_at__gt=now
            ).count(),
        },
        "participants": {
            "unique": attempts.values("student").distinct().count(),
            "new_in_window": attempts.filter(started_at__gte=since)
            .values("student")
            .distinct()
            .count(),
        },
        "attempts": {
            "total": attempts.count(),
            "in_progress": attempts.filter(status=AttemptStatus.IN_PROGRESS).count(),
            "finished": finished.count(),
            "needs_grading": finished.filter(needs_grading=True).count(),
            "in_window": attempts.filter(started_at__gte=since).count(),
            "pass_rate": _pass_rate(exams, scored),
            "average_percent": _average_percent(scored),
        },
        "monitoring": {
            "attempts_with_events": attempts.filter(events__isnull=False).distinct().count(),
            "events": attempts.aggregate(n=Count("events"))["n"] or 0,
            "high_severity_events": attempts.aggregate(
                n=Count("events", filter=Q(events__severity="high"))
            )["n"]
            or 0,
            "snapshots": attempts.aggregate(n=Count("snapshots"))["n"] or 0,
            "presence_pauses": attempts.filter(presence_strikes__gt=0).count(),
        },
    }


def _average_percent(scored):
    """Attempts store points, not percentages: derive it from the exam's total."""
    rows = scored.select_related("exam").annotate(_pts=Count("answers", filter=Q(answers__points_awarded__isnull=False)))
    values = []
    for attempt in rows:
        max_score = float(attempt.max_score or 0)
        if max_score <= 0:
            continue
        values.append(float(attempt.score or 0) / max_score * 100)
    if not values:
        return None
    return round(sum(values) / len(values), 1)


def _pass_rate(exams, scored):
    """A finished, scored attempt passes when its percentage reaches passing_score."""
    passing = 0
    total = 0
    for attempt in scored.select_related("exam"):
        max_score = float(attempt.max_score or 0)
        if max_score <= 0:
            continue
        total += 1
        if float(attempt.score or 0) / max_score * 100 >= float(attempt.exam.passing_score):
            passing += 1
    if not total:
        return None
    return round(passing / total * 100, 1)


def trend(attempts, *, days=14):
    """Attempts per day for the sparkline (Gregorian day buckets, ISO keys)."""
    now = timezone.now()
    start = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    buckets = {(start + timedelta(days=i)).date().isoformat(): 0 for i in range(days)}
    for row in attempts.filter(started_at__gte=start).values("started_at"):
        key = row["started_at"].date().isoformat()
        if key in buckets:
            buckets[key] += 1
    points = [{"date": key, "count": value} for key, value in buckets.items()]
    return {
        "points": points,
        "max": max([p["count"] for p in points] or [0]),
        "total": sum(p["count"] for p in points),
    }


def events(exams, *, start=None, end=None, limit=400):
    """Exams placed on the calendar: scheduled, in progress and finished."""
    now = timezone.now()
    rows = []
    queryset = exams.filter(
        Q(starts_at__isnull=False) | Q(ends_at__isnull=False) | Q(created_at__isnull=False)
    )
    if start:
        queryset = queryset.filter(Q(ends_at__gte=start) | Q(ends_at__isnull=True))
    if end:
        queryset = queryset.filter(Q(starts_at__lte=end) | Q(starts_at__isnull=True))

    for exam in queryset.order_by("starts_at", "created_at")[:limit]:
        started = exam.starts_at
        ended = exam.ends_at
        if started and ended and ended <= now and exam.status != ExamStatus.ARCHIVED:
            state = "finished"
        elif started and started <= now and (ended is None or now <= ended):
            state = "live"
        elif started and started > now:
            state = "scheduled"
        else:
            state = "draft" if exam.status == ExamStatus.DRAFT else "open"

        rows.append(
            {
                "id": str(exam.id),
                "title": exam.title,
                "status": exam.status,
                "state": state,
                "starts_at": started.isoformat() if started else None,
                "ends_at": ended.isoformat() if ended else None,
                "start_day": started.date().isoformat() if started else None,
                "end_day": ended.date().isoformat() if ended else None,
                "duration_minutes": exam.duration_minutes,
                "monitoring_mode": exam.monitoring_mode,
                "participants": exam.attempts.values("student").distinct().count(),
                "attempts": exam.attempts.count(),
            }
        )
    return rows


def day_agenda(exams, attempts, day_iso):
    """Everything that happens on one Jalali day (opened, closed or live)."""
    from datetime import date as date_cls
    from datetime import datetime, time

    day = date_cls.fromisoformat(day_iso)
    # Compare aware datetimes: the project stores everything in UTC.
    day_start_dt = timezone.make_aware(datetime.combine(day, time.min))
    day_end_dt = day_start_dt + timedelta(days=1)
    items = []
    for exam in exams:
        for field, label in (("starts_at", "شروع"), ("ends_at", "پایان")):
            value = getattr(exam, field)
            if value and day_start_dt <= value < day_end_dt:
                items.append(
                    {
                        "kind": "exam",
                        "label": label,
                        "id": str(exam.id),
                        "title": exam.title,
                        "at": value.isoformat(),
                        "status": exam.status,
                    }
                )
    started = attempts.filter(started_at__gte=day_start_dt, started_at__lt=day_end_dt).count()
    return {"day": day_iso, "items": items, "attempts_started": started}


def monthly_summary(attempts, *, months=6):
    """Finished attempts per Gregorian month (the UI labels them in Jalali)."""
    now = timezone.now()
    buckets = {}
    for i in range(months - 1, -1, -1):
        first = (now.replace(day=1) - timedelta(days=1) * (i * 30)).replace(day=1)
        buckets[_month_key(first)] = {"finished": 0, "total": 0, "score_sum": 0.0, "scored": 0}
    start = min(buckets) + "-01"
    for attempt in attempts.filter(started_at__gte=start).select_related("exam"):
        key = _month_key(attempt.started_at)
        if key not in buckets:
            continue
        buckets[key]["total"] += 1
        if attempt.status != AttemptStatus.IN_PROGRESS:
            buckets[key]["finished"] += 1
            max_score = float(attempt.max_score or 0)
            if max_score > 0 and attempt.score is not None:
                buckets[key]["score_sum"] += float(attempt.score) / max_score * 100
                buckets[key]["scored"] += 1
    out = []
    for key, data in sorted(buckets.items()):
        out.append(
            {
                "month": key,
                "total": data["total"],
                "finished": data["finished"],
                "average_percent": round(data["score_sum"] / data["scored"], 1) if data["scored"] else None,
            }
        )
    return out
