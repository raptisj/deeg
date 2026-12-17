import { expect, test } from "vitest";
import { formatLibraryTime } from "../src/features/discovery/library-time";

const now = new Date(2026, 11, 17, 15, 30);

test.each([
  [0, "just now"],
  [59, "just now"],
  [60, "1 minute ago"],
  [3599, "59 minutes ago"],
  [3600, "1 hour ago"],
  [18000, "5 hours ago"],
])("formats a timestamp from %i seconds ago", (seconds, label) => {
  expect(formatLibraryTime(new Date(now.getTime() - seconds * 1000), now)).toBe(label);
});

test("uses local time after midnight, including across years", () => {
  const timestamp = new Date(2026, 11, 31, 21, 0, 34);
  expect(formatLibraryTime(timestamp, new Date(2027, 0, 1, 1))).toBe("yesterday at 9:00 pm");
});

test("restores the original local timestamp at 24 hours", () => {
  const timestamp = new Date(2026, 11, 16, 15, 30);
  expect(formatLibraryTime(timestamp, now)).toBe(timestamp.toLocaleString());
  expect(formatLibraryTime(timestamp, new Date(2026, 11, 19))).toBe(timestamp.toLocaleString());
});

test("related discoveries show relative times until the date-only cutoff", () => {
  const saved = new Date(2026, 11, 16, 21);
  expect(formatLibraryTime(saved, now, "date")).toBe("yesterday at 9:00 pm");
  expect(formatLibraryTime(saved, new Date(2026, 11, 17, 21), "date")).toBe(
    saved.toLocaleDateString(),
  );
});
