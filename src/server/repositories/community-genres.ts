import { sql, type SQL } from "drizzle-orm";

// Apply the same active vocabulary, vote threshold and tie-break in both views.
export function communityGenres(albumId: SQL) {
  return sql<unknown>`array(
      select jsonb_build_object('id', t.id, 'label', t.vocabulary_label) from album_genres g
      join tags t on t.category='genres' and t.vocabulary_key=g.genre_id::text
      where g.album_id=${albumId} and g.support>0 and t.active
        and t.provenance='musicbrainz'
      order by g.support desc,g.genre_id limit 5
    )`;
}
