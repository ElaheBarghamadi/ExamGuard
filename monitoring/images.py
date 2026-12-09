"""Dependency-free JPEG validation for proctoring snapshots.

We deliberately avoid pulling Pillow (or a face-recognition stack) into the runtime:
pixels must never be analysed on the server for identity. The server only needs to
know that an upload is a real, correctly-sized JPEG, and it stores the frame as
evidence for a human reviewer.
"""

import struct

JPEG_SOI = b"\xff\xd8"
JPEG_EOI = b"\xff\xd9"

MIN_BYTES = 512
MAX_BYTES = 2 * 1024 * 1024  # the browser is asked for <= 480x360 @ q0.55 (~25-60 KB)
MIN_WIDTH = 80
MIN_HEIGHT = 60

_SOF_MARKERS = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


class ImageError(ValueError):
    """Raised when an upload is not an acceptable snapshot."""


def dimensions(data: bytes) -> tuple[int, int]:
    """Return (width, height) from the first SOF segment, without decoding pixels."""

    i = 2
    n = len(data)
    while i + 4 <= n:
        if data[i] != 0xFF:
            raise ImageError("corrupt_segment")
        marker = data[i + 1]
        if marker == 0xFF:  # fill byte
            i += 1
            continue
        if marker in (0xD8, 0xD9):  # SOI / EOI
            i += 2
            continue
        if marker == 0xDA:  # start of scan: headers are over
            break
        (length,) = struct.unpack(">H", data[i + 2 : i + 4])
        if marker in _SOF_MARKERS and length >= 7:
            height, width = struct.unpack(">HH", data[i + 5 : i + 9])
            return width, height
        i += 2 + length
    raise ImageError("no_dimensions")


def probe(data: bytes) -> dict:
    """Validate an upload and return the metadata we keep next to it."""

    if not data:
        raise ImageError("empty")
    if len(data) < MIN_BYTES:
        raise ImageError("too_small")
    if len(data) > MAX_BYTES:
        raise ImageError("too_large")
    if not data.startswith(JPEG_SOI) or not data.rstrip(b"\x00").endswith(JPEG_EOI):
        raise ImageError("not_jpeg")
    width, height = dimensions(data)
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        raise ImageError("too_small_resolution")
    return {"width": width, "height": height, "size_bytes": len(data)}


def clamp_brightness(value) -> float | None:
    """Client-computed mean luminance (0..1). A hint for "camera covered", not proof."""

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number:  # NaN
        return None
    return round(min(1.0, max(0.0, number)), 4)


def clamp_face_count(value) -> int | None:
    """On-device face count, when the browser supports the Shape Detection API."""

    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if 0 <= number <= 20 else None


def looks_dark(brightness) -> bool:
    return brightness is not None and brightness < 0.045
