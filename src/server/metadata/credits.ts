import { z } from "zod";
import { date, mbid, text, type Candidate } from "../../lib/metadata";
import { credit, projection, type Projection, work } from "../../lib/credits";
import { MetadataError } from "./contracts";

// MusicBrainz relationship type IDs are specific to the source entity.
export const roles = {
  recording: {
    instrument: "59054b12-01ac-43ee-a618-285fd397e461",
    vocal: "0fdbe3c6-7700-4a31-ae54-b53f06ae1cfa",
    producer: "5c0ceac3-feb4-41f0-868d-dc06f6e27fc0",
  },
  release: {
    instrument: "67555849-61e5-455b-96e3-29733f0115f5",
    vocal: "eb10f8a0-0f4c-4dce-aa47-87bcb2bc42f3",
    producer: "8bf377ba-8d71-4ecc-97f2-7bb2d8a2a75f",
  },
  work: "a3005666-a872-32c3-ad06-98af558e99b0",
} as const;

const release = z.object({
  id: mbid, title: text, status: z.string().nullish(),
  date: date.or(z.literal("")).nullish(), disambiguation: z.string().max(500).optional(),
});
const programme = z.array(z.object({
  position: z.int().positive(), "track-count": z.int().positive(),
  tracks: z.array(z.object({ position: z.int().positive(), recording: z.object({ id: mbid }) })).min(1).max(150),
})).min(1).max(30);

function recordings(input: unknown) {
  const media = programme.safeParse(input).data;
  if (!media || media.some((disc, i) => disc.position !== i + 1 ||
      disc["track-count"] !== disc.tracks.length || disc.tracks.some((t, j) => t.position !== j + 1))) return;
  return media.flatMap(disc => disc.tracks.map(t => t.recording.id));
}

const browse = z.object({
  "release-count": z.int().nonnegative(), "release-offset": z.literal(0),
  releases: z.array(release.extend({ media: z.unknown().optional() })).max(100),
});

export function reference(input: unknown, group: Candidate) {
  const page = browse.parse(input);
  if (page["release-count"] !== page.releases.length) return "ambiguous";
  if (!page.releases.length) return "empty";
  const first = group.firstReleaseDate;
  const eligible = page.releases.filter(r => r.status === "Official" && first && r.date &&
    (r.date.startsWith(first) || first.startsWith(r.date)) &&
    r.title.normalize() === group.title.normalize() &&
    !/bonus|deluxe|expand|remaster|reissue|anniversary|special edition/i.test(r.disambiguation ?? ""));
  if (!eligible.length || new Set(eligible.map(r => r.id)).size !== eligible.length) return "ambiguous";
  if (eligible.length === 1) return release.parse(eligible[0]);

  // A longer edition may append extras, but must never substitute or reorder the core recordings.
  const editions = eligible.map(r => ({ ...release.parse(r), programme: recordings(r.media) }));
  if (editions.some(r => !r.programme)) return "ambiguous";
  editions.sort((a, b) => a.programme!.length - b.programme!.length ||
    Number(b.date === first) - Number(a.date === first) || a.id.localeCompare(b.id));
  const core = editions[0].programme!;
  if (editions.filter(r => r.programme!.length === core.length).length <= editions.length / 2 ||
      editions.some(r => core.some((id, i) => id !== r.programme![i]))) return "ambiguous";
  return editions[0];
}

const artist = z.object({ id: mbid, name: text });
const relations = z.array(z.object({
  "type-id": mbid, "target-type": z.string(), direction: z.enum(["forward", "backward"]),
  attributes: z.array(text).max(100),
  "attribute-ids": z.record(z.string(), mbid).optional(),
  artist: z.unknown().optional(), work: z.unknown().optional(),
})).max(500);
const detail = release.extend({
  "release-group": z.object({
    id: mbid, "secondary-types": z.array(text),
  }),
  "artist-credit": z.array(z.object({ artist: z.object({ id: mbid }) })).min(1).max(100),
  relations,
  media: z.array(z.object({
    position: z.int().positive(), "track-count": z.int().nonnegative(),
    tracks: z.array(z.object({
      position: z.int().positive(), title: text, recording: z.object({ id: mbid, relations }),
    })).max(150),
  })).min(1).max(30),
});

function people(rows: z.infer<typeof relations>, scope: keyof Pick<typeof roles, "release" | "recording">) {
  const ids = roles[scope];
  const result: z.infer<typeof credit>[] = [];
  for (const row of rows) {
    const roleId = row["type-id"];
    if (row.direction !== "backward" || row["target-type"] !== "artist" ||
        !Object.values<string>(ids).includes(roleId)) continue;
    const { id: artistId, name } = artist.parse(row.artist);
    if (roleId === ids.producer && row.attributes.some(a => a !== "co")) continue;
    const role = roleId === ids.producer ? "producer" : "performer";
    const attributes = roleId === ids.instrument ? row.attributes.filter(a =>
      !["additional", "guest", "solo"].includes(a) && Object.hasOwn(row["attribute-ids"] ?? {}, a)) : [];
    for (const instrument of attributes.length ? attributes : [null]) {
      result.push({ artistId, name, roleId, role, instrumentId: instrument ? row["attribute-ids"]![instrument] : null,
        instrument: roleId === ids.vocal ? "vocals" : instrument });
    }
  }
  return result;
}

export function parseRelease(input: unknown, expected: z.infer<typeof release> & { programme?: string[] }, groupId: string): Projection {
  const r = detail.parse(input);
  const group = r["release-group"];
  if (r.id !== expected.id || r.date !== expected.date || r.title !== expected.title ||
      r.status !== "Official" || group.id !== groupId) throw new MetadataError("MISMATCH");
  if (expected.programme) {
    const actual = recordings(r.media);
    if (!actual || actual.length !== expected.programme.length ||
        actual.some((id, i) => id !== expected.programme![i])) throw new MetadataError("MISMATCH");
  }
  const tracks = r.media.flatMap(m => {
    if (m.tracks.length !== m["track-count"]) throw new MetadataError("INVALID_RESPONSE");
    return m.tracks.map(t => {
      const works = t.recording.relations.flatMap(rel => {
        if (rel["type-id"] !== roles.work || rel.direction !== "forward" || rel["target-type"] !== "work" ||
            rel.attributes.some(a => !["live", "cover", "instrumental"].includes(a))) return [];
        const w = z.object({ id: mbid, title: text }).parse(rel.work);
        return [work.parse({ workId: w.id, title: w.title })];
      });
      return { title: t.title, disc: m.position, position: t.position, recordingId: t.recording.id,
        credits: people(t.recording.relations, "recording"), works };
    });
  });
  if (new Set(tracks.map(t => t.disc + ":" + t.position)).size !== tracks.length) {
    throw new MetadataError("INVALID_RESPONSE");
  }
  const result = projection.parse({
    title: r.title, date: r.date, releaseId: r.id, tracks,
    artists: r["artist-credit"].map(a => a.artist.id),
    compilation: group["secondary-types"].includes("Compilation"),
    credits: people(r.relations, "release"),
  });
  if (Buffer.byteLength(JSON.stringify(result)) > 256 * 1024) throw new MetadataError("INVALID_RESPONSE");
  return result;
}
