import "server-only";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { evidence } from "../similarity/connections";

// Independent of insight availability. Bound all candidates to current membership first.
export async function connectionEvidence(db: NodePgDatabase, owner: { id: string }, id: string) {
  const result = await db.execute(sql`
    with membership as (
      select album_id, max(scanned_at) scanned, max(saved_at) saved from (
        select album_id, coalesce(captured_at, scanned_at) scanned_at, null::timestamptz saved_at from scans
          where user_id = ${owner.id} and status = 'completed'
        union all
        select album_id, null, saved_at from library_items where user_id = ${owner.id}
      ) visits group by album_id
    ), relevant as (
      select c.album_id from album_credits c join membership m using (album_id)
      where c.artist_id in (select artist_id from album_credits where album_id = ${id})
      union
      select w.album_id from album_works w join membership m using (album_id)
      where w.work_id in (select work_id from album_works where album_id = ${id})
    )
    select a.id "albumId", a.title, a.artist_credit artist, s.release_id "releaseId",
      case when ${process.env.COVER_ART_ENABLED === "true"} and a.artwork_status = 'available' then a.artwork_url end "artworkUrl",
      to_char(m.scanned at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "scannedAt",
      to_char(m.saved at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "savedAt",
      s.projection->'artists' artists,
      jsonb_path_query_array(s.projection, '$.tracks[*].recordingId') recordings,
      coalesce((select jsonb_agg(jsonb_build_object('artistId',artist_id,'name',name,
        'roleId',role_id,'scope',scope) order by source_id, position)
        from album_credits where album_id = a.id), '[]') people,
      coalesce((select jsonb_agg(jsonb_build_object('recordingId',recording_id,
        'workId',work_id,'title',title)) from album_works where album_id = a.id), '[]') works
    from membership m join relevant r using (album_id)
    join albums a on a.id = m.album_id join album_metadata_snapshots s on s.album_id = a.id
    where s.status = 'complete' and s.version = 1 and s.retry_at > now()
      and s.group_id = a.musicbrainz_release_group_id and s.projection->>'compilation' = 'false'
      and a.provenance->>'source' = 'musicbrainz' and a.provenance->>'entity' = 'release-group'
      and a.provenance->>'url' = 'https://musicbrainz.org/release-group/' || s.group_id::text
  `);
  return result.rows.flatMap(row => {
    const parsed = evidence.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}
