import { sql } from "drizzle-orm";
import {
  boolean, check, doublePrecision, foreignKey, index, integer, jsonb, numeric, pgEnum, pgTable,
  text, timestamp, unique, uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

const id = () => uuid("id").defaultRandom().primaryKey();
const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").defaultNow().notNull();
const updated = () => time("updated_at").defaultNow().notNull().$onUpdate(() => new Date());
const owner = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });
const tags = (name: string) => jsonb(name).$type<string[]>().notNull().default([]);

export const provider = pgEnum("ai_provider", ["openai", "gemini"]);
export const billing = pgEnum("billing_mode", ["byok", "hosted"]);
export const platform = pgEnum("platform", ["spotify", "youtube", "bandcamp"]);
export const linkType = pgEnum("link_type", ["direct", "search"]);
export const scanStatus = pgEnum("scan_status", [
  "pending", "identifying", "verifying", "needs_confirmation", "enriching", "completed", "failed",
]);
export const operation = pgEnum("ai_operation", ["identify", "enrich", "validate"]);
export const usageStatus = pgEnum("usage_status", ["reserved", "succeeded", "failed", "unknown"]);

export const albumSearchResults = pgTable("album_search_results", {
  searchKey: text("search_key").primaryKey(),
  results: jsonb().notNull(),
  fetchedAt: time("fetched_at").notNull(),
}, (t) => [
  check("album_search_candidates", sql`jsonb_typeof(${t.results}) = 'array' and jsonb_array_length(${t.results}) <= 10`),
]);

