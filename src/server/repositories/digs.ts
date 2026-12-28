import "server-only";
import { visibleShop } from "./shop-visibility";
import { manualSearch } from "./scan-time";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { digPage, inactivityMs, type DigQuery } from "../../lib/digs";
import { scanFeedback } from "../../lib/scans";
import { AIError } from "../ai/errors";
import { ownedBy } from "./ownership";

// Group the entire account first. Even a single intervening visit elsewhere
// must break a run when the caller is browsing only one branch.
export function digTimeline(owner: { id: string }) {
  const scope = ownedBy(owner);
  return sql`
    with captures as (
      select scans.id, shops.id as shop_id, album_id, ${manualSearch} as manual_search, coalesce(captured_at, scanned_at) as scanned_at
      from scans left join shops on shops.id = scans.shop_id and ${visibleShop(owner)}
      where ${scope.scans} and status = 'completed' and (shops.id is not null or not ${manualSearch})
    ), boundaries as (
      select id, shop_id, album_id, manual_search, scanned_at,
        case when shop_id is distinct from lag(shop_id) over w
          or scanned_at - lag(scanned_at) over w >= ${inactivityMs} * interval '1 millisecond'
          then 1 else 0 end as boundary,
        row_number() over w as pos
      from captures
      window w as (order by scanned_at, id)
    ), timeline as (
      select *, sum(boundary) over (order by scanned_at, id) as visit from boundaries
    )`;
}

export async function readScanFeedback(db: NodePgDatabase, owner: { id: string }, scanId: string) {
  // Compare positions after grouping every album, including intervening shop changes.
  const { rows: [row] } = await db.execute<{
    status: string | null; same_dig: boolean | null; scanned_at: Date | null; shop: string | null;
  }>(sql`
    ${digTimeline(owner)}
    select l.status, previous.visit = anchor.visit as same_dig, previous.scanned_at, b.name as shop
    from timeline anchor
    left join library_items l on l.user_id = ${owner.id} and l.album_id = anchor.album_id
    left join lateral (
      select visit, scanned_at, shop_id from timeline
      where album_id = anchor.album_id and pos < anchor.pos
      order by pos desc limit 1
    ) previous on true
    left join shops b on b.id = previous.shop_id
    where anchor.id = ${scanId}
  `);
  if (row?.status) return scanFeedback.parse({ kind: row.status });
  if (!row?.scanned_at) return undefined;
  const scannedAt = new Date(row.scanned_at).toISOString();
  return scanFeedback.parse(row.same_dig
    ? { kind: "sameDig", scannedAt }
    : { kind: "previousDig", scannedAt, shop: row.shop });
}

export function digStatement(owner: { id: string }, query: DigQuery) {
  const detail = query.view === "detail";
  const home = query.view === "home";
  const status = detail || query.view === "shop" ? query.status : undefined;
  const cursor = !home && query.cursor;
  const groupLimit = home ? 4 : detail ? 1 : query.limit + 1;
  const itemLimit = detail ? sql`${query.limit + 1}` : home
    ? sql`case when g.current_visit then 20 else 4 end` : sql`4`;
  const filter = detail ? sql`visit = (select visit from timeline where id = ${query.anchor})`
    : query.view === "shop" ? sql`shop_id = ${query.shopId}` : sql`true`;
  // Rank matching albums across the selected branch or within the selected dig.
  // Compute counts on the whole visit even when its preview is filtered.
  return sql`
    ${digTimeline(owner)}, selected as (
      select t.*, l.status as library_status,
        ${status ? sql`l.status = ${status} and row_number() over (partition by t.album_id order by pos desc) = 1` : sql`true`} as visible
      from timeline t left join library_items l
        on l.user_id = ${owner.id} and l.album_id = t.album_id
      where ${filter}
    ), groups_page as (
      select visit, shop_id, min(pos) as first_pos, min(scanned_at) as started, max(scanned_at) as ended,
        visit = (select max(visit) from timeline)
          and max(scanned_at) + ${inactivityMs} * interval '1 millisecond' > statement_timestamp() as current_visit,
        count(*)::int as scans, count(*) filter (where manual_search)::int as searches,
        count(distinct album_id)::int as albums,
        count(distinct album_id) filter (where library_status = 'want')::int as wanted,
        count(distinct album_id) filter (where library_status = 'have')::int as have,
        count(*) filter (where visible)::int as matches
      from selected
      ${cursor && !detail ? sql`where visit < (select visit from timeline where id = ${cursor})` : sql``}
      group by visit, shop_id
      ${detail ? sql`` : sql`having bool_or(visible)`}
      order by visit desc limit ${groupLimit}
    ), ranked as (
      select s.*, row_number() over (partition by visit order by pos desc) as rank
      from selected s where visible and visit in (select visit from groups_page)
      ${cursor && detail ? sql`and pos < (select pos from selected where id = ${cursor})` : sql``}
    )
    select g.*, first_scan.id as anchor, statement_timestamp() as now,
      case when b.id is not null then json_build_object('name', b.name, 'slug', b.slug, 'active', b.active, 'neighbourhood', b.neighbourhood) end as shop,
      case when r.id is not null then jsonb_build_object(
        'id', r.id, 'manualSearch', r.manual_search, 'albumId', r.album_id, 'title', a.title, 'artist', a.artist_credit,
        'firstReleaseDate', a.first_release_date,
        'artworkUrl', case when ${process.env.COVER_ART_ENABLED === "true"} and a.artwork_status = 'available' then a.artwork_url end,
        'timestamp', to_char(r.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      ) || case when r.library_status is null then '{}'::jsonb
                else jsonb_build_object('status', r.library_status) end end as item
    from groups_page g join timeline first_scan on first_scan.pos = g.first_pos
    left join shops b on b.id = g.shop_id
    left join ranked r on r.visit = g.visit and r.rank <= ${itemLimit}
    left join albums a on a.id = r.album_id
    order by g.visit desc, r.rank
  `;
}

export async function readDigs(db: NodePgDatabase, owner: { id: string }, query: DigQuery) {
  const { rows } = await db.execute<{
    anchor: string; started: string; ended: string; current_visit: boolean; now: string;
    shop: unknown; scans: number; searches: number; albums: number; wanted: number; have: number; matches: number; item: { id: string } | null;
  }>(digStatement(owner, query));
  const groups = Array.from(Map.groupBy(rows, row => row.anchor).values());
  const detail = query.view === "detail";
  if (detail && !groups.length) throw new AIError("NOT_FOUND");
  let nextCursor: string | null = null;
  if (!detail && query.view !== "home" && groups.length > query.limit) {
    groups.pop();
    nextCursor = groups.at(-1)![0].anchor;
  }
  if (query.view === "home" && !groups[0]?.[0].current_visit) groups.splice(3);
  const digs = groups.map(group => {
    const row = group[0];
    if (detail && group.length > query.limit) {
      group.pop();
      nextCursor = group.at(-1)!.item!.id;
    }
    return {
      id: row.anchor, shop: row.shop, start: new Date(row.started).toISOString(), end: new Date(row.ended).toISOString(),
      expiresAt: row.current_visit ? new Date(Date.parse(row.ended) + inactivityMs).toISOString() : null,
      scans: row.scans, searches: row.searches, albums: row.albums, wanted: row.wanted, have: row.have, matches: row.matches,
      items: group.map(r => r.item).filter(Boolean),
    };
  });
  return digPage.parse({ digs, nextCursor, now: new Date(rows[0]?.now ?? Date.now()).toISOString() });
}
