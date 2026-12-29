import { z } from "zod";
import { text, mbid } from "../../lib/metadata";
import { artworkUrl } from "../../lib/discovery";
import { work } from "../../lib/credits";
import { qualifies, relatedResponse, type Connection, type RelatedResponse } from "../../lib/related";
import { roles } from "../metadata/credits";

export const evidence = z.object({
  albumId: mbid, artist: text, title: text, artworkUrl: artworkUrl.optional(),
  savedAt: z.iso.datetime().nullable(), scannedAt: z.iso.datetime().nullable(),
  releaseId: mbid, artists: z.array(mbid).min(1).max(100),
  recordings: z.array(mbid).min(1).max(150),
  people: z.array(z.object({ artistId: mbid, name: text, roleId: mbid, scope: z.enum(["release","recording"]) })),
  works: z.array(work.extend({ recordingId: mbid })),
});
export type Evidence = z.infer<typeof evidence>;

function performersAndProducers(item: Evidence) {
  const people = new Map<string, Set<"performer" | "producer">>();
  for (const p of item.people) {
    if (/^(?:various artists|anonymous|unknown(?: artist)?|traditional|no artist|\[.*\])$/i.test(p.name) ||
        p.artistId === "89ad4ac3-39f7-470e-963a-56509c546377") continue;
    const ids = roles[p.scope];
    const role = p.roleId === ids.producer ? "producer" :
      p.roleId === ids.instrument || p.roleId === ids.vocal ? "performer" : null;
    if (!role) continue;
    const set = people.get(p.artistId) ?? new Set();
    set.add(role);
    people.set(p.artistId, set);
  }
  return people;
}

function shared(a: Evidence, b: Evidence, left: ReturnType<typeof performersAndProducers>): Connection | undefined {
  if (a.releaseId === b.releaseId || a.recordings.some(id => b.recordings.includes(id))) return;
  const right = performersAndProducers(b);
  const people: Connection["people"] = [];
  for (const [artistId, kinds] of left) {
    const other = right.get(artistId);
    if (!other || (a.artists.includes(artistId) && b.artists.includes(artistId))) continue;
    const role = kinds.has("performer") && other.has("performer") ? "performer" :
      kinds.has("producer") && other.has("producer") ? "producer" : null;
    if (role) people.push({ artistId, name: a.people.find(p => p.artistId === artistId)!.name, role });
  }
  people.sort((x, y) => x.role.localeCompare(y.role) || x.artistId.localeCompare(y.artistId));
  const works: Connection["works"] = [];
  if (!a.artists.some(id => b.artists.includes(id))) {
    for (const { workId, title, recordingId } of a.works) {
      if (!works.some(w => w.workId === workId) &&
          b.works.some(w => w.workId === workId && w.recordingId !== recordingId)) works.push({ workId, title });
    }
  }
  works.sort((x, y) => x.workId.localeCompare(y.workId));
  if (people.length || works.length) return {
    currentRelease: a.releaseId, otherRelease: b.releaseId,
    people: people.slice(0, 3), works: works.slice(0, 2),
  };
}

export function combine(sound: RelatedResponse, id: string, rows: Evidence[], expand: boolean) {
  const target = rows.find(row => row.albumId === id);
  if (!target) return sound;
  const left = performersAndProducers(target);
  const matches = rows.flatMap(row => {
    if (row.albumId === id || (!expand && !sound.items.some(i => i.albumId === row.albumId))) return [];
    const connection = shared(target, row, left);
    if (!connection) return [];
    const { albumId, artist, title, scannedAt, savedAt } = row;
    return [{ albumId, artist, title, scannedAt, savedAt, artworkUrl: row.artworkUrl, connection,
      sharedTags: [], decade: null, sameCredit: false }];
  });
  const items = sound.items.map(item => {
    const connection = matches.find(m => m.albumId === item.albumId)?.connection;
    return connection ? { ...item, connection } : item;
  });
  if (expand) {
    const recent = (m: typeof matches[number]) => [m.scannedAt ?? "", m.savedAt ?? ""].sort()[1];
    const eligible = matches.filter(m => qualifies(m.connection) &&
      !items.slice(0, 2).some(i => i.albumId === m.albumId)).sort((a, b) =>
      b.connection.people.length - a.connection.people.length ||
      b.connection.works.length - a.connection.works.length ||
      recent(b).localeCompare(recent(a)) || a.albumId.localeCompare(b.albumId, "en"));
    for (const match of eligible) {
      if (items.some(i => i.albumId === match.albumId)) break;
      if (items.length === 3) items.pop();
      items.push(match);
      if (items.length === 3) break;
    }
  }
  return relatedResponse.parse({ items });
}
