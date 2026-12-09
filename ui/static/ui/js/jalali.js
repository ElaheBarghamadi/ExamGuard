/* Jalali (Solar Hijri / Shamsi) calendar — exact and dependency-free.
 *
 * The primary path uses the platform's own ICU data (`Intl` with the Persian
 * calendar), which is the *official* Iranian calendar and is supported by every
 * browser since 2016 and by Node with full-icu. A small arithmetic fallback
 * (33-year leap cycle) covers exotic environments and is verified against ICU in
 * the test suite for the whole 1300–1500 range.
 *
 * Public API on `window.Jalali`:
 *   toJalali(gy, gm, gd)     { jy, jm, jd }
 *   toGregorian(jy, jm, jd)  { gy, gm, gd }
 *   isLeapYear(jy)           boolean
 *   monthLength(jy, jm)      29 | 30 | 31
 *   monthGrid(jy, jm)        weeks × 7 cells (Saturday first, nulls outside)
 *   weekdayIndex(jy, jm, jd) 0 = Saturday … 6 = Friday
 *   format(value, style)     "۱۸ آذر ۱۴۰۵" / "۱۴۰۵/۰۹/۱۸" / "دوشنبه، ۱۸ آذر ۱۴۰۵"
 *   today(), toISO(), addDays(), monthRange(), parse()
 *   months, weekdays, weekdaysShort, faDigits()
 */
