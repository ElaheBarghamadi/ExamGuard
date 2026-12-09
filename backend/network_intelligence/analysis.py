"""Pure shared-IP correlation. Output always carries uncertainty: a shared IP is weak evidence."""
from collections import defaultdict
from datetime import datetime  # noqa: F401  (documentation of expected types)

NOTES = [
    "یک IP مشترک اثبات نمی‌کند که شرکت‌کنندگان در یک مکان فیزیکی هستند (خانه، خوابگاه، مرکز آموزشی و NAT اپراتورهای موبایل IP مشترک دارند).",
    "IP متفاوت هم اثبات نمی‌کند که شرکت‌کنندگان از هم جدا هستند (VPN و شبکه‌های موبایل).",
    "این گزارش به‌تنهایی نباید مبنای اتهام یا جریمه باشد.",
]


def _overlap(a, b):
    return (min(a["end"], b["end"]) - max(a["start"], b["start"])).total_seconds()


def uncertainty_for(size):
    return "very_high" if size >= 6 else "high"


def find_shared_ip_groups(sessions, min_overlap_s=60):
    """sessions: dicts {attempt_id, student_id, name, ip_key, start, end}. Groups different students that used
    the same public address at overlapping times (connected components of pairwise overlap)."""
    by_ip = defaultdict(list)
    for s in sessions:
        by_ip[s["ip_key"]].append(s)
    groups = []
    for ip, items in by_ip.items():
        parent = list(range(len(items)))

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        best = {}
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                if items[i]["student_id"] == items[j]["student_id"]:
                    continue
                ov = _overlap(items[i], items[j])
                if ov >= min_overlap_s:
                    parent[find(i)] = find(j)
                    best[i] = max(best.get(i, 0), ov)
                    best[j] = max(best.get(j, 0), ov)
        comps = defaultdict(list)
        for i in range(len(items)):
            if i in best:
                comps[find(i)].append(i)
        for idxs in comps.values():
            members = {items[i]["attempt_id"]: items[i] for i in idxs}
            students = {m["student_id"] for m in members.values()}
            if len(students) < 2:
                continue
            notes = list(NOTES)
            if len(students) >= 6:
                notes.insert(0, "تعداد زیاد شرکت‌کننده با یک IP معمولاً نشانه‌ی شبکه‌ی سازمانی/NAT است و ارزش بسیار کمی دارد.")
            groups.append({
                "ip_key": ip, "members": [{"attempt_id": m["attempt_id"], "student_id": m["student_id"], "name": m["name"]} for m in members.values()],
                "overlap_seconds": int(max(best[i] for i in idxs)), "uncertainty": uncertainty_for(len(students)), "notes": notes,
            })
    return sorted(groups, key=lambda g: -len(g["members"]))
