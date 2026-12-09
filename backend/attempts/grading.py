"""Pure grading helpers (no Django imports) so they are trivially unit-testable."""
import re

_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_LETTERS = str.maketrans({"ي": "ی", "ك": "ک", "ۀ": "ه", "ة": "ه"})


def normalize_text(value: str) -> str:
    """Casefold, unify Persian/Arabic letters and digits, drop ZWNJ/tatweel, collapse whitespace."""
    value = (value or "").translate(_DIGITS).translate(_LETTERS)
    value = value.replace("\u200c", " ").replace("\u0640", "")
    return re.sub(r"\s+", " ", value).strip().casefold()


def matches_any(answer: str, accepted: list) -> bool:
    target = normalize_text(answer)
    return bool(target) and any(target == normalize_text(a) for a in accepted)
