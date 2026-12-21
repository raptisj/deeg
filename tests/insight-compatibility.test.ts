import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { editInput, generatedInsights, insights, tagFields } from "../src/lib/insights";

const revision = randomUUID();
const original = {
  summary: "Sound", context: null, genres: ["soul"], subgenres: ["jazz"],
  moods: [], characteristics: [], instrumentation: [],
};
const tags = Array.from({ length: 12 }, (_, i) => "Legacy " + i);

test.each(tagFields)("read twelve %s, replace only zero through five", field => {
  const personal = { ...original, [field]: tags };
  expect(insights.parse(personal)).toEqual(personal);
  expect(insights.safeParse({ ...personal, [field]: [...tags, "extra"] }).success).toBe(false);
  for (const length of [0, 1, 5, 6, 12]) {
    const changes = { [field]: Array.from({ length }, () => randomUUID()) };
    expect(generatedInsights.safeParse({ ...original, [field]: tags.slice(0, length) }).success).toBe(length <= 5);
    expect(editInput.safeParse({ revision, changes }).success).toBe(length <= 5);
  }
});

test("partial replacements, explicit clears and restore are distinct", () => {
  expect(editInput.parse({ revision, personal: null })).toEqual({ revision, personal: null });
  for (const body of [
    { changes: {} }, { changes: { genres: null } }, { changes: { summary: " " } },
    { changes: { summary: "Text", unknown: [] } }, { changes: { moods: ["bad\u0000tag"] } },
    { changes: { moods: [] }, personal: null }, { changes: { context: null }, preserveGenres: true },
  ]) expect(editInput.safeParse({ revision, ...body }).success).toBe(false);
  expect(editInput.parse({ revision, changes: { moods: [], context: null } })).toEqual({ revision, changes: { moods: [], context: null } });
});

test("only distinct canonical UUIDs are allowed in changed sections", () => {
  const id = randomUUID();
  for (const moods of [["Dreamy"], [id, id], [id, id.toUpperCase()]]) {
    expect(editInput.safeParse({ revision, changes: { moods } }).success).toBe(false);
  }
  expect(editInput.safeParse({ revision, personal: original }).success).toBe(false);
});