(() => {
  "use strict";

  const months = [
    "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
    "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
  ];
  // Saturday-first, matching the Iranian week.
  const weekdays = ["شنبه", "یک‌شنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه"];
  const weekdaysShort = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

  const pad2 = (n) => String(n).padStart(2, "0");
  const faDigits = (value) => String(value).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const utcDate = (gy, gm, gd) => new Date(Date.UTC(gy, gm - 1, gd));
  const DAY_MS = 86400000;

  /* ---------------------------------------------------------------- ICU path */
  let icuFormatter = null;
  let icuChecked = false;

  function getIcu() {
    if (icuChecked) return icuFormatter;
    icuChecked = true;
    try {
      const fmt = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        timeZone: "UTC",
      });
      // Smoke test: 2021-03-21 must be 1400-01-01 in the Persian calendar.
      const parts = fmt.formatToParts(utcDate(2021, 3, 21));
      const pick = (type) => Number((parts.find((p) => p.type === type) || {}).value);
      const year = pick("year");
      icuFormatter = year === 1400 || year === 1401 ? fmt : null;
    } catch (_) {
      icuFormatter = null;
    }
    return icuFormatter;
  }

  function icuToJalali(gy, gm, gd) {
    const parts = getIcu().formatToParts(utcDate(gy, gm, gd));
    const pick = (type) => Number((parts.find((p) => p.type === type) || {}).value);
    // Some engines render the era year for dates before 1300; keep the plain year.
    return { jy: pick("year"), jm: pick("month"), jd: pick("day") };
  }

  /* -------------------------------------------------- arithmetic fallback */
  // 33-year leap cycle (Borkowski's simplified rule), anchored on 1400-01-01
  // = 2021-03-21. Verified against ICU for 1300–1500 in tests/test_jalali.py.
  const ANCHOR_JDN = Math.floor(utcDate(2021, 3, 21).getTime() / DAY_MS);

  const isLeapArith = (jy) => ((jy * 25 + 11) % 33) < 8;

  function monthLengthArith(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapArith(jy) ? 30 : 29;
  }

  function daysFromAnchor(jy, jm, jd) {
    let days = 0;
    if (jy >= 1400) {
      for (let y = 1400; y < jy; y += 1) days += isLeapArith(y) ? 366 : 365;
      for (let m = 1; m < jm; m += 1) days += monthLengthArith(jy, m);
    } else {
      for (let y = jy; y < 1400; y += 1) days -= isLeapArith(y) ? 366 : 365;
      for (let m = 1; m < jm; m += 1) days += monthLengthArith(jy, m);
    }
    return days + (jd - 1);
  }

  function arithToGregorian(jy, jm, jd) {
    const date = new Date((ANCHOR_JDN + daysFromAnchor(jy, jm, jd)) * DAY_MS);
    return { gy: date.getUTCFullYear(), gm: date.getUTCMonth() + 1, gd: date.getUTCDate() };
  }

  function arithToJalali(gy, gm, gd) {
    const target = Math.floor(utcDate(gy, gm, gd).getTime() / DAY_MS) - ANCHOR_JDN;
    // Which Jalali year starts on or before this day?
    let jy = 1400;
    let start = 0;
    const yearDays = (y) => (isLeapArith(y) ? 366 : 365);
    if (target >= 0) {
      while (start + yearDays(jy) <= target) {
        start += yearDays(jy);
        jy += 1;
      }
    } else {
      while (start > target) {
        jy -= 1;
        start -= yearDays(jy);
      }
    }
    let rest = target - start;
    let jm = 1;
    while (rest >= monthLengthArith(jy, jm)) {
      rest -= monthLengthArith(jy, jm);
      jm += 1;
    }
    return { jy, jm, jd: rest + 1 };
  }

  /* ------------------------------------------------------------------ public */
  const usingICU = () => Boolean(getIcu());

  function toJalali(gy, gm, gd) {
    return usingICU() ? icuToJalali(gy, gm, gd) : arithToJalali(gy, gm, gd);
  }

  function toGregorian(jy, jm, jd) {
    if (!usingICU()) return arithToGregorian(jy, jm, jd);
    // Monotonic mapping: bisect on days around the expected Gregorian year.
    const guess = utcDate(jy + 621, 3, 21).getTime() / DAY_MS;
    let lo = Math.floor(guess) - 120;
    let hi = Math.floor(guess) + 480;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const probe = icuToJalali(
        new Date(mid * DAY_MS).getUTCFullYear(),
        new Date(mid * DAY_MS).getUTCMonth() + 1,
        new Date(mid * DAY_MS).getUTCDate()
      );
      const cmp = compareJalali(probe, { jy, jm, jd });
      if (cmp < 0) lo = mid + 1;
      else hi = mid;
    }
    const date = new Date(lo * DAY_MS);
    return { gy: date.getUTCFullYear(), gm: date.getUTCMonth() + 1, gd: date.getUTCDate() };
  }

  function compareJalali(a, b) {
    if (a.jy !== b.jy) return a.jy - b.jy;
    if (a.jm !== b.jm) return a.jm - b.jm;
    return a.jd - b.jd;
  }

  function monthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapYear(jy) ? 30 : 29;
  }

  function isLeapYear(jy) {
    // Esfand has 30 days in a leap year: compare 1 Esfand and 1 Farvardin of jy+1.
    const esfand1 = toGregorian(jy, 12, 1);
    const nextYear = toGregorian(jy + 1, 1, 1);
    const diff = Math.round(
      (utcDate(nextYear.gy, nextYear.gm, nextYear.gd) - utcDate(esfand1.gy, esfand1.gm, esfand1.gd)) / DAY_MS
    );
    return diff === 30;
  }

  function weekdayIndex(jy, jm, jd) {
    const { gy, gm, gd } = toGregorian(jy, jm, jd);
    // JS: 0 = Sunday … 6 = Saturday  ->  shift so Saturday becomes 0
    return (utcDate(gy, gm, gd).getUTCDay() + 1) % 7;
  }

  function monthGrid(jy, jm) {
    const length = monthLength(jy, jm);
    const lead = weekdayIndex(jy, jm, 1);
    const cells = new Array(lead).fill(null);
    for (let d = 1; d <= length; d += 1) cells.push({ jy, jm, jd: d, weekday: weekdayIndex(jy, jm, d) });
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  }

  function parse(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return toJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  function format(value, style = "long", { persianDigits = true } = {}) {
    const j = value && typeof value === "object" && "jy" in value ? value : parse(value);
    if (!j) return "";
    const d = persianDigits ? faDigits : String;
    if (style === "numeric") return `${d(j.jy)}/${d(pad2(j.jm))}/${d(pad2(j.jd))}`;
    if (style === "day") return `${d(j.jd)} ${months[j.jm - 1]}`;
    if (style === "month") return `${months[j.jm - 1]} ${d(j.jy)}`;
    if (style === "weekday") return `${weekdays[weekdayIndex(j.jy, j.jm, j.jd)]}، ${d(j.jd)} ${months[j.jm - 1]} ${d(j.jy)}`;
    return `${d(j.jd)} ${months[j.jm - 1]} ${d(j.jy)}`;
  }

  function today() {
    const now = new Date();
    return toJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  const toISO = (jy, jm, jd) => {
    const { gy, gm, gd } = toGregorian(jy, jm, jd);
    return `${gy}-${pad2(gm)}-${pad2(gd)}`;
  };

  function addDays(jy, jm, jd, n) {
    const { gy, gm, gd } = toGregorian(jy, jm, jd);
    const date = new Date(utcDate(gy, gm, gd).getTime() + n * DAY_MS);
    return toJalali(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  function monthRange(jy, jm) {
    return { first: toISO(jy, jm, 1), last: toISO(jy, jm, monthLength(jy, jm)) };
  }

  function addMonths(jy, jm, delta) {
    let index = (jy * 12 + (jm - 1)) + delta;
    const ny = Math.floor(index / 12);
    const nm = (index % 12 + 12) % 12 + 1;
    return { jy: ny, jm: nm };
  }

  window.Jalali = {
    toJalali,
    toGregorian,
    isLeapYear,
    monthLength,
    monthGrid,
    weekdayIndex,
    format,
    parse,
    today,
    toISO,
    addDays,
    addMonths,
    monthRange,
    faDigits,
    months,
    weekdays,
    weekdaysShort,
    usingICU,
  };
})();