export const albums = pgTable("albums", {
  id: id(),
  musicbrainzReleaseGroupId: uuid("musicbrainz_release_group_id").unique(),
  provisionalOwner: text("provisional_owner").references(() => user.id, { onDelete: "cascade" }),
  verifyAfter: time("verify_after"),
  verificationMisses: integer("verification_misses").notNull().default(0),
  title: text().notNull(),
  artistCredit: text("artist_credit").notNull(),
  firstReleaseDate: text("first_release_date"),
  artworkSource: text("artwork_source"),
  artworkUrl: text("artwork_url"),
  artworkStatus: text("artwork_status", { enum: ["unknown", "available", "missing", "suppressed"] })
    .notNull().default("unknown"),
  artworkCheckedAt: time("artwork_checked_at"),
  genresFetchedAt: time("genres_fetched_at"),
  metadata: jsonb().notNull(),
  provenance: jsonb().notNull(),
  fetchedAt: time("fetched_at").notNull(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("album_identity", sql`
    (${t.musicbrainzReleaseGroupId} is not null and ${t.provisionalOwner} is null and ${t.verifyAfter} is null)
    or (${t.musicbrainzReleaseGroupId} is null and ${t.provisionalOwner} is not null
      and ${t.verifyAfter} is not null and ${t.artworkStatus} = 'unknown')
  `),
  index("private_album_owner").on(t.provisionalOwner).where(sql`${t.provisionalOwner} is not null`),
  check("album_artwork_state", sql`
    (${t.artworkStatus} in ('unknown', 'suppressed') and ${t.artworkSource} is null
      and ${t.artworkUrl} is null and ${t.artworkCheckedAt} is null)
    or (${t.artworkSource} is not distinct from 'cover-art-archive' and ${t.artworkCheckedAt} is not null
      and ((${t.artworkStatus} = 'missing' and ${t.artworkUrl} is null)
        or (${t.artworkStatus} = 'available' and ${t.artworkUrl} is not null
          and ${t.artworkUrl} = 'https://coverartarchive.org/release-group/' || ${t.musicbrainzReleaseGroupId}::text || '/front-500')))
  `),
]);

// Release-group evidence remains independent of editions and private interpretations.
export const albumGenres = pgTable("album_genres", {
  albumId: uuid("album_id").notNull().references(() => albums.id, { onDelete: "cascade" }),
  genreId: uuid("genre_id").notNull(),
  support: integer().notNull(),
  source: text().notNull().default("musicbrainz"),
  fetchedAt: time("fetched_at").notNull(),
}, (t) => [
  unique("album_genre_identity").on(t.albumId, t.genreId),
  check("album_genre_source", sql`${t.source} = 'musicbrainz'`),
]);

export const albumInsights = pgTable("album_insights", {
  id: id(),
  // Pre-existing unowned entries remain inaccessible.
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  albumId: uuid("album_id").notNull().references(() => albums.id),
  revision: uuid("revision").defaultRandom().notNull(),
  personal: jsonb(),
  genreOverride: boolean("genre_override"),
  summary: text().notNull(),
  context: text(),
  genres: tags("genres"),
  subgenres: tags("subgenres"),
  moods: tags("moods"),
  instrumentation: tags("instrumentation"),
  characteristics: tags("characteristics"),
  provider: provider().notNull(),
  model: text().notNull(),
  promptVersion: text("prompt_version").notNull(),
  createdAt: created(),
}, (t) => [
  unique("owner_insight_version").on(t.userId, t.albumId, t.provider, t.model, t.promptVersion),
  index("insight_latest").on(t.albumId, t.createdAt, t.id),
  ...[t.genres, t.subgenres, t.moods, t.instrumentation, t.characteristics].map(
    (col) => check(col.name + "_array", sql`jsonb_typeof(${col}) = 'array'`),
  ),
]);

export const albumLinks = pgTable("album_links", {
  id: id(),
  albumId: uuid("album_id").notNull().references(() => albums.id),
  platform: platform().notNull(),
  url: text().notNull(),
  linkType: linkType("link_type").notNull(),
  source: text().notNull(),
  updatedAt: updated(),
}, (t) => [unique().on(t.albumId, t.platform)]);

export const shops = pgTable("shops", {
  id: uuid("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  neighbourhood: text("neighbourhood").notNull(),
  address: text("address").notNull(),
  city: text("city").notNull(),
  country: text("country").notNull(),
  active: boolean("active").notNull().default(true),
  phone: text("phone"),
  email: text("email"),
  verifiedAt: time("verified_at"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  locationSource: text("location_source"),
  locationVerifiedAt: time("location_verified_at"),
  updatedAt: updated(),
  createdAt: created(),
}, t => [
  check("shops_verified_location", sql`
    (${t.latitude} is null and ${t.longitude} is null
      and ${t.locationSource} is null and ${t.locationVerifiedAt} is null)
    or (${t.latitude} is not null and ${t.longitude} is not null
      and ${t.locationSource} is not null and ${t.locationVerifiedAt} is not null
      and ${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180
      and (${t.latitude} <> 0 or ${t.longitude} <> 0)
      and ${t.locationSource} in ('openstreetmap', 'overture', 'official_website', 'manual'))`),
]);

export const shopLinks = pgTable("shop_links", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  platform: text("platform").notNull(),
  url: text("url").notNull(),
  verifiedAt: time("verified_at").notNull(),
}, t => [
  unique().on(t.shopId, t.platform),
  check("shop_platform", sql`${t.platform} in ('website', 'instagram', 'facebook', 'discogs')`),
]);

export const scans = pgTable("scans", {
  shopId: uuid("shop_id").references(() => shops.id),
  id: id(),
  userId: owner(),
  albumId: uuid("album_id").references(() => albums.id),
  status: scanStatus().notNull(),
  candidates: jsonb(),
  errorCode: text("error_code"),
  idempotencyKey: text("idempotency_key").notNull(),
  createdAt: created(),
  updatedAt: updated(),
  capturedAt: time("captured_at"),
  scannedAt: time("scanned_at"),
}, (t) => [
  unique().on(t.userId, t.idempotencyKey),
  unique().on(t.userId, t.id),
  index("scan_timeline").on(t.userId, sql`coalesce(${t.capturedAt}, ${t.scannedAt})`, t.id).where(sql`${t.status} = 'completed'`),
  check("confirmed_album", sql`${t.scannedAt} is null or ${t.albumId} is not null`),
  check("completed_scan", sql`${t.status} <> 'completed' or ${t.scannedAt} is not null`),
]);

export const libraryStatus = pgEnum("library_status", ["want", "have"]);
export const libraryItems = pgTable("library_items", {
  status: libraryStatus().default("want").notNull(),
  updatedAt: updated(),
  id: id(),
  userId: owner(),
  albumId: uuid("album_id").notNull().references(() => albums.id),
  savedAt: time("saved_at").notNull().defaultNow(),
}, (t) => [
  unique().on(t.userId, t.albumId),
  index("library_history").on(t.userId, t.savedAt, t.id),
]);

export const aiCredentials = pgTable("ai_credentials", {
  id: id(),
  userId: owner(),
  provider: provider().notNull(),
  ciphertext: text().notNull(),
  nonce: text().notNull(),
  authTag: text("auth_tag").notNull(),
  keyVersion: integer("key_version").notNull(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  unique().on(t.userId, t.provider),
  check("positive_key_version", sql`${t.keyVersion} > 0`),
]);

export const aiUsage = pgTable("ai_usage", {
  id: id(),
  userId: text("user_id").notNull().references(() => user.id),
  scanId: uuid("scan_id"),
  detachedQuotaId: uuid("detached_quota_id"),
  requestId: uuid("request_id").notNull().unique(),
  provider: provider().notNull(),
  model: text().notNull(),
  billingMode: billing("billing_mode").notNull(),
  operation: operation().notNull(),
  status: usageStatus().notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  reservedCost: numeric("reserved_cost"),
  estimatedCost: numeric("estimated_cost"),
  currency: text(),
  createdAt: created(),
}, (t) => [
  foreignKey({ name: "usage_scan_owner", columns: [t.userId, t.scanId], foreignColumns: [scans.userId, scans.id] }),
  index("usage_quota").on(t.userId, t.billingMode, t.createdAt, t.status),
  check("valid_reservation", sql`${t.reservedCost} > 0 and ${t.reservedCost} < 'Infinity'::numeric`),
  check("nonnegative_usage", sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.estimatedCost} >= 0 and ${t.estimatedCost} < 'Infinity'::numeric`),
]);

export const userSettings = pgTable("user_settings", {
  userId: owner().primaryKey(),
  preferredProvider: provider("preferred_provider"),
  billingMode: billing("billing_mode"),
  updatedAt: updated(),
});

export const tagCategory = pgEnum("tag_category", ["genres", "moods", "characteristics", "instrumentation"]);
export const tagSource = pgEnum("tag_source", ["ai", "personal"]);

export const dictionary = pgTable("tags", {
  id: id(),
  category: tagCategory().notNull(),
  name: text().notNull(),
  vocabularyKey: text("vocabulary_key"),
  vocabularyLabel: text("vocabulary_label"),
  provenance: text(),
  active: boolean().default(false).notNull(),
}, (t) => [
  unique("vocabulary_identity").on(t.category, t.vocabularyKey),
  check("vocabulary_membership", sql`(
    ${t.vocabularyKey} is null and ${t.vocabularyLabel} is null and ${t.provenance} is null and not ${t.active}
  ) or (
    ${t.vocabularyKey} is not null and length(${t.vocabularyKey}) > 0
    and ${t.vocabularyLabel} is not null and length(${t.vocabularyLabel}) between 1 and 80
    and ${t.provenance} is not null and ${t.provenance} in ('musicbrainz','deeg-curated')
  )`),
  unique("canonical_tag").on(t.category, t.name),
  unique("tag_category_id").on(t.category, t.id),
  check("valid_tag_name", sql`length(${t.name}) between 1 and 80`),
]);

export const tagAliases = pgTable("tag_aliases", {
  category: tagCategory().notNull(),
  alias: text().notNull(),
  tagId: uuid("tag_id").notNull(),
}, (t) => [
  unique("category_alias").on(t.category, t.alias),
  foreignKey({ columns: [t.category, t.tagId], foreignColumns: [dictionary.category, dictionary.id] }),
]);

// The legacy trigger still consumes every tag_aliases row. Stage reviewed aliases separately.
export const vocabularyAliases = pgTable("vocabulary_aliases", {
  category: tagCategory().notNull(),
  alias: text().notNull(),
  vocabularyKey: text("vocabulary_key").notNull(),
  kind: text().notNull(),
  provenance: text().notNull(),
  active: boolean().notNull(),
}, (t) => [
  unique("vocabulary_alias").on(t.category, t.alias),
  foreignKey({ name: "vocabulary_alias_target", columns: [t.category, t.vocabularyKey],
    foreignColumns: [dictionary.category, dictionary.vocabularyKey] }),
  check("valid_vocabulary_alias", sql`length(${t.alias}) between 1 and 80
    and ${t.kind} in ('name','search-hint','untyped','curated','inline')
    and ${t.provenance} in ('musicbrainz','deeg-curated')`),
]);

export const vocabularyVersions = pgTable("vocabulary_versions", {
  version: text().primaryKey(),
  digest: text().notNull(),
  appliedAt: time("applied_at").defaultNow().notNull(),
}, (t) => [
  check("vocabulary_digest", sql`${t.digest} ~ '^[0-9a-f]{64}$'`),
]);

// Scoring uses revision-matched projections. Legacy labels remain available for display and editing.
export const insightVocabulary = pgTable("insight_vocabulary", {
  insightId: uuid("insight_id").primaryKey().references(() => albumInsights.id, { onDelete: "cascade" }),
  revision: uuid().notNull(),
  version: text().notNull().references(() => vocabularyVersions.version),
  ai: jsonb().notNull(),
  personal: jsonb(),
  genreOverride: text("genre_override").notNull(),
}, (t) => [
  check("vocabulary_projection", sql`jsonb_typeof(${t.ai}) = 'object'
    and (${t.personal} is null or jsonb_typeof(${t.personal}) = 'object')
    and ${t.genreOverride} in ('none', 'changed', 'cleared', 'review')`),
]);

export const insightTags = pgTable("insight_tags", {
  insightId: uuid("insight_id").notNull().references(() => albumInsights.id, { onDelete: "cascade" }),
  tagId: uuid("tag_id").notNull().references(() => dictionary.id),
  source: tagSource().notNull(),
  field: text().notNull(),
  position: integer().notNull(),
}, (t) => [
  unique("insight_tag_assignment").on(t.insightId, t.source, t.field, t.tagId),
  check("tag_field", sql`${t.field} in ('genres','subgenres','moods','characteristics','instrumentation')`),
]);

export const snapshots = pgTable("album_metadata_snapshots", {
  albumId: uuid("album_id").primaryKey().references(() => albums.id, { onDelete: "cascade" }),
  groupId: uuid("group_id").notNull(),
  releaseId: uuid("release_id"),
  generation: uuid().notNull(),
  version: integer().notNull(),
  status: text().notNull(),
  projection: jsonb(),
  attemptedAt: time("attempted_at").notNull(),
  fetchedAt: time("fetched_at"),
  retryAt: time("retry_at").notNull(),
  failures: integer().notNull().default(0),
}, t => [
  check("snapshot_status", sql`${t.status} in ('pending','complete','empty','failed','ambiguous')`),
  check("snapshot_release", sql`(${t.releaseId} is null) = (${t.projection} is null)`),
]);

const snapshotId = () => uuid("album_id").notNull().references(() => snapshots.albumId, { onDelete: "cascade" });
export const albumCredits = pgTable("album_credits", {
  albumId: snapshotId(),
  scope: text().notNull(),
  sourceId: uuid("source_id").notNull(),
  artistId: uuid("artist_id").notNull(),
  name: text().notNull(),
  roleId: uuid("role_id").notNull(),
  instrumentId: uuid("instrument_id"),
  position: integer().notNull(),
}, t => [
  unique("credit_identity").on(t.albumId, t.scope, t.sourceId, t.artistId, t.roleId, t.instrumentId).nullsNotDistinct(),
  index("credits_by_artist").on(t.artistId, t.roleId, t.albumId),
  check("credit_scope", sql`${t.scope} in ('release','recording')`),
]);

export const albumWorks = pgTable("album_works", {
  albumId: snapshotId(),
  recordingId: uuid("recording_id").notNull(),
  workId: uuid("work_id").notNull(),
  title: text().notNull(),
}, t => [
  unique("work_identity").on(t.albumId, t.recordingId, t.workId),
  index("albums_by_work").on(t.workId, t.albumId),
]);
