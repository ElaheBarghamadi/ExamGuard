import { formatDuration, fromLocalInput, toLocalInput } from "../utils/format";

test("formats countdown with Persian digits", () => {
  expect(formatDuration(300)).toBe("۰۵:۰۰");
  expect(formatDuration(3725)).toBe("۰۱:۰۲:۰۵");
  expect(formatDuration(-5)).toBe("۰۰:۰۰");
});

test("datetime-local round trip keeps the instant", () => {
  const iso = "2026-12-05T10:30:00.000Z";
  expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  expect(fromLocalInput("")).toBeNull();
});
