import { expect, test } from "vitest";
import { scanProblem } from "../src/lib/scans";
import { AIError } from "../src/server/ai/errors";
import { failure } from "../src/server/scanner/errors";

test.each([
  ["INVALID_RESPONSE", "We couldn’t read the recognition result. Try again."],
  ["TIMEOUT", "Cover recognition timed out. Try again."],
  ["UNAVAILABLE", "Cover recognition is temporarily unavailable. Try again later."],
] as const)("new and restored scans omit provider names for %s", (code, message) => {
  const { error } = failure(new AIError(code));
  expect(error).toMatchObject({ code: "AI_" + code, message });
  for (const name of ["OpenAI", "Gemini"]) {
    expect(scanProblem.parse({ ...error, message: "Old message from " + name })).toEqual(error);
  }
});
