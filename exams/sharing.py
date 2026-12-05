"""Signed, revocable-by-configuration share links for published exams.

The token deliberately contains only the exam id. Access codes are never embedded
in links, so rotating a code immediately invalidates the old code without
minting a new URL. All normal start-attempt checks still run when the student
submits the link's exam id.
"""

import uuid
from datetime import timedelta

from django.core import signing


SHARE_SALT = "examguard.exam-share"
SHARE_MAX_AGE = timedelta(days=90)


def make_share_token(exam_id) -> str:
    return signing.dumps(
        {"exam_id": str(exam_id)},
        salt=SHARE_SALT,
        compress=True,
    )


def exam_id_from_share_token(token: str):
    try:
        payload = signing.loads(token, salt=SHARE_SALT, max_age=SHARE_MAX_AGE)
    except (signing.BadSignature, ValueError, TypeError):
        return None
    try:
        return uuid.UUID(str(payload["exam_id"]))
    except (KeyError, ValueError, TypeError, AttributeError):
        return None
