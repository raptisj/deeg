import { expect, test } from "vitest";
import sharp from "sharp";
import { readImage } from "../src/server/scanner/upload";
import { scanLimits } from "../src/server/scanner/limits";

const limits = scanLimits({ NODE_ENV: "development" })!;
const deadline = () => Date.now() + 30000;
function source() {
  return sharp({ create: { width: 64, height: 32, channels: 3, background: "red" } });
}

function upload(bytes: Buffer, type = "image/jpeg", extra = false) {
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(bytes)], { type }), "image.jpg");
  if (extra) form.set("userId", "other");
  return new Request("http://localhost", { method: "POST", body: form });
}

test("development has bounded defaults and production requires explicit limits", () => {
  expect(limits).toEqual({ bytes: 5242880, pixels: 16000000, edge: 1600, timeout: 30000 });
  expect(scanLimits({ NODE_ENV: "production" })).toBeUndefined();
  expect(scanLimits({ NODE_ENV: "development", SCAN_MAX_BYTES: "-1" })).toBeUndefined();
});

test.each(["jpeg", "png", "webp"] as const)("re-encodes a %s in memory, bounds edges and strips metadata", async (format) => {
  const input = await source().withMetadata({ orientation: 6 }).toFormat(format).toBuffer();
  const result = await readImage(upload(input, "image/" + format), { ...limits, edge: 16 }, deadline());
  const meta = await sharp(result.bytes).metadata();
  expect(meta.format).toBe("jpeg");
  expect(Math.max(meta.width, meta.height)).toBe(16);
  expect(meta.exif).toBeUndefined();
  expect(meta.orientation).toBeUndefined();
  expect(meta.icc).toBeUndefined();
});

test("rejects fake formats, mismatched MIME types, truncated images and extra fields", async () => {
  const valid = await source().jpeg().toBuffer();
  for (const request of [upload(Buffer.from("<svg/>")), upload(valid, "image/png"), upload(valid.subarray(0, 100))]) {
    await expect(readImage(request, limits, deadline())).rejects.toMatchObject({ status: 400 });
  }
  await expect(readImage(upload(valid, "image/jpeg", true), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("enforces byte, pixel and streaming bounds without trusting request headers", async () => {
  const bytes = await source().jpeg().toBuffer();
  await expect(readImage(upload(bytes), { ...limits, bytes: 50 }, deadline())).rejects.toMatchObject({ status: 413 });
  await expect(readImage(upload(bytes), { ...limits, pixels: 100 }, deadline())).rejects.toMatchObject({ status: 413 });
  const oversized = upload(Buffer.alloc(17000));
  oversized.headers.set("content-length", "1");
  await expect(readImage(oversized, { ...limits, bytes: 50 }, deadline())).rejects.toMatchObject({ status: 413 });
});

test("expired processing deadline fails before passing data to recognition", async () => {
  await expect(readImage(upload(await source().jpeg().toBuffer()), limits, 0)).rejects.toMatchObject({ status: 504 });
});

test("only new scans accept a single optional shop UUID", async () => {
  const { readCover } = await import("../src/server/scanner/upload");
  const valid = await source().jpeg().toBuffer();
  const form = await upload(valid).formData();
  const start = () => new Request("http://localhost", { method: "POST", body: form });
  const id = crypto.randomUUID();
  form.set("shopId", id);
  expect((await readCover(start(), limits, deadline())).shopId).toBe(id);
  await expect(readImage(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
  form.append("shopId", id);
  await expect(readCover(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
  form.set("shopId", "bad");
  await expect(readCover(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("capture timestamps are unique UTC values on creation only and bounded by server receipt", async () => {
  const { readCover, captureTime } = await import("../src/server/scanner/upload");
  const form = await upload(await source().jpeg().toBuffer()).formData();
  const start = () => new Request("http://localhost", { method: "POST", body: form });
  const now = Date.now();
  const value = new Date(now - 86400000).toISOString();
  form.set("capturedAt", value);
  expect((await readCover(start(), limits, deadline())).capturedAt).toBe(value);
  expect(captureTime(value, now)?.toISOString()).toBe(value);
  expect(captureTime(undefined, now)).toBeUndefined();
  expect(captureTime(value, now + 3600000)).toBeUndefined();
  expect(captureTime(new Date(now + 3600000).toISOString(), now)).toBeUndefined();
  await expect(readImage(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
  form.append("capturedAt", value);
  await expect(readCover(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
  form.set("capturedAt", "yesterday");
  await expect(readCover(start(), limits, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
});
