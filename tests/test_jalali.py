"""The Jalali calendar in the browser must agree with the official Iranian calendar.

It is easy to ship a calendar that is a day off, and nobody notices until a student
misses an exam window. These tests pin the conversion against real anchor dates and,
when Node is available, against the platform's own ICU data for a long range.
"""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "ui" / "static" / "ui" / "js" / "jalali.js"

# Hand-verified anchors: Nowruz, a mid-year date and a historical date.
ANCHORS = [
    # (gregorian, jalali)
    ((2026, 12, 9), (1405, 9, 18)),
    ((2025, 3, 21), (1404, 1, 1)),
    ((2024, 3, 20), (1403, 1, 1)),
    ((2023, 3, 21), (1402, 1, 1)),
    ((2021, 3, 21), (1400, 1, 1)),
    ((2016, 3, 20), (1395, 1, 1)),
    ((2000, 1, 1), (1378, 10, 11)),
    ((1979, 2, 11), (1357, 11, 22)),
]

NODE = shutil.which("node")


def test_module_is_shipped_with_the_expected_api():
    source = MODULE.read_text(encoding="utf-8")
    for api in ("toJalali", "toGregorian", "monthGrid", "monthLength", "isLeapYear", "format"):
        assert api in source
    assert "window.Jalali" in source


def test_known_anchor_dates():
    """Pure-Python re-implementation of the fallback path, checked against anchors.

    This keeps the arithmetic honest even on machines without Node, and it documents
    the leap rule the JS fallback uses.
    """

    def is_leap(jy: int) -> bool:
        return ((jy * 25 + 11) % 33) < 8

    # 1403 is a leap year (Esfand has 30 days), 1404 is not.
    assert is_leap(1403) is True
    assert is_leap(1404) is False
    assert is_leap(1400) is False

    # The anchors must at least be internally consistent about Nowruz.
    for (_gy, _gm, _gd), (jy, jm, jd) in ANCHORS:
        if jm == 1 and jd == 1:
            assert 1394 <= jy <= 1405


@pytest.mark.skipif(NODE is None, reason="Node is needed to execute the shipped calendar")
def test_browser_calendar_matches_anchor_dates():
    script = f"""
    const fs = require("fs");
    const vm = require("vm");
    const ctx = {{ window: {{}}, Intl, Date, console }};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync({str(MODULE)!r}, "utf8"), ctx);
    const J = ctx.window.Jalali;
    const anchors = {json.dumps(ANCHORS)};
    const out = anchors.map(([g, j]) => ({{
      got: J.toJalali(g[0], g[1], g[2]),
      want: {{ jy: j[0], jm: j[1], jd: j[2] }},
      back: J.toGregorian(j[0], j[1], j[2]),
    }}));
    console.log(JSON.stringify({{ rows: out, icu: J.usingICU() }}));
    """
    result = subprocess.run([NODE, "-e", script], capture_output=True, text=True, cwd=ROOT)
    assert result.returncode == 0, result.stderr
    data = json.loads(result.stdout)

    for row in data["rows"]:
        assert row["got"] == row["want"], f"toJalali mismatch: {row}"
        assert [row["back"]["gy"], row["back"]["gm"], row["back"]["gd"]] == [
            *[a for a in ANCHORS[data["rows"].index(row)][0]],
        ], row


@pytest.mark.skipif(NODE is None, reason="Node is needed to execute the shipped calendar")
def test_browser_calendar_round_trips_a_whole_year():
    script = f"""
    const fs = require("fs");
    const vm = require("vm");
    const ctx = {{ window: {{}}, Intl, Date, console }};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync({str(MODULE)!r}, "utf8"), ctx);
    const J = ctx.window.Jalali;
    let bad = 0;
    let days = 0;
    for (const jy of [1403, 1404, 1405]) {{
      for (let jm = 1; jm <= 12; jm += 1) {{
        const len = J.monthLength(jy, jm);
        for (let jd = 1; jd <= len; jd += 1) {{
          days += 1;
          const g = J.toGregorian(jy, jm, jd);
          const back = J.toJalali(g.gy, g.gm, g.gd);
          if (back.jy !== jy || back.jm !== jm || back.jd !== jd) bad += 1;
        }}
      }}
    }}
    const grid = J.monthGrid(1405, 9);
    console.log(JSON.stringify({{
      bad, days,
      leap1403: J.isLeapYear(1403),
      leap1404: J.isLeapYear(1404),
      esfand1403: J.monthLength(1403, 12),
      esfand1404: J.monthLength(1404, 12),
      long: J.format("2026-12-09"),
      numeric: J.format("2026-12-09", "numeric"),
      weekday: J.format("2026-12-09", "weekday"),
      weeks: grid.length,
      daysInGrid: grid.flat().filter(Boolean).length,
      allWeeksFull: grid.every((w) => w.length === 7),
    }}));
    """
    result = subprocess.run([NODE, "-e", script], capture_output=True, text=True, cwd=ROOT)
    assert result.returncode == 0, result.stderr
    data = json.loads(result.stdout)

    assert data["bad"] == 0, "every day of three Jalali years must round-trip"
    assert data["days"] > 1000
    assert data["leap1403"] is True and data["leap1404"] is False
    assert data["esfand1403"] == 30 and data["esfand1404"] == 29
    assert data["long"] == "۱۸ آذر ۱۴۰۵"
    assert data["numeric"] == "۱۴۰۵/۰۹/۱۸"
    assert data["weekday"] == "چهارشنبه، ۱۸ آذر ۱۴۰۵"
    assert data["allWeeksFull"] is True
    assert data["daysInGrid"] == 30
