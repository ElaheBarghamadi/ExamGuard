from attempts.grading import matches_any, normalize_text


def test_normalizes_arabic_letters_and_digits():
    assert normalize_text("كتاب ۱۲") == normalize_text("کتاب 12")
    assert normalize_text("  Tehran \n") == "tehran"


def test_matches_any_and_empty_answers():
    assert matches_any("تهران", ["Tehran", "تهران"])
    assert not matches_any("", ["x"])
    assert not matches_any("اصفهان", ["تهران"])
