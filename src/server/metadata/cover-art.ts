import "server-only";
import { z } from "zod";
import { mbid } from "./contracts";
import { musicBrainzAgent } from "./musicbrainz";
import { MusicBrainzThrottle } from "./throttle";

// Keep archive delays independent of recognition and catalog verification.
const archiveQueue = new MusicBrainzThrottle();

export function coverUrl(group: string) {
  return "https://coverartarchive.org/release-group/" + mbid.parse(group) + "/front-500";
}

export async function checkCover(group: string, queue = archiveQueue) {
  const agent = musicBrainzAgent.safeParse(process.env.MUSICBRAINZ_USER_AGENT).data;
  if (!agent) return null;
  const url = coverUrl(group);
  return queue.run(async () => {
    const response = await fetch(url, {
      method: "HEAD", redirect: "manual", cache: "no-store",
      headers: { "User-Agent": agent }, signal: AbortSignal.timeout(3000),
    });
    if (response.status === 404) return "missing" as const;
    if (response.status === 307) {
      // Never follow, persist or render the redirect destination.
      const target = z.url({ protocol: /^https?$/, hostname: /(^|\.)archive\.org$/ })
        .safeParse(response.headers.get("location"));
      if (target.success) return "available" as const;
    }
    queue.defer(response.headers.get("retry-after"));
    return null;
  });
}
