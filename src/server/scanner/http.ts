import "server-only";
import { z } from "zod";
import { after } from "next/server";
import { albumArtwork, candidateArtwork } from "../services/artwork";
import { randomUUID } from "node:crypto";
import { getAppSession } from "../../lib/auth";
import { getDb } from "../../db";
import { scanChoice, scanId } from "../../lib/scans";
import { readAIConfig } from "../ai/config";
import { aiService } from "../services/ai";
import { getMetadata } from "../services/metadata";
import { scanService } from "../services/scans";
import { readScanFeedback } from "../repositories/digs";
import { view, type Attempt } from "../repositories/scans";
import { failure, ScanError } from "./errors";
import { captureTime, readCover, readImage, readJson } from "./upload";
import { scanLimits } from "./limits";

const instance = globalThis as typeof globalThis & { deegScanAttempts?: Map<string, number[]> };
const attempts = instance.deegScanAttempts ??= new Map<string, number[]>();
function throttle(owner: string) {
  const cutoff = Date.now() - 60000;
  for (const [id, times] of attempts) {
    if (times.at(-1)! <= cutoff) attempts.delete(id);
  }
  const recent = (attempts.get(owner) ?? []).filter((t) => t > cutoff);
  if (recent.length >= 10) throw new ScanError("RATE_LIMIT");
  attempts.set(owner, [...recent, Date.now()]);
}

function uuid(value: unknown) {
  const result = scanId.safeParse(value);
  if (!result.success) throw new ScanError("INVALID_INPUT");
  return result.data;
}

const gatewayRecovery = z.strictObject({
  status: z.union([z.literal(408), z.literal(504)]),
  target: z.union([z.strictObject({ key: scanId }), z.strictObject({ id: scanId })]),
});

const recovery = z.union([
  gatewayRecovery,
  z.strictObject({ target: z.strictObject({ key: scanId }) }),
]);

export async function scanRoute(request: Request, action: "start" | "recover" | "read" | "confirm" | "retry", rawId?: string) {
  const requestId = randomUUID();
  const started = Date.now();
  let stage = "request";
  function log(outcome: string, httpStatus?: number, errorCode?: string) {
    console.info(JSON.stringify({
      event: "scan_request", requestId, action, stage, outcome, httpStatus, errorCode,
      elapsedMs: Date.now() - started,
    }));
  }
  const headers = { "Cache-Control": "private, no-store", "X-Request-Id": requestId };
  try {
    const session = await getAppSession(request.headers);
    const expected = request.headers.get("X-Expected-Account");
    if (!session || (expected !== null && expected !== session.user.id)) throw new ScanError("UNAUTHORIZED");
    if (action !== "read") {
      if (request.headers.get("origin") !== process.env.BETTER_AUTH_URL) throw new ScanError("ORIGIN");
      throttle(session.user.id);
    }
    const { id: userId, email } = session.user;
    const owner = { id: userId, email };
    const db = getDb();
    const config = readAIConfig(process.env);
    const savedCover = request.headers.get("X-Saved-Cover") === "1";
    const service = scanService(db, owner, aiService(db, owner, config), getMetadata(), (group) => {
      after(async () => { await albumArtwork(db, group); });
    }, requestId, savedCover);
    async function scanResponse(row: Attempt) {
      const result = view(row, savedCover);
      if (result.status === "completed") {
        // A missing hint must never turn a committed scan into a failed request.
        try {
          result.feedback = await readScanFeedback(db, owner, row.id);
        } catch {
          console.warn(JSON.stringify({ event: "scan_feedback_unavailable", requestId }));
        }
        return result;
      }
      const artwork = result.status === "needs_confirmation" ? await candidateArtwork(db, [...result.candidates, ...(result.alternatives ?? [])]) : undefined;
      return { ...result, candidateArtwork: artwork };
    }
    if (action === "read") return Response.json(await scanResponse(await service.read(uuid(rawId))), { headers });
    const limits = scanLimits(process.env);
    if (!limits) throw new ScanError("DISABLED");
    const deadline = Date.now() + limits.timeout;
    if (action === "recover") {
      const input = recovery.safeParse(await readJson(request, deadline));
      if (!input.success) throw new ScanError("INVALID_INPUT");
      // A browser-observed status is a hint, not proof of where the timeout occurred.
      if ("status" in input.data) {
        stage = "gateway";
        log("client_reported", input.data.status);
      }
      stage = "recovery";
      const { target } = input.data;
      const saved = "key" in target ? await service.readByKey(target.key) : await service.read(target.id);
      log(saved.status, 200, saved.failure?.error.code);
      return Response.json(await scanResponse(saved), { headers });
    }
    let status = 200;
    let row: Attempt;
    const provider = request.headers.get("X-Scan-Provider");
    const expectedBillingMode = request.headers.get("X-Expected-Billing-Mode");
    const choice = scanChoice.optional().safeParse(provider === null && expectedBillingMode === null
      ? undefined : { provider, expectedBillingMode });
    if (!choice.success || (choice.data && action !== "start")) throw new ScanError("INVALID_INPUT");
    if (action === "start") {
      const key = uuid(request.headers.get("Idempotency-Key"));
      stage = "upload";
      const { image, shopId, capturedAt } = await readCover(request, limits, deadline);
      try {
        log("succeeded");
        stage = "processing";
        const result = await service.start(key, image, deadline, choice.data, shopId, captureTime(capturedAt, started));
        row = result.row;
        if (result.created) status = 201;
      } finally {
        image.bytes.fill(0);
      }
    } else {
      const id = uuid(rawId);
      if (action === "confirm") {
        row = await service.confirm(id, await readJson(request, deadline), deadline);
      } else {
        const revision = uuid(request.headers.get("Idempotency-Key"));
        const uploading = request.body && request.headers.get("content-length") !== "0";
        if (uploading) stage = "upload";
        const image = uploading
          ? await readImage(request, limits, deadline) : undefined;
        try {
          if (image) log("succeeded");
          stage = "processing";
          row = await service.retry(id, revision, deadline, image);
        } finally {
          image?.bytes.fill(0);
        }
      }
    }
    stage = "response";
    const result = await scanResponse(row);
    log(row.status, row.failure?.status ?? status, row.failure?.error.code);
    if (row.failure) return Response.json({ ...result, requestId }, { status: row.failure.status, headers });
    return Response.json(result, { status, headers });
  } catch (error) {
    const safe = failure(error);
    log("failed", safe.status, safe.error.code);
    return Response.json({ error: safe.error, requestId }, { status: safe.status, headers });
  }
}
