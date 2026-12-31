# Record shop map

**Status** — Phase 1 adds database and validation support in migration `0017_shop_locations`. The migration has been applied locally and in production. Phase 2 adds [operator tools](../guides/shops.md#location-coverage-and-review) for coverage, exports and reviewed imports. Phases 3A and 3B cover [local matching and operator review](../guides/shop-locations.md). Migration `0018_overture_shop_locations` adds Overture as a source. The local and production exports confirm the Phase 3 selections and Phase 5 imports. Phase 4 adds location research to the shop skill. Phase 6 adds a directory map available by default. Wider verification and rollout remain pending.

Add **List / Map** to **Discover → Record shops** for guests and signed-in listeners. Someone planning a trip can choose a city, see where shops cluster, zoom to a street and open a branch profile or directions. Keep List as the default and preserve the [existing shop experience](../product/record_shops.md).

## Architecture and cost

| Component | Choice |
| --- | --- |
| Renderer and clustering | [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/examples/create-and-style-clusters/) with client-side GeoJSON clustering |
| Street map | [OpenFreeMap](https://openfreemap.org/quick_start/) public vector tiles and Positron style |
| Coordinate research | Local OpenStreetMap and Overture Places extracts, branch evidence and operator review |
| Storage | Existing PostgreSQL shop registry and Drizzle migrations |
| Maintenance | Existing [shop CLI](../guides/shops.md) and [research skill](../../.agents/skills/deeg-shop-research/SKILL.md) |
| Target additional recurring service cost | **$0/month** |

OpenFreeMap currently allows commercial use without a key or per-request billing. Its public service has [no uptime guarantee](https://openfreemap.org/). Check its [terms](https://openfreemap.org/tos/) and attribution requirements before rollout. Keep the style URL configurable and retain List if the map fails. Use no paid fallback, new server, PostGIS, recurring geocoding job or runtime geocoder. Budget operator time for research and verification.

## Phase 1 — Database and validation

Extend [shops](../../src/db/schema/app.ts) with a reviewed, additive Drizzle migration. Existing rows start with all four fields null.

| Column | PostgreSQL type | Purpose |
| --- | --- | --- |
| `latitude` | `double precision` | WGS84 latitude from −90 to 90 |
| `longitude` | `double precision` | WGS84 longitude from −180 to 180 |
| `location_source` | `text` | `openstreetmap`, `overture`, `official_website` or `manual` |
| `location_verified_at` | `timestamptz` | Time of operator confirmation |

Enforce complete locations or all-null fields in PostgreSQL. Validate coordinate pairs and allowed sources with Zod. Reject non-finite numbers, out-of-range values and placeholder pairs such as (0, 0). Generate verification times on the server. Keep evidence URLs and detailed notes in the review files.

| Event | Location behaviour |
| --- | --- |
| Register without a verified location | Keep the shop in List and include it in the missing-location report |
| Register with a verified location | Save the pair, source and verification time |
| Rename or update contacts | Preserve the location |
| Change address, city or country | Clear the old location unless a replacement is verified in the same operation |
| Correct a pin | Update only location fields and the row modification time |
| Deactivate | Preserve location and history, remove the branch from results |
| Reactivate | Review any stale location before displaying the pin again |

Keep location verification independent of listing and contact verification. The current [registration script](../../scripts/register-shop.mts) refreshes listing and link timestamps on detail edits. Coordinate-only changes need a separate write path that leaves those timestamps untouched.

## Phase 2 — Operator tools

Extend List, Register, Edit and JSON import while keeping the five-field registration shortcut. Add **8. Location coverage report** and **9. Review and import coordinates** to the management menu.

- Report active public shops, verified locations, missing locations and coverage by city. Account for inactive branches separately. Export only the fields needed for research.
- Accept optional `latitude`, `longitude` and `locationSource` together on new registrations. Support explicit removal in Edit. Preserve omitted fields on patches unless a relocation invalidates them.
- Preview changes before approval. Reject duplicate or unknown UUIDs and stale address matches. Compare the current address and modification time against the original research export before preview, then retain the transaction and concurrent-change checks at save time.
- Keep offline file validation, all-or-nothing confirmation and the current 100-row batch limit. Identical location imports should make no changes.

Illustrative new registration

```json
{
  "name": "Example Records",
  "address": "1 Example Street",
  "neighbourhood": "Centre",
  "city": "Thessaloniki",
  "country": "Greece",
  "latitude": 40.63412,
  "longitude": 22.94155,
  "locationSource": "openstreetmap"
}
```

Illustrative coordinate-only patch for an existing branch

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "latitude": 40.63412,
  "longitude": 22.94155,
  "locationSource": "openstreetmap"
}
```

## Phase 3A — OpenStreetMap matching and review

Historical local research files contained 96 entries across 90 distinct Greek address, city and country combinations, with no database UUIDs. These figures describe the research files only. Establish actual counts from each current registry. Pilot the workflow on a small mix of Athens and Thessaloniki branches before processing the full registry.

### Export and match

1. Have the operator export the local and production registries separately. Include UUID, slug, name, address, neighbourhood, city, country, active status, location fields and modification time. Exclude credentials, activity and account data. Keep the private test branch out of public research.
2. Download a current [Geofabrik Greece extract](https://download.geofabrik.de/europe/greece.html) and any other regional extracts required by the registry. Record the extract date. Use local files for batch research to avoid sending the directory to a third party. Avoid automated calls to the [public Nominatim service](https://operations.osmfoundation.org/policies/nominatim/).
3. Build an operator-only matching utility outside the deployed application. Review any local processing tools first. Match business points, addresses, entrances and buildings. Reuse [Greek city normalization](../../src/lib/shop-location.ts) and consider accents, Greek and Latin spellings, street abbreviations, house numbers, units and multiple branches.
4. Save candidates and evidence for review. Keep the source address and export timestamp associated with each UUID. Never write matches directly to the database.

| Evidence | Review action |
| --- | --- |
| Business name and full address agree | Check the exact branch and storefront |
| Exact street, number and city | Verify the building or entrance |
| Building polygon at the address | Confirm the appropriate point for the shop |
| Several matches or shared premises | Resolve branch identity and unit manually |
| Conflicting current addresses | Investigate a move or closure |
| Street, neighbourhood or city only | Reject the approximate point |
| No reliable match | Research manually and document any remaining uncertainty |

### Review and resolve gaps

Provide an optional local MapLibre map for investigating ambiguous matches. Filter by match category, inspect each point at street level, compare the registered address with the evidence, and accept, correct or reject the location. Manual exports are optional. Keep this tool local to the operator.

For unresolved shops, check the business's own current address, alternative spellings and the corresponding building on open mapping data. Use explicit coordinates published by the business only where reuse is permitted. Never guess a point or copy coordinates from a service that restricts reuse. Follow the [OSM geocoding guidelines](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Geocoding_-_Guideline) and [attribution and licence requirements](https://www.openstreetmap.org/copyright).

Keep registry exports, candidates, approved patches, unresolved cases, review notes and coverage reports under Git-ignored `shop-reviews/locations/`. Separate local and production files. Keep extracts and working data out of Git.

**Exit check** — Assess every branch and measure candidate coverage separately from verification. Document a reason for each gap and keep unresolved shops in List without a pin.

## Phase 3B — Compare Overture Places with OpenStreetMap

Keep MapLibre and OpenFreeMap. Use [Overture Places](https://docs.overturemaps.org/guides/places/) as an additional independent business dataset for operator research. Download a dated regional extract. Keep all matching local, with no hosted geocoder or recurring infrastructure. Preserve release, feature ID, provider, [licence](https://docs.overturemaps.org/attribution/), status and evidence with each suggestion.

- Start with 23 registered branches and 67 pending registrations. The two registry exports describe the same 23 branches. Compare each environment separately, counting each physical branch once in the combined report.
- Reassess the 39 gaps and cross-check the 51 OSM leads. Compare names, Greek and Latin variants, complete street numbers, municipalities and distances. Mark conflicting addresses, closed businesses, weak matches, shared premises and geographic outliers. Overture confidence measures existence, not storefront accuracy.
- Keep OSM evidence intact. Show both sources, distances and review reasons in local reports and maps. Separate new leads from corroboration, disagreements and unresolved rows. Use the normal CLI confirmation for imports. Export only the chosen point and correct source with the original UUID or registration fields.
- Extend validation and the database constraint with `overture`. Test upgrades locally and leave the production migration to the operator. No backfill or registration in this phase.

## Phase 3C — Investigate remaining gaps individually

**31 December 2026 research pass** — The import files include coordinates for 89 of 90 shops. All 23 registered branches have points, as do 66 of 67 proposed registrations. The selections include 59 shop locations, 26 building or address points and four nearby street references. Superfly Records in Volos stays in List without a pin. No data has been imported.

Choose the best supported position for each branch. Prefer the shop, then its building or address. If a documented neighbouring address places the shop on a short stretch of the correct street, a nearby point on that street is acceptable. Keep the actual shop address for directions. Omit coordinates if the evidence supports only a broad area or risks identifying a different branch. Never fabricate a house number, interpolate a missing address or copy restricted mapping data.

Record source, date and precision in the batch notes. The normal CLI preview and confirmation are the only approval step. There is no separate map review or shop outreach requirement. Verification time records acceptance for directory use and does not guarantee entrance accuracy. Aim for at least 90% coverage of active public shops at launch.

The Git-ignored `shop-reviews/locations/phase-3c.md` links to the three `proposed-3c.json` files and their evidence. Use the registration batch for new shops and the target environment’s UUID file for existing shops.

## Phase 4 — Update the shop research skill

The [deeg-shop-research skill](../../.agents/skills/deeg-shop-research/SKILL.md) includes location research for registrations, refreshes and city batches. The [local workflows](../guides/shop-locations.md#choose-a-research-command) cover missing locations, independent checks of existing pins and relocations.

1. Confirm the physical branch and current address using local-language and Latin spellings. Continue existing contact checks when relevant.
2. Compare OSM and Overture Places with official branch evidence. Record a confidence assessment with reasons, choose the best supported point using Phase 3C and document disagreements.
3. Include the coordinate pair and source together in proposed JSON. For existing shops use only the operator-supplied UUID from the intended environment. Flag moves and missing evidence separately. Omit coordinates when no useful point is supported.
4. Record the address, match type, coordinates, evidence URL, date checked, and uncertainty in the batch notes.
5. Run `pnpm shops --check <file>` on nonempty patches. Leave approval, import and status changes to the operator. The skill must never use credentials or connect to production.

## Phase 5 — Register new shops and backfill existing branches

**Completed imports** — The 31 December 2026 exports each show 90 active shops and 89 locations (98.9%). Both registries match the selected coordinates and sources. The original 23 UUIDs and slugs were preserved in each environment. Superfly Records in Volos remains without coordinates. No repeat import is needed.

For future batches, start locally and use fresh exports for each environment.

1. Follow the [migration workflow](../guides/database-migrations.md). Check the target, review SQL and confirm recovery options before applying the additive migration.
2. Capture a fresh registry snapshot including prior location values. Reconcile approved points against the correct environment's UUIDs and current addresses. Re-review changed rows.
3. Reconcile the 67 proposed registrations against fresh exports, including inactive branches. Review contacts and locations before registering approved new branches through option 4. Use option 9 for existing UUIDs. Validate each file, inspect previews and confirm each batch through the CLI. Never create replacements for existing branches.
4. Compare coverage and before/after values. Verify that UUIDs, slugs, contacts, contact verification dates, active status, scan associations, digs, Want and Have data and visibility are unchanged.
5. For production, follow the existing temporary access and host verification procedure. Remove temporary access afterwards. Retain the protected snapshot for a reviewed location-only rollback, including restoration of previously null locations.

## Phase 6 — Interactive directory

The [map](../../src/features/shops/shop-map.tsx) loads on demand when someone opens Map. It is shared between the [signed-in directory](../../src/features/shops/directory.tsx) and [guest directory](../../src/features/shops/public-shops.tsx). Respect the existing Discover release switch and directory routes. Reuse the current filtered results, shop profiles and Directions links. Add verified coordinates to the existing directory responses through explicit field selection. No separate map API is needed.

### Interaction

- Put **List / Map** beside the heading. Support `?view=map` and preserve search and city filters across switches. Restore map position when returning from a shop profile.
- Fit all matching verified branches on first open or filter changes. Centre a single match at street level. Panning leaves filters unchanged. **Show all results** refits the current matches.
- Use muted Positron styling, vinyl-inspired pins, accent-coloured numbered clusters and a highlighted selection. Check Overture source notices and keep map attribution visible, including when a sheet is open.
- Build GeoJSON in longitude, latitude order. Count each matching branch once. Tap a cluster to zoom to its expansion level. Offer a selectable list when branches still overlap at maximum zoom.
- Open a desktop popover or mobile bottom sheet with name, address, neighbourhood, city, **View shop** and **Directions**. Keep the selected pin visible. Show last visit, discoveries and Want counts only to the authenticated owner. Keep **Start digging** on the profile. Browsing never changes the active session.
- Show coverage when some matches lack pins. Distinguish no search results from no verified locations. Offer retry and List on tile failure. Retain List when offline or WebGL is unavailable.

### Privacy and structure

Load map resources only on opening Map. Explain that tile requests expose the browser IP and viewed area to the provider. Request no GPS permission. Keep shop identifiers, search text and private activity out of provider requests. Keep private statistics in authenticated React state and enforce existing visibility rules on the server.

The [view switch](../../src/features/shops/shop-view-switch.tsx) keeps return state within Discover. The [MapLibre renderer](../../src/features/shops/shop-map-layers.ts) clusters [anonymous GeoJSON points](../../src/lib/shop-map.ts) and shares one responsive details panel across screen sizes.

## Phase 7 — Verification

| Area | Checks |
| --- | --- |
| Unit tests | Bounds, missing pairs, invalid sources, coordinate order, matching, filtering and cluster counts |
| Integration tests | Registration, coordinate-only edits, relocation, duplicate and stale patches, rollback, idempotency, timestamps, account isolation and private branch visibility |
| Playwright | Desktop and mobile, public Discover on and off, guests and signed-in users, filter persistence, clusters, overlapping shops, keyboard navigation, focus, history, tile failures and unsupported WebGL |
| Network | Controlled tile fixtures in automation, no live provider dependency, no map traffic in List, no private fields in tile requests |
| Manual | Real phones, gestures, Greek labels, pin accuracy, attribution and sheet placement |
| Data quality | Counts by city and status, missing locations, geographic outliers, shared points and changed addresses |

Run the repository checks with Turbopack and repeat relevant browser scenarios with public Discover enabled.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm test:e2e
PUBLIC_DISCOVER_ENABLED=true pnpm test:e2e
```

## Phase 8 — Documentation and rollout

Update [Product](../PRODUCT.md), [record shops](../product/record_shops.md), [operator instructions](../guides/shops.md), [Database](../DATABASE.md), [API](../API.md), [Security](../SECURITY.md), [Architecture](../ARCHITECTURE.md) and [Testing](../TESTING.md) as the corresponding work lands. Document the configurable map style URL in [Setup](../SETUP.md).

After the local pilot and tests, check current coverage and verify both directories. Confirm List remains available if Map fails. Keep the directory and verified locations intact.

## Completion checklist

- [x] Every existing branch assessed and every unresolved location documented.
- [ ] Verified active public branches appear at the selected positions.
- [ ] Local and production updates checked independently with unrelated data preserved.
- [x] CLI supports correction and the research skill covers future shops.
- [ ] List and Map work for both audiences with correct visibility and private activity.
- [ ] Clusters, popovers, sheets, navigation and failure handling verified.
- [ ] Automated checks and real-device review completed.
- [ ] No paid mapping service or additional recurring service charge introduced.

## Outside this release

Defer user geolocation, nearby recommendations, distance calculations, walking itineraries, visited filters, offline map downloads, public editing and additional hosted infrastructure.
