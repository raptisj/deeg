import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { mbid, MetadataError, releaseGroup, searchInput, searchResult, type SearchInput } from "./contracts";
import { parseGenres } from "./genres";
import { parseRelease, reference } from "./credits";
import { candidate, text, type Candidate } from "../../lib/metadata";
import { sharedThrottle } from "./throttle";

const endpoint = "https://musicbrainz.org/ws/2/release-group/";
export const musicBrainzAgent = z.string().max(256).regex(/^[\w.-]+\/[\w.-]+ +\( *(?:https?:\/\/[^\s()]+|[^\s()@]+@[^\s()@]+\.[^\s()@]+) *\)$/)
  .regex(/^[ -~]+$/);

function literal(value: string) {
  return '"' + value.replace(/[+\-&|!(){}\[\]^"~*?:\\/]/g, "\\$&") + '"';
}

function query(input: SearchInput) {
  if ("artist" in input) return "artist:" + literal(input.artist) + " AND releasegroup:" + literal(input.title);
  // Free text may contain both artist and title. Keep all terms literal.
  return input.q.split(/\s+/).map((token) => {
    const value = literal(token);
    return "(artist:" + value + " OR releasegroup:" + value + ")";
  }).join(" AND ");
}

async function json(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new MetadataError("INVALID_RESPONSE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1024 * 1024) {
      await reader.cancel();
      throw new MetadataError("INVALID_RESPONSE");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new MetadataError("INVALID_RESPONSE");
  }
}

const temporary = new Set([429, 502, 503, 504]);
export type SearchMetrics = {
  cache: "miss" | "hit" | "shared";
  queueMs: number;
  providerMs: number;
  retries: number;
};
export type ScanTrace = { requestId: string; deadline: number; metrics?: SearchMetrics };
type CreditTrace = {
  requestId: string;
  stage: "browse" | "release";
  attempt: number;
  httpStatus?: number;
  deadline: number;
};

function report(trace: CreditTrace, outcome: "retry" | "failed" | "complete" | "empty" | "ambiguous",
  error?: unknown, delayMs?: number) {
  const { requestId, stage, attempt, httpStatus } = trace;
  // Validation messages and arbitrary record keys can contain provider data.
  const issue = error instanceof z.ZodError ? error.issues[0] : undefined;
  const fields = new Set(["releases", "media", "tracks", "recording", "relations", "artist", "work",
    "id", "title", "date", "attributes", "attribute-ids", "artist-credit", "release-group", "position"]);
  console.info(JSON.stringify({
    event: "musicbrainz_credits", requestId, stage, attempt, httpStatus, outcome, delayMs,
    errorCode: issue ? "VALIDATION" : error instanceof MetadataError ? error.code : error ? "UNKNOWN" : undefined,
    issue: issue?.code, path: issue?.path.map(key => typeof key === "number" ? key : fields.has(String(key)) ? key : "*"),
  }));
}

export function musicBrainz(userAgent: string | undefined, throttle = sharedThrottle) {
  async function get(url: URL, budget?: CreditTrace | ScanTrace) {
    if (!musicBrainzAgent.safeParse(userAgent).success) throw new MetadataError("UNAVAILABLE");
    url.searchParams.set("fmt", "json");
    const trace = budget && "stage" in budget ? budget : undefined;
    const scan = budget && !("stage" in budget) ? budget : undefined;
    const metrics = scan?.metrics;
    const attempts = budget && !metrics ? 3 : 2;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let status: number | undefined;
      let networkFailure = false;
      if (trace) {
        trace.attempt = attempt;
        trace.httpStatus = undefined;
      }
      const queued = Date.now();
      try {
        return await throttle.run(async () => {
          const started = Date.now();
          if (metrics) metrics.queueMs += started - queued;
          const remaining = budget ? Math.min(5000, budget.deadline - Date.now()) : 5000;
          if (remaining <= 0) throw new MetadataError("TIMEOUT");
          if (metrics) metrics.retries = attempt - 1;
          const signal = AbortSignal.timeout(remaining);
          try {
            const response = await fetch(url, {
              headers: { "User-Agent": userAgent!, Accept: "application/json" },
              signal, cache: "no-store", redirect: "error",
            });
            status = response.status;
            if (trace) trace.httpStatus = status;
            if (response.ok) return await json(response);
            throttle.defer(response.headers.get("retry-after"));
            await response.body?.cancel();
            throw new MetadataError(status === 404 ? "NOT_FOUND" : "UNAVAILABLE");
          } catch (error) {
            if (error instanceof MetadataError) throw error;
            networkFailure = status === undefined || (status >= 200 && status < 300);
            throw new MetadataError(signal.aborted ? "TIMEOUT" : "UNAVAILABLE");
          } finally {
            if (metrics) metrics.providerMs += Date.now() - started;
          }
        }, !!trace, budget?.deadline);
      } catch (error) {
        const transient = error instanceof MetadataError && (
          (budget && error.code === "TIMEOUT") ||
          (error.code === "UNAVAILABLE" && (
            (budget && networkFailure) || (status !== undefined && temporary.has(status))
          ))
        );
        // Sleep outside the shared queue. Never schedule a scan retry past its deadline.
        const delay = budget ? Math.max(1500 * attempt, throttle.cooldownMs()) : 0;
        const retry = transient && attempt < attempts &&
          (!budget || Date.now() + delay < budget.deadline) && (!scan || delay <= 5000);
        if (scan) console.info(JSON.stringify({
          event: metrics ? "musicbrainz_manual" : "musicbrainz_scan", requestId: scan.requestId,
          stage: url.searchParams.has("query") ? "search" : "lookup",
          attempt, httpStatus: status, outcome: retry ? "retry" : "failed",
          errorCode: error instanceof MetadataError ? error.code : "UNKNOWN",
          delayMs: retry ? delay : undefined,
        }));
        if (!retry) throw error;
        if (!budget) continue;
        if (trace) report(trace, "retry", error, delay);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    throw new MetadataError("UNAVAILABLE");
  }

  return {
    async search(input: SearchInput, scan?: ScanTrace) {
      const parsed = searchInput.safeParse(input);
      if (!parsed.success) throw new MetadataError("INVALID_INPUT");
      const url = new URL(endpoint);
      url.searchParams.set("query", query(parsed.data));
      url.searchParams.set("limit", "10");
      const groups = searchResult.safeParse(await get(url, scan)).data?.["release-groups"];
      if (!groups) throw new MetadataError("INVALID_RESPONSE");
      return [...new Map(groups.map((group) => [group.musicbrainzId, group])).values()];
    },
    async lookup(id: string, scan?: ScanTrace) {
      const key = mbid.safeParse(id).data;
      if (!key) throw new MetadataError("INVALID_INPUT");
      const url = new URL(key, endpoint);
      url.searchParams.set("inc", "artist-credits genres");
      const raw = await get(url, scan);
      const result = releaseGroup.safeParse(raw).data;
      if (!result || result.musicbrainzId !== key) throw new MetadataError("INVALID_RESPONSE");
      const artists = z.object({
        "artist-credit": z.array(z.object({ name: text, artist: z.object({ id: mbid }) })).min(1).max(100),
      }).safeParse(raw).data?.["artist-credit"];
      const genres = parseGenres(raw);
      return {
        ...result,
        ...(artists && { artists: artists.map(a => ({ id: a.artist.id, name: a.name })) }),
        ...(genres && { genres }),
      };
    },
    async credits(input: Candidate) {
      const trace: CreditTrace = {
        requestId: randomUUID(), stage: "browse", attempt: 0, deadline: Date.now() + 12000,
      };
      try {
        const group = candidate.parse(input);
        const browse = new URL("../release", endpoint);
        browse.searchParams.set("release-group", group.musicbrainzId);
        browse.searchParams.set("limit", "100");
        browse.searchParams.set("inc", "recordings");
        const chosen = reference(await get(browse, trace), group);
        if (typeof chosen === "string") {
          report(trace, chosen);
          return chosen;
        }
        trace.stage = "release";
        const lookup = new URL("../release/" + chosen.id, endpoint);
        lookup.searchParams.set("inc", "release-groups artist-credits recordings artist-rels recording-level-rels work-rels");
        const result = parseRelease(await get(lookup, trace), chosen, group.musicbrainzId);
        report(trace, "complete");
        return result;
      } catch (error) {
        report(trace, "failed", error);
        throw error;
      }
    },
  };
}
