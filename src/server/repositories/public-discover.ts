import "server-only";
import { and, asc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, shops } from "../../db/schema/app";
import { communityGenres } from "./community-genres";
import { tagOption } from "../../lib/insights";
import { candidate } from "../../lib/metadata";
import { shopList } from "../../lib/shops";
import { coverUrl } from "../metadata/cover-art";
import { readCredits } from "./credits";
import { verifiedSource } from "./metadata";
import { publicBranch, verifiedContacts, verifiedLocation } from "./shop-visibility";

const branch = shopList.element.pick({
  slug: true, name: true, neighbourhood: true, address: true, city: true, country: true, contacts: true, location: true,
});

// Use the last confirmed archive URL even when the private check is due.
// Never derive an image for a group without an available saved cover.
function savedArtwork() {
  return sql<string | null>`case when ${process.env.COVER_ART_ENABLED === "true"}
    and ${albums.artworkStatus} = 'available' and ${albums.artworkSource} = 'cover-art-archive'
    then ${albums.artworkUrl} end`;
}

function publicCover(group: string, url: string | null) {
  return url && url === coverUrl(group) ? url : null;
}

// No session, private joins, artwork probes or provider callbacks in this read path.
export function publicDiscoverRepository(db: Pick<NodePgDatabase, "select">) {
  async function branches(slug?: string) {
    const rows = await db.select({
      slug: shops.slug, name: shops.name, neighbourhood: shops.neighbourhood,
      address: shops.address, city: shops.city, country: shops.country, contacts: verifiedContacts, location: verifiedLocation,
    }).from(shops).where(and(publicBranch, eq(shops.active, true),
      slug === undefined ? undefined : eq(shops.slug, slug)))
      .orderBy(asc(shops.name), asc(shops.address));
    return branch.array().parse(rows);
  }

  return {
    directory: () => branches(),
    async shop(slug: string) {
      return (await branches(slug)).at(0) ?? null;
    },
    async catalogue(query: string, after?: string) {
      // Page by the indexed release-group key. Never rank by private activity.
      const group = albums.musicbrainzReleaseGroupId;
      const rows = await db.select({
        musicbrainzId: group, artist: albums.artistCredit, title: albums.title,
        firstReleaseDate: albums.firstReleaseDate, artworkUrl: savedArtwork(),
      }).from(albums).where(and(
        isNotNull(group), isNull(albums.provisionalOwner),
        sql`${albums.provenance}->>'source' = 'musicbrainz'`,
        sql`${albums.provenance}->>'entity' = 'release-group'`,
        sql`${albums.provenance}->>'url' = ('https://musicbrainz.org/release-group/' || ${group}::text)`,
        after ? gt(group, after) : undefined,
        query ? sql`strpos(lower(${albums.artistCredit} || ' ' || ${albums.title}), lower(${query})) > 0` : undefined,
      )).orderBy(asc(group)).limit(25);
      const items = rows.slice(0, 24).map(({ artworkUrl, ...fields }) => {
        const facts = candidate.parse(fields);
        return { ...facts, artworkUrl: publicCover(facts.musicbrainzId, artworkUrl) };
      });
      return { items, next: rows.length > 24 ? items[23].musicbrainzId : null };
    },
    async album(group: string) {
      const [row] = await db.select({
        id: albums.id, title: albums.title, artist: albums.artistCredit,
        firstReleaseDate: albums.firstReleaseDate, artworkUrl: savedArtwork(), source: albums.provenance,
        genres: communityGenres(sql`albums.id`),
      }).from(albums).where(and(eq(albums.musicbrainzReleaseGroupId, group), isNull(albums.provisionalOwner)));
      if (!row) return null;
      const source = verifiedSource(group, row.source);
      if (!source) return null;
      const facts = candidate.parse({ musicbrainzId: group, artist: row.artist,
        title: row.title, firstReleaseDate: row.firstReleaseDate });
      const credits = process.env.MUSICBRAINZ_CREDITS_DISPLAY === "true"
        ? await readCredits(db, row.id, group) : null;
      return {
        ...facts, source, genres: tagOption.array().max(5).parse(row.genres).map(tag => tag.label),
        artworkUrl: publicCover(group, row.artworkUrl),
        credits: credits?.details ? { details: credits.details, stale: credits.stale } : null,
      };
    },
  };
}
