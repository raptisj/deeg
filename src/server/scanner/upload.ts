import "server-only";
import sharp from "sharp";
import { z } from "zod";
import type { ImageInput } from "../ai/contracts";
import { ScanError } from "./errors";
import type { ScanLimits } from "./limits";

async function readBytes(request: Request, max: number, deadline: number) {
  const size = request.headers.get("content-length");
  if (size && Number(size) > max) throw new ScanError("TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new ScanError("INVALID_INPUT");
  const chunks: Uint8Array[] = [];
  let length = 0;
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => {});
  }, Math.max(0, deadline - Date.now()));
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (expired || Date.now() >= deadline) throw new ScanError("TIMEOUT");
      if (done) break;
      length += value.length;
      if (length > max) {
        void reader.cancel().catch(() => {});
        throw new ScanError("TOO_LARGE");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function readJson(request: Request, deadline: number): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new ScanError("INVALID_INPUT");
  const body = await readBytes(request, 4096, deadline);
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new ScanError("INVALID_INPUT");
  }
}

function signature(buffer: Buffer) {
  if (buffer.subarray(0, 3).toString("hex") === "ffd8ff") return "jpeg";
  if (buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (buffer.toString("latin1", 0, 4) === "RIFF" && buffer.toString("latin1", 8, 12) === "WEBP") return "webp";
  throw new ScanError("INVALID_IMAGE");
}

export async function readImage(request: Request, limits: ScanLimits, deadline: number): Promise<ImageInput> {
  return (await readCover(request, limits, deadline, false)).image;
}

export async function readCover(request: Request, limits: ScanLimits, deadline: number, creation = true) {
  const type = request.headers.get("content-type");
  if (!type || !/^multipart\/form-data\s*;/i.test(type)) throw new ScanError("INVALID_INPUT");
  // Bound the entire stream even without Content-Length, before parsing multipart.
  const body = await readBytes(request, limits.bytes + 16384, deadline);
  let input: Buffer | undefined;
  try {
    const form = await new Response(new Uint8Array(body), { headers: { "Content-Type": type } }).formData();
    const file = z.file().safeParse(form.get("image")).data;
    const shopId = creation ? z.uuid().safeParse(form.get("shopId")).data : undefined;
    const capturedAt = creation ? z.iso.datetime().safeParse(form.get("capturedAt")).data : undefined;
    if (!file || Array.from(form.keys()).length !== 1 + Number(!!shopId) + Number(!!capturedAt))
      throw new ScanError("INVALID_INPUT");
    if (file.size > limits.bytes) throw new ScanError("TOO_LARGE");
    input = Buffer.from(await file.arrayBuffer());
    const format = signature(input);
    if (file.type !== "image/" + format) throw new ScanError("INVALID_IMAGE");
    const pipeline = sharp(input, { limitInputPixels: limits.pixels, failOn: "warning" });
    const meta = await pipeline.metadata();
    if (meta.format !== format || (meta.pages ?? 1) !== 1 || !meta.width || !meta.height) {
      throw new ScanError("INVALID_IMAGE");
    }
    if (meta.width * meta.height > limits.pixels) throw new ScanError("TOO_LARGE");
    if (deadline <= Date.now()) throw new ScanError("TIMEOUT");
    // Full decode and fresh JPEG encoding strip EXIF, location and other metadata.
    const bytes = await pipeline.autoOrient().resize({
      width: limits.edge, height: limits.edge, fit: "inside", withoutEnlargement: true,
    }).flatten({ background: "white" }).jpeg({ quality: 85 })
      .timeout({ seconds: Math.ceil((deadline - Date.now()) / 1000) }).toBuffer();
    if (bytes.length > limits.bytes) throw new ScanError("TOO_LARGE");
    if (deadline <= Date.now()) throw new ScanError("TIMEOUT");
    return { image: { mimeType: "image/jpeg" as const, bytes }, shopId, capturedAt };
  } catch (error) {
    if (error instanceof ScanError) throw error;
    if (deadline <= Date.now()) throw new ScanError("TIMEOUT");
    if (error instanceof Error && error.message.includes("pixel limit")) throw new ScanError("TOO_LARGE");
    throw new ScanError("INVALID_IMAGE");
  } finally {
    body.fill(0);
    input?.fill(0);
  }
}

// Only the display timeline accepts device time. All deadlines use server time.
export function captureTime(value: string | undefined, received: number) {
  if (!value) return;
  const time = Date.parse(value);
  const tolerance = 5 * 60_000;
  if (time >= received - 86_400_000 - tolerance && time <= received + tolerance)
    return new Date(time);
}
