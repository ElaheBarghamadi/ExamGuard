"""Explainable, configurable risk scoring. Pure functions (no Django). The score is a triage signal for human
review - never proof of misconduct and never used to grade, fail or penalise anyone."""
from collections import defaultdict
from copy import deepcopy

CONFIG_VERSION = "1"
DEFAULT_CONFIG = {
    "weights": {
        "FACE_NOT_DETECTED": 6, "MULTIPLE_FACES_DETECTED": 12, "FACE_OUT_OF_FRAME": 2, "CAMERA_INTERRUPTED": 8,
        "CAMERA_OCCLUDED": 6, "CAMERA_PERMISSION_LOST": 10, "TAB_VISIBILITY_CHANGED": 5, "WINDOW_FOCUS_LOST": 2,
        "FULLSCREEN_EXITED": 4, "PAGE_RELOADED": 2, "CONNECTION_INTERRUPTED": 1, "IP_ADDRESS_CHANGED": 8,
        "SHARED_IP_SESSIONS": 2, "AUDIO_ACTIVITY_DETECTED": 3, "MICROPHONE_DISCONNECTED": 6,
        "UNUSUAL_ANSWER_TIMING": 4, "REPEATED_ANSWER_CHANGES": 2, "ANSWER_SIMILARITY_FLAG": 8,
    },
    "thresholds": {"medium": 20, "high": 50},
    "repeat_decay": 0.75,        # k-th incident of the same type counts decay**k (diminishing returns)
    "correlation_window_s": 5,   # correlated events closer than this are one incident
    "correlated_share": 0.25,    # non-dominant events of a correlated incident count only this share
    "pattern_min_incidents": 4,  # repeated pattern bonus: weight * pattern_bonus_ratio, once per type
    "pattern_bonus_ratio": 0.5,
}
# Events in one family often come from a single real-world cause (e.g. switching tab also blurs the window).
FAMILIES = [
    {"TAB_VISIBILITY_CHANGED", "WINDOW_FOCUS_LOST", "FULLSCREEN_EXITED"},
    {"FACE_NOT_DETECTED", "FACE_OUT_OF_FRAME", "CAMERA_OCCLUDED", "CAMERA_INTERRUPTED", "CAMERA_PERMISSION_LOST"},
    {"CONNECTION_INTERRUPTED", "PAGE_RELOADED", "IP_ADDRESS_CHANGED"},
]
EXCLUDED_REVIEW = {"false_positive", "dismissed"}
LABELS_FA = {
    "FACE_NOT_DETECTED": "عدم تشخیص چهره", "MULTIPLE_FACES_DETECTED": "تشخیص چند چهره", "FACE_OUT_OF_FRAME": "خروج چهره از کادر",
    "CAMERA_INTERRUPTED": "قطع دوربین", "CAMERA_OCCLUDED": "احتمال پوشیده‌شدن دوربین", "CAMERA_PERMISSION_LOST": "لغو مجوز دوربین",
    "TAB_VISIBILITY_CHANGED": "تغییر تب", "WINDOW_FOCUS_LOST": "خروج تمرکز از پنجره", "FULLSCREEN_EXITED": "خروج از تمام‌صفحه",
    "PAGE_RELOADED": "بارگذاری مجدد صفحه", "CONNECTION_INTERRUPTED": "قطع اتصال", "IP_ADDRESS_CHANGED": "تغییر IP",
    "SHARED_IP_SESSIONS": "IP مشترک با شرکت‌کننده‌ی دیگر", "AUDIO_ACTIVITY_DETECTED": "فعالیت صوتی", "MICROPHONE_DISCONNECTED": "قطع میکروفون",
    "UNUSUAL_ANSWER_TIMING": "زمان‌بندی غیرمعمول پاسخ‌ها", "REPEATED_ANSWER_CHANGES": "تغییر مکرر پاسخ", "ANSWER_SIMILARITY_FLAG": "شباهت پاسخ‌ها با شرکت‌کننده‌ی دیگر",
}
DISCLAIMER = "این امتیاز فقط برای اولویت‌بندی بررسی انسانی است و اثبات تقلب نیست. هیچ نتیجه‌ای (نمره، قبولی، محرومیت) به‌صورت خودکار از آن تعیین نمی‌شود."


