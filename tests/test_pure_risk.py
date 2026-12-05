from datetime import datetime, timedelta, timezone

from risk_engine.behavior import binom_tail, rapid_answers, repeated_changes, similarity_pairs
from risk_engine.scoring import DEFAULT_CONFIG, compute_risk, merge_config

T0 = datetime(2026, 12, 5, 10, 0, tzinfo=timezone.utc)


def e(type_, at=0, conf=1.0, sev="medium", meta=None, review="pending"):
    return {"type": type_, "severity": sev, "confidence": conf, "occurred_at": T0 + timedelta(seconds=at), "metadata": meta or {}, "review_status": review}


def raises(fn, exc=ValueError):
    try:
        fn()
    except exc:
        return True
    return False


def test_no_events_is_low_zero():
    r = compute_risk([])
    assert r["score"] == 0 and r["level"] == "low" and r["contributions"] == []
    assert "اثبات تقلب نیست" in r["disclaimer"]


def test_single_event_is_weight_times_confidence():
    full = compute_risk([e("MULTIPLE_FACES_DETECTED")])["score"]
    half = compute_risk([e("MULTIPLE_FACES_DETECTED", conf=0.5)])["score"]
    assert full == DEFAULT_CONFIG["weights"]["MULTIPLE_FACES_DETECTED"]
    assert half == full / 2


def test_correlated_events_are_not_double_counted():
    burst = [e("TAB_VISIBILITY_CHANGED", 0), e("WINDOW_FOCUS_LOST", 1), e("FULLSCREEN_EXITED", 2)]
    r = compute_risk(burst)
    w = DEFAULT_CONFIG["weights"]
    naive = w["TAB_VISIBILITY_CHANGED"] + w["WINDOW_FOCUS_LOST"] + w["FULLSCREEN_EXITED"]
    assert w["TAB_VISIBILITY_CHANGED"] < r["score"] < naive
    assert r["correlated_events_merged"] == 2


def test_events_far_apart_are_separate_incidents():
    r = compute_risk([e("TAB_VISIBILITY_CHANGED", 0), e("WINDOW_FOCUS_LOST", 120)])
    assert r["correlated_events_merged"] == 0
    assert r["score"] == DEFAULT_CONFIG["weights"]["TAB_VISIBILITY_CHANGED"] + DEFAULT_CONFIG["weights"]["WINDOW_FOCUS_LOST"] * DEFAULT_CONFIG["repeat_decay"] ** 0 * 1


def test_different_families_at_once_both_count():
    r = compute_risk([e("TAB_VISIBILITY_CHANGED", 0), e("FACE_NOT_DETECTED", 1)])
    assert r["correlated_events_merged"] == 0 and r["score"] == 11


def test_repetition_has_diminishing_returns_and_pattern_bonus():
    w = DEFAULT_CONFIG["weights"]["TAB_VISIBILITY_CHANGED"]
    three = compute_risk([e("TAB_VISIBILITY_CHANGED", 100 * i) for i in range(3)])
    five = compute_risk([e("TAB_VISIBILITY_CHANGED", 100 * i) for i in range(5)])
    assert three["score"] < 3 * w and five["score"] > three["score"]
    assert three["contributions"][0]["pattern_bonus"] == 0 and five["contributions"][0]["pattern_bonus"] > 0


def test_reviewed_false_positives_and_dismissed_are_excluded_but_confirmed_counts():
    base = [e("FACE_NOT_DETECTED", 0), e("MULTIPLE_FACES_DETECTED", 60)]
    full = compute_risk(base)["score"]
    fp = compute_risk([{**base[0], "review_status": "false_positive"}, base[1]])
    dis = compute_risk([base[0], {**base[1], "review_status": "dismissed"}])
    conf = compute_risk([{**base[0], "review_status": "confirmed_concern"}, base[1]])
    assert fp["score"] < full and fp["excluded_by_review"] == 1
    assert dis["score"] < full and conf["score"] == full


def test_info_events_and_unknown_types_do_not_score():
    assert compute_risk([e("TAB_RETURNED", sev="info"), e("MONITORING_STARTED", sev="info")])["score"] == 0


