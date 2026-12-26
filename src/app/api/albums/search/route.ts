import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import { candidateArtwork } from "@/server/services/artwork";
import { getAppSession } from "@/lib/auth";
import { MetadataError } from "@/server/metadata/contracts";
import type { SearchMetrics } from "@/server/metadata/musicbrainz";
import { getMetadata } from "@/server/services/metadata";

export const runtime = "nodejs";

async function within<T>(deadline: number, run: () => Promise<T>) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new MetadataError("TIMEOUT");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new MetadataError("TIMEOUT")), remaining);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  const requestId = randomUUID();
  const headers = { "Cache-Control": "private, no-store", "X-Request-Id": requestId };
  const started = Date.now();
  const deadline = started + 12000;
  const metrics: SearchMetrics = { cache: "miss", queueMs: 0, providerMs: 0, retries: 0 };
  const params = new URL(request.url).searchParams;
  const mode = !params.has("q") ? "structured"
    : request.headers.get("X-Cover-Search") === "title" ? "title" : "text";
  let status = 200;
  let errorCode: string | undefined;
  let matchCount: number | undefined;
  let sessionEnd: number | undefined;
  let artworkStart: number | undefined;
  try {
    const session = await within(deadline, () => getAppSession(request.headers));
    sessionEnd = Date.now();
    if (!session) throw new MetadataError("UNAUTHORIZED");
    if (new Set(params.keys()).size !== params.size) throw new MetadataError("INVALID_INPUT");
    const candidates = await within(deadline, () => getMetadata().search(
      session.user, Object.fromEntries(params), { requestId, deadline, metrics },
    ));
    matchCount = candidates.length;
    artworkStart = Date.now();
    const artwork = deadline - artworkStart > 500 && matchCount
      ? await within(artworkStart + 500, () => candidateArtwork(getDb(), candidates)).catch(() => undefined)
      : undefined;
    return Response.json({ candidates, candidateArtwork: artwork }, { headers });
  } catch (error) {
    const failure = error instanceof MetadataError ? error : new MetadataError("UNAVAILABLE");
    const { code, message, retryable } = failure;
    errorCode = code;
    status = failure.status;
    return Response.json({ error: { code, message, retryable }, requestId }, { status, headers });
  } finally {
    const end = Date.now();
    console.info(JSON.stringify({
      event: "album_search", requestId, mode, status, errorCode, matchCount, ...metrics,
      sessionMs: (sessionEnd ?? end) - started, artworkMs: artworkStart ? end - artworkStart : 0,
      elapsedMs: end - started,
    }));
  }
}
