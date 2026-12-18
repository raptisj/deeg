import "server-only";
import { z } from "zod";
import { mbid, MetadataError, releaseGroup, searchInput, searchResult, type SearchInput } from "./contracts";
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

export function musicBrainz(userAgent: string | undefined, throttle = sharedThrottle) {
  async function get(url: URL, deadline?: number) {
    if (!musicBrainzAgent.safeParse(userAgent).success) throw new MetadataError("UNAVAILABLE");
    url.searchParams.set("fmt", "json");
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await throttle.run(async () => {
        const remaining = deadline === undefined ? 5000 : Math.min(5000, deadline - Date.now());
        if (remaining <= 0) throw new MetadataError("TIMEOUT");
        const signal = AbortSignal.timeout(remaining);
        try {
          const response = await fetch(url, {
            headers: { "User-Agent": userAgent!, Accept: "application/json" },
            signal, cache: "no-store", redirect: "error",
          });
          if (response.ok) return { body: await json(response) };
          throttle.defer(response.headers.get("retry-after"));
          await response.body?.cancel();
          if (response.status === 404) throw new MetadataError("NOT_FOUND");
          if ([429, 502, 503, 504].includes(response.status)) return null;
          throw new MetadataError("UNAVAILABLE");
        } catch (error) {
          if (error instanceof MetadataError) throw error;
          throw new MetadataError(signal.aborted ? "TIMEOUT" : "UNAVAILABLE");
        }
      }, deadline !== undefined);
      if (result) return result.body;
    }
    throw new MetadataError("UNAVAILABLE");
  }

  return {
    async search(input: SearchInput) {
      const parsed = searchInput.safeParse(input);
      if (!parsed.success) throw new MetadataError("INVALID_INPUT");
      const url = new URL(endpoint);
      url.searchParams.set("query", query(parsed.data));
      url.searchParams.set("limit", "10");
      const groups = searchResult.safeParse(await get(url)).data?.["release-groups"];
      if (!groups) throw new MetadataError("INVALID_RESPONSE");
      return [...new Map(groups.map((group) => [group.musicbrainzId, group])).values()];
    },
    async lookup(id: string) {
      const key = mbid.safeParse(id).data;
      if (!key) throw new MetadataError("INVALID_INPUT");
      const url = new URL(key, endpoint);
      url.searchParams.set("inc", "artist-credits");
      const raw = await get(url);
      const result = releaseGroup.safeParse(raw).data;
      if (!result || result.musicbrainzId !== key) throw new MetadataError("INVALID_RESPONSE");
      const artists = z.object({
        "artist-credit": z.array(z.object({ name: text, artist: z.object({ id: mbid }) })).min(1).max(100),
      }).safeParse(raw).data?.["artist-credit"];
      return artists ? { ...result, artists: artists.map(a => ({ id: a.artist.id, name: a.name })) } : result;
    },
    async credits(input: Candidate) {
      const group = candidate.parse(input);
      const deadline = Date.now() + 12000;
      const browse = new URL("../release", endpoint);
      browse.searchParams.set("release-group", group.musicbrainzId);
      browse.searchParams.set("limit", "100");
      browse.searchParams.set("inc", "recordings");
      const chosen = reference(await get(browse, deadline), group);
      if (typeof chosen === "string") return chosen;
      const lookup = new URL("../release/" + chosen.id, endpoint);
      lookup.searchParams.set("inc", "release-groups artist-credits recordings artist-rels recording-level-rels work-rels");
      return parseRelease(await get(lookup, deadline), chosen, group.musicbrainzId);
    },
  };
}
