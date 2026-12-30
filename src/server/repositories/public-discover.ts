import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, shops } from "../../db/schema/app";
import { candidate } from "../../lib/metadata";
import { shopList } from "../../lib/shops";
import { readCredits } from "./credits";
import { verifiedSource } from "./metadata";
import { publicBranch, verifiedContacts } from "./shop-visibility";

const branch = shopList.element.pick({
  slug: true, name: true, neighbourhood: true, address: true, city: true, country: true, contacts: true,
});

// No session, private joins, artwork probes or provider callbacks in this read path.
export function publicDiscoverRepository(db: Pick<NodePgDatabase, "select">) {
  async function branches(slug?: string) {
    const rows = await db.select({
      slug: shops.slug, name: shops.name, neighbourhood: shops.neighbourhood,
      address: shops.address, city: shops.city, country: shops.country, contacts: verifiedContacts,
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
    async album(group: string) {
      const [row] = await db.select({
        id: albums.id, title: albums.title, artist: albums.artistCredit,
        firstReleaseDate: albums.firstReleaseDate, source: albums.provenance,
      }).from(albums).where(and(eq(albums.musicbrainzReleaseGroupId, group), isNull(albums.provisionalOwner)));
      if (!row) return null;
      const source = verifiedSource(group, row.source);
      if (!source) return null;
      const facts = candidate.parse({ musicbrainzId: group, artist: row.artist,
        title: row.title, firstReleaseDate: row.firstReleaseDate });
      const credits = process.env.MUSICBRAINZ_CREDITS_DISPLAY === "true"
        ? await readCredits(db, row.id, group) : null;
      return { ...facts, source, credits: credits && !credits.stale ? credits.details : null };
    },
  };
}
