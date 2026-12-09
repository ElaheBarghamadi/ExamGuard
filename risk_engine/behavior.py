"""Transparent behavioural signals (pure). Each returns evidence an instructor can read; none is proof."""
from math import comb
from statistics import mean, median


def rapid_answers(times_s, min_answers=5, median_gap_s=2.5):
    """times_s: seconds-since-start of each question's first answer."""
    t = sorted(times_s)
    if len(t) < min_answers:
        return None
    gaps = [b - a for a, b in zip(t, t[1:])]
    m = median(gaps)
    return {"answers": len(t), "median_gap_s": round(m, 2)} if m < median_gap_s else None


def repeated_changes(changes_by_question, threshold=4):
    hot = {q: c for q, c in changes_by_question.items() if c >= threshold}
    return {"questions": len(hot), "max_changes": max(hot.values())} if hot else None


def binom_tail(n, k, p):
    """P(X >= k) for X ~ Binomial(n, p)."""
    return sum(comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))


def similarity_pairs(data, qinfo, min_shared=3, min_ratio=0.8, alpha=0.01):
    """data: {attempt_id: {question_id: (token, is_wrong)}}; qinfo: {question_id: {"k": options}}.
    Identical WRONG answers are the informative part. A pair is flagged only if matching that often by chance is
    unlikely (p <= alpha); the chance probability is reported so the instructor can judge. Never proof of copying."""
    ids = sorted(data)
    out = []
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            both_wrong = [q for q in data[a] if q in data[b] and data[a][q][1] and data[b][q][1]]
            shared = [q for q in both_wrong if data[a][q][0] == data[b][q][0]]
            if not both_wrong or len(shared) < min_shared or len(shared) / len(both_wrong) < min_ratio:
                continue
            p = mean(1 / max(1, qinfo[q]["k"] - 1) for q in both_wrong)
            chance = binom_tail(len(both_wrong), len(shared), p)
            if chance <= alpha:
                out.append({"a": a, "b": b, "shared_wrong": len(shared), "both_wrong": len(both_wrong), "chance_probability": round(chance, 6)})
    return out
