import "server-only";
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
import { view, type Attempt } from "../repositories/scans";
import { failure, ScanError } from "./errors";
import { readCover, readImage, readJson } from "./upload";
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

export async function scanRoute(request: Request, action: "start" | "read" | "confirm" | "retry", rawId?: string) {
  const requestId = randomUUID();
  const headers = { "Cache-Control": "private, no-store", "X-Request-Id": requestId };
  try {
    const session = await getAppSession(request.headers);
    if (!session) throw new ScanError("UNAUTHORIZED");
    if (action !== "read") {
      if (request.headers.get("origin") !== process.env.BETTER_AUTH_URL) throw new ScanError("ORIGIN");
      throttle(session.user.id);
    }
    const owner = session.user;
    const db = getDb();
    const config = readAIConfig(process.env);
    const service = scanService(db, owner, aiService(db, owner, config), getMetadata(), (group) => {
      after(async () => { await albumArtwork(db, group); });
    }, requestId);
    async function withArtwork(row: Attempt) {
      const result = view(row);
      const artwork = result.status === "needs_confirmation" ? await candidateArtwork(db, result.candidates) : undefined;
      return { ...result, candidateArtwork: artwork };
    }
    if (action === "read") return Response.json(await withArtwork(await service.read(uuid(rawId))), { headers });
    const limits = scanLimits(process.env);
    if (!limits) throw new ScanError("DISABLED");
    const deadline = Date.now() + limits.timeout;
    let status = 200;
    let row: Attempt;
    const provider = request.headers.get("X-Scan-Provider");
    const expectedBillingMode = request.headers.get("X-Expected-Billing-Mode");
    const choice = scanChoice.optional().safeParse(provider === null && expectedBillingMode === null
      ? undefined : { provider, expectedBillingMode });
    if (!choice.success || (choice.data && action !== "start")) throw new ScanError("INVALID_INPUT");
    if (action === "start") {
      const key = uuid(request.headers.get("Idempotency-Key"));
      const { image, shopId } = await readCover(request, limits, deadline);
      try {
        const result = await service.start(key, image, deadline, choice.data, shopId);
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
        const image = request.body && request.headers.get("content-length") !== "0"
          ? await readImage(request, limits, deadline) : undefined;
        try {
          row = await service.retry(id, revision, deadline, image);
        } finally {
          image?.bytes.fill(0);
        }
      }
    }
    const result = await withArtwork(row);
    if (row.failure) return Response.json({ ...result, requestId }, { status: row.failure.status, headers });
    return Response.json(result, { status, headers });
  } catch (error) {
    const safe = failure(error);
    return Response.json({ error: safe.error, requestId }, { status: safe.status, headers });
  }
}
