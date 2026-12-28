import { expect, test } from "vitest";
import { retryCandidate, scanProblem, scanView } from "../src/lib/scans";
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

test("a metadata retry targets only the failed match, including in restored scans", () => {
  const candidates = ["First", "Second"].map(title => ({
    title, artist: "Example", musicbrainzId: crypto.randomUUID(), firstReleaseDate: "2020",
  }));
  const scan = scanView.parse({
    id: crypto.randomUUID(), revision: crypto.randomUUID(), status: "failed",
    candidates, retry: "metadata", retryCandidateId: candidates[1].musicbrainzId,
    albumId: null, verified: null, error: null,
  });
  expect(retryCandidate(scan)).toEqual(candidates[1]);
  const legacy = { ...scan, retryCandidateId: undefined };
  expect(retryCandidate(legacy)).toBeUndefined();
  expect(retryCandidate({ ...legacy, candidates: [candidates[0]] })).toEqual(candidates[0]);
  expect(retryCandidate({ ...scan, retry: "image" })).toBeUndefined();
});
