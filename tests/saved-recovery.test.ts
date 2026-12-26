import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { processCover, ready } from "../src/features/scanner/process-cover";
import { updateCover, type SavedCover } from "../src/features/scanner/draft";
import { eligibility, loadOptions } from "../src/features/scanner/scan-options";
import { writeScan } from "../src/features/scanner/submission";
import { ApiError } from "../src/lib/api";

vi.mock("../src/features/scanner/draft", () => ({ updateCover: vi.fn() }));
vi.mock("../src/features/scanner/scan-options", () => ({
  loadOptions: vi.fn(), eligibility: vi.fn(),
}));
vi.mock("../src/features/scanner/submission", () => ({ writeScan: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const choice = { provider: "gemini", expectedBillingMode: "byok" } as const;
const scan = {
  id: randomUUID(), revision: randomUUID(), candidates: [], status: "needs_confirmation",
  retry: "image", error: null, albumId: null, verified: null,
} as const;
const item: SavedCover = {
  owner: randomUUID(), key: randomUUID(), version: randomUUID(), choice, interrupted: false,
  capturedAt: Date.now(), expires: Date.now() + 86400000, scan: { ...scan, candidates: [] },
  thumbnail: new Blob(["preview"], { type: "image/jpeg" }),
};
const run = (cover: SavedCover, action: "check" | "retry") =>
  processCover(cover, { action }, choice, new AbortController().signal, () => false);

test("thumbnail-only and expired entries cannot start an image retry or mark an interruption", async () => {
  for (const entry of [item, { ...item, blob: new Blob(["photo"]), expires: Date.now() - 1 }]) {
    await expect(run(entry, "retry")).rejects.toMatchObject({ code: "INVALID_IMAGE" });
  }
  expect(updateCover).not.toHaveBeenCalled();
  expect(loadOptions).not.toHaveBeenCalled();
  expect(writeScan).not.toHaveBeenCalled();
});

test("a local image rejection after claiming restores the review state", async () => {
  const claimed = { ...item, blob: new Blob(["photo"]), interrupted: true };
  vi.mocked(updateCover).mockResolvedValueOnce(claimed);
  vi.mocked(eligibility).mockReturnValue({ choice, capacity: 1 });
  vi.mocked(writeScan).mockRejectedValue(new ApiError("INVALID_IMAGE", "Missing image"));
  await expect(run({ ...claimed, interrupted: false }, "retry")).rejects.toMatchObject({ code: "INVALID_IMAGE" });
  expect(updateCover).toHaveBeenLastCalledWith(claimed, { interrupted: false, choice });
});

test("lost initial responses recover by key without replaying the upload or reporting a gateway timeout", async () => {
  const interrupted = { ...item, blob: new Blob(["photo"]), thumbnail: undefined, interrupted: true, scan: undefined };
  const fetch = vi.fn().mockResolvedValue(Response.json({ ...scan, status: "completed", retry: null }));
  vi.stubGlobal("fetch", fetch);
  expect(ready({ ...item, interrupted: true })).toBe(false);
  await expect(run(interrupted, "check")).resolves.toMatchObject({ completed: true });
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/scans/recover", expect.objectContaining({
    body: JSON.stringify({ target: { key: item.key } }),
    headers: expect.objectContaining({ "X-Expected-Account": item.owner, "X-Saved-Cover": "1" }),
  }));
  expect(updateCover).toHaveBeenCalledExactlyOnceWith(interrupted, null);
  expect(writeScan).not.toHaveBeenCalled();
});

test("another side uses the existing revision without replacing the stored cover or extending expiry", async () => {
  const side = new Blob(["back"], { type: "image/jpeg" });
  const claimed = { ...item, interrupted: true };
  vi.mocked(updateCover).mockResolvedValueOnce(claimed);
  vi.mocked(eligibility).mockReturnValue({ choice, capacity: 1 });
  vi.mocked(writeScan).mockResolvedValueOnce({ ...scan, candidates: [], revision: randomUUID() });
  await processCover(item, { action: "retry", side }, choice, new AbortController().signal, () => false);
  expect(writeScan).toHaveBeenCalledTimes(1);
  const [, owner, sent, previous] = vi.mocked(writeScan).mock.calls[0];
  expect(owner).toBe(item.owner);
  expect(sent?.blob).toBe(side);
  expect(previous?.revision).toBe(item.scan?.revision);
  for (const [, patch] of vi.mocked(updateCover).mock.calls) {
    expect(patch?.blob).toBeUndefined();
    expect(patch?.expires).toBeUndefined();
    expect(patch?.capturedAt).toBeUndefined();
  }
});

test("another side respects the original billing choice, remaining scans and expiry", async () => {
  const side = new Blob(["back"], { type: "image/jpeg" });
  const submit = (cover: SavedCover) =>
    processCover(cover, { action: "retry", side }, choice, new AbortController().signal, () => false);
  vi.mocked(eligibility).mockReturnValueOnce({ choice: { ...choice, expectedBillingMode: "hosted" }, capacity: 1 })
    .mockReturnValueOnce({ choice, capacity: 0 });
  await expect(submit(item)).rejects.toMatchObject({ code: "CHANGED" });
  await expect(submit(item)).rejects.toMatchObject({ code: "LIMIT" });
  await expect(submit({ ...item, expires: Date.now() - 1 })).rejects.toMatchObject({ code: "INVALID_IMAGE" });
  expect(updateCover).not.toHaveBeenCalled();
  expect(writeScan).not.toHaveBeenCalled();
});
