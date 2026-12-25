import "server-only";
import { getDb } from "../../db";
import { catalogueInput } from "../../lib/catalogue";
import { AIError } from "../ai/errors";
import { accountRoute } from "../ai/http";
import { MetadataError } from "../metadata/contracts";
import { discoveryRepository } from "../repositories/discovery";
import { getMetadata } from "./metadata";

const searches = new Map<string, number[]>();

function limitSearches(id: string) {
  const cutoff = Date.now() - 60_000;
  for (const [key, times] of searches) {
    if (times[times.length - 1] <= cutoff) searches.delete(key);
  }
  const recent = (searches.get(id) ?? []).filter(time => time > cutoff);
  if (recent.length >= 60) throw new AIError("RATE_LIMIT");
  searches.set(id, [...recent, Date.now()]);
}

export function catalogue(request: Request) {
  return accountRoute(request, async (owner, input) => {
    const data = catalogueInput.safeParse(input).data;
    if (!data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    limitSearches(owner.id);
    const repo = discoveryRepository(getDb(), owner);
    if (!("musicbrainzId" in data)) return repo.catalogue(data);

    // Reconstruct the choice from the server search before the release-group lookup.
    try {
      const metadata = getMetadata();
      const results = await metadata.search(owner, { q: data.q });
      const choice = results.find(item => item.musicbrainzId === data.musicbrainzId);
      if (!choice) throw new AIError("INVALID_INPUT");
      await metadata.verify(choice);
      return repo.catalogue({ ids: [choice.musicbrainzId] });
    } catch (error) {
      if (!(error instanceof MetadataError)) throw error;
      const { code, message, retryable, status } = error;
      return Response.json({ error: { code, message, retryable } }, { status });
    }
  });
}