def test_duration_increases_points_but_negative_metadata_cannot_reduce_them():
    short = compute_risk([e("FACE_NOT_DETECTED", meta={"duration_ms": 5000})])["score"]
    long_ = compute_risk([e("FACE_NOT_DETECTED", meta={"duration_ms": 60000})])["score"]
    negative = compute_risk([e("FACE_NOT_DETECTED", meta={"duration_ms": -60000})])["score"]
    assert long_ > short
    assert negative == DEFAULT_CONFIG["weights"]["FACE_NOT_DETECTED"]


def test_score_capped_and_levels_follow_thresholds():
    many = compute_risk([e("MULTIPLE_FACES_DETECTED", 100 * i) for i in range(40)] + [e("IP_ADDRESS_CHANGED", 5000 + 100 * i) for i in range(40)])
    assert many["score"] <= 100
    cfg = merge_config({"thresholds": {"medium": 1, "high": 2}})
    assert compute_risk([e("MULTIPLE_FACES_DETECTED")], cfg)["level"] == "high"
    assert compute_risk([e("FACE_OUT_OF_FRAME")], merge_config({"thresholds": {"medium": 5, "high": 50}}))["level"] == "low"


def test_confidence_is_applied_before_threshold_comparison():
    cfg = merge_config({"thresholds": {"medium": 1, "high": 2}})
    assert compute_risk([e("FACE_OUT_OF_FRAME", conf=0.9)], cfg)["level"] == "medium"
    assert compute_risk([e("FACE_OUT_OF_FRAME", conf=1.0)], cfg)["level"] == "high"


def test_explanation_names_top_contributor_in_persian():
    r = compute_risk([e("MULTIPLE_FACES_DETECTED"), e("FACE_OUT_OF_FRAME", 60)])
    assert r["contributions"][0]["type"] == "MULTIPLE_FACES_DETECTED"
    assert "تشخیص چند چهره" in r["summary"]


def test_config_validation():
    assert raises(lambda: merge_config([]))
    assert raises(lambda: merge_config({"weights": []}))
    assert raises(lambda: merge_config({"weights": {"NOPE": 1}}))
    assert raises(lambda: merge_config({"weights": {"FACE_NOT_DETECTED": 99}}))
    assert raises(lambda: merge_config({"weights": {"FACE_NOT_DETECTED": True}}))
    assert raises(lambda: merge_config({"thresholds": {"medium": 50, "high": 20}}))
    assert raises(lambda: merge_config({"repeat_decay": 0.1}))
    assert merge_config({"weights": {"FACE_NOT_DETECTED": 0}})["weights"]["FACE_NOT_DETECTED"] == 0


def test_rapid_answers_and_repeated_changes():
    assert rapid_answers([1, 2, 3, 4, 5, 6])["median_gap_s"] == 1
    assert rapid_answers([10, 40, 80, 130, 190, 260]) is None
    assert rapid_answers([1, 2, 3]) is None
    assert repeated_changes({"q1": 5, "q2": 1}) == {"questions": 1, "max_changes": 5}
    assert repeated_changes({"q1": 2}) is None


def test_binomial_tail_sanity():
    assert abs(binom_tail(1, 1, 0.5) - 0.5) < 1e-12 and abs(binom_tail(5, 0, 0.3) - 1) < 1e-12
    assert abs(binom_tail(6, 6, 1 / 3) - (1 / 3) ** 6) < 1e-12


def _data(shared_wrong, other=("x", True)):
    a = {f"q{i}": ("c1", True) for i in range(shared_wrong)}
    b = dict(a)
    return a, b


QINFO = {f"q{i}": {"k": 4} for i in range(10)}


def test_similarity_flags_only_improbable_identical_wrong_answers():
    a, b = _data(6)
    pairs = similarity_pairs({"A": a, "B": b}, QINFO)
    assert len(pairs) == 1 and pairs[0]["shared_wrong"] == 6 and pairs[0]["chance_probability"] < 0.01
    a, b = _data(3)  # 3 matches could easily be chance with 4 options
    assert similarity_pairs({"A": a, "B": b}, QINFO) == []


def test_similarity_ignores_correct_and_differing_answers():
    a = {f"q{i}": ("right", False) for i in range(8)}
    assert similarity_pairs({"A": a, "B": dict(a)}, QINFO) == []
    x = {f"q{i}": ("c1", True) for i in range(8)}
    y = {f"q{i}": ("c2", True) for i in range(8)}
    assert similarity_pairs({"A": x, "B": y}, QINFO) == []