def merge_config(overrides=None):
    """Validate instructor overrides (weights/thresholds only) and merge over defaults. Raises ValueError."""
    cfg = deepcopy(DEFAULT_CONFIG)
    if overrides is None:
        return cfg
    if not isinstance(overrides, dict) or set(overrides) - {"weights", "thresholds"}:
        raise ValueError("Only 'weights' and 'thresholds' can be configured.")
    weights = overrides.get("weights")
    if weights is not None:
        if not isinstance(weights, dict):
            raise ValueError("Weights must be an object keyed by event type.")
        for k, v in weights.items():
            if k not in cfg["weights"]:
                raise ValueError(f"Unknown event type: {k}")
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 30:
                raise ValueError("Weights must be numbers between 0 and 30.")
            cfg["weights"][k] = v
    th = overrides.get("thresholds")
    if th is not None:
        if not isinstance(th, dict) or set(th) - {"medium", "high"}:
            raise ValueError("Thresholds must contain 'medium' and/or 'high'.")
        cfg["thresholds"].update(th)
    m, h = cfg["thresholds"]["medium"], cfg["thresholds"]["high"]
    if not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (m, h)) or not 1 <= m < h <= 100:
        raise ValueError("Thresholds must satisfy 1 <= medium < high <= 100.")
    return cfg


def _duration_factor(meta):
    ms = (meta or {}).get("duration_ms") or (meta or {}).get("away_ms") or 0
    # Metadata is client-supplied. Negative durations must never reduce an
    # event's base weight; only genuine non-negative duration can increase it.
    return 1 + min(1.0, max(0.0, float(ms)) / 60000) if isinstance(ms, (int, float)) else 1.0


def level_for(score, cfg):
    t = cfg["thresholds"]
    return "high" if score >= t["high"] else "medium" if score >= t["medium"] else "low"


def compute_risk(events, config=None):
    """events: dicts {type, severity, confidence, occurred_at(datetime), metadata, review_status}."""
    cfg = config or deepcopy(DEFAULT_CONFIG)
    w = cfg["weights"]
    excluded = merged = 0
    scored = []
    for e in events:
        if e.get("review_status") in EXCLUDED_REVIEW:
            excluded += 1
        elif e.get("severity") != "info" and w.get(e["type"], 0) > 0:
            raw = w[e["type"]] * max(0.0, min(1.0, e.get("confidence", 1.0))) * _duration_factor(e.get("metadata"))
            scored.append({"type": e["type"], "at": e["occurred_at"], "raw": raw, "share": raw})

    # 1) correlated events within a family and time window form one incident: strongest counts fully, others reduced
    fam_of = {t: i for i, fam in enumerate(FAMILIES) for t in fam}
    window = cfg["correlation_window_s"]
    by_family = defaultdict(list)
    for s in scored:
        by_family[fam_of.get(s["type"], f"solo:{s['type']}")].append(s)
    for key, items in by_family.items():
        if not isinstance(key, int):
            continue
        items.sort(key=lambda s: s["at"])
        cluster, last = [], None
        clusters = []
        for s in items:
            if last is not None and (s["at"] - last).total_seconds() > window:
                clusters.append(cluster)
                cluster = []
            cluster.append(s)
            last = s["at"]
        clusters.append(cluster)
        for c in clusters:
            if len(c) > 1:
                top = max(c, key=lambda s: s["raw"])
                for s in c:
                    if s is not top:
                        s["share"] = s["raw"] * cfg["correlated_share"]
                        merged += 1

    # 2) diminishing returns for repeated incidents of one type + a small bonus for a sustained pattern
    per_type = defaultdict(list)
    for s in scored:
        per_type[s["type"]].append(s)
    contributions = []
    total = 0.0
    for t, items in per_type.items():
        items.sort(key=lambda s: s["at"])
        pts = sum(s["share"] * cfg["repeat_decay"] ** k for k, s in enumerate(items))
        bonus = w[t] * cfg["pattern_bonus_ratio"] if len(items) >= cfg["pattern_min_incidents"] else 0.0
        contributions.append({"type": t, "label": LABELS_FA.get(t, t), "incidents": len(items), "points": round(pts + bonus, 1),
                              "pattern_bonus": round(bonus, 1)})
        total += pts + bonus
    contributions.sort(key=lambda c: -c["points"])
    score = round(min(100.0, total), 1)
    level = level_for(score, cfg)
    top = [f"{c['label']} ({c['incidents']} بار، {c['points']} امتیاز)" for c in contributions[:3]]
    level_fa = {"low": "کم", "medium": "متوسط", "high": "زیاد"}[level]
    summary = "سیگنال قابل‌توجهی ثبت نشده است." if not contributions else f"ریسک {level_fa}: " + "؛ ".join(top) + "."
    return {
        "score": score, "level": level, "contributions": contributions, "summary": summary,
        "correlated_events_merged": merged, "excluded_by_review": excluded, "config_version": CONFIG_VERSION,
        "thresholds": cfg["thresholds"], "disclaimer": DISCLAIMER,
    }
