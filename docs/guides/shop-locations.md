# Review record shop locations

These operator scripts work from [option 8 exports](shops.md#location-coverage-and-review). They read files locally and have no database connection. Run them from the repository root. Keep the unmodified exports, working files, review notes and approved files in Git-ignored `shop-reviews/locations/`. Separate local and production work. Never substitute a historical registration draft for a registry export.

## Choose a research command

The [shop research skill](../../.agents/skills/deeg-shop-research/SKILL.md) checks locations during registration and refresh. Use the dated local indexes below for Greece. Keep the original option 8 export unchanged.

| Task | Local workflow |
| --- | --- |
| New shops or city batch | [Draft matching](#research-unregistered-branches) with no IDs or coordinates in the initial draft. Compare against active and inactive branches. |
| All missing pins | [Registry matching](#run-a-pilot-and-review-the-full-registry) with `--all`. Already verified and inactive branches are skipped. |
| Selected branches, independent checks or moves | Use `recheck.mts` below. This includes already verified branches. |

For the first two workflows, append [`--places`](#compare-overture-places) to compare Overture and OSM. The map is optional. Choose the best supported position using the [location criteria](#location-criteria) and document precision in the batch notes. The CLI confirms the entire import once.

For an independent check, create a UTF-8 array of 1–100 requests using real UUIDs from one export. Use just `id` to check the current listing. For a confirmed move or rename, include the changed fields from `name`, `address`, `neighbourhood`, `city` and `country`. Keep saved coordinates out of the request.

```json
[
  { "id": "550e8400-e29b-41d4-a716-446655440000" },
  { "id": "550e8400-e29b-41d4-a716-446655440001", "address": "New Street 14" }
]
```

Replace the example paths and choose a new output filename for each run.

```sh
root=shop-reviews/locations
node scripts/location-research/recheck.mts "$root/local/registry-LOCAL.json" \
  "$root/requests.json" "$root/extracts/places-RELEASE.ndjson" > "$root/recheck-local.json"
```

The output preserves each UUID, original address, proposed listing, extract versions and candidate evidence. Compare this evidence with the saved point before preparing a [minimal import](shops.md#json-contract). Keep a good existing pin if the new evidence is weaker. Never import the requests or evidence directly. A change to address, city or country clears the old pin unless the same patch supplies a replacement.

## Location criteria

Choose the best supported position for each branch.Prefer the shop, then its building or address. If a documented neighbouring address places the shop on a short stretch of the correct street, a nearby point on that street is acceptable. Keep the actual shop address for directions. Omit coordinates if the evidence supports only a broad area or risks identifying a different branch. Never fabricate a house number, interpolate a missing address or copy restricted mapping data.

Record source, date and precision in the batch notes. The normal CLI preview and confirmation are the only approval step. There is no separate map review or shop outreach requirement. Verification time records acceptance for directory use and does not guarantee entrance accuracy. Aim for at least 90% coverage of active public shops at launch.

The 31 December 2026 local and production exports each recorded 89 locations for 90 active shops. Superfly Records in Volos had no verified point. The imports are complete. Use fresh exports for [future checks](../TESTING.md#map-rollout).

## Prepare the Greek data

The Python tools and browser assets are separate from the application. This workflow uses Python 3.12, [pyosmium](https://docs.osmcode.org/pyosmium/latest/reference/File-Processing/) for OpenStreetMap objects and [Shapely](https://shapely.readthedocs.io/en/stable/manual.html#object.representative_point) for interior building points. Download the [Greece extract](https://download.geofabrik.de/europe/greece.html) once for both registries. No directory data goes to a geocoder. Keep the HTTP headers and dated extract for the review.

```sh
root=shop-reviews/locations
mkdir -p "$root/extracts" "$root/maplibre-5.24.2"
python3.12 -m venv "$root/tools"
"$root/tools/bin/pip" install --only-binary=:all: osmium==4.4.0 shapely==2.2.0 overturemaps==2.2.1
curl -fsSL -R -D "$root/extracts/greece.headers" https://download.geofabrik.de/europe/greece-latest.osm.pbf -o "$root/extracts/greece.osm.pbf"
"$root/tools/bin/python" scripts/location-research/extract.py "$root/extracts/greece.osm.pbf"
for asset in dist/maplibre-gl.js dist/maplibre-gl.css LICENSE.txt
do
  curl -fsSL "https://unpkg.com/maplibre-gl@5.24.2/$asset" -o "$root/maplibre-5.24.2/${asset##*/}"
done
```

The index uses the replication time embedded in the PBF. It includes named places, businesses, numbered addresses, entrances and valid closed ways. Entrances on an addressed outline can inherit its address and retain a link to the outline. Complex relations and invalid polygons are skipped. The matcher supports Greece. A branch outside Greece needs separate regional data and review.

## Run a pilot and review the full registry

Replace the example path with the actual export. Repeat for each environment.

```sh
registry=shop-reviews/locations/local/registry-EXAMPLE.json
node scripts/location-research/research.mts "$registry" --pilot
# Check the pilot evidence before continuing.
node scripts/location-research/research.mts "$registry" --all
```

The pilot takes up to three active branches missing locations in each of Athens and Thessaloniki. Each run prints the path to a local `review.html`. The output folder also holds `candidates.json`, `unresolved.json` and `coverage.json`. Coverage counts refer to the full input registry. Pending counts refer to the selected run. Regenerating the same run replaces these generated files. Use distinct filenames for operator notes.

Greek and Latin names, city aliases, abbreviations, house numbers and suffixes inform the search. The index includes level 7 municipal boundaries. Where available, the candidate and the place node must belong to the same municipality. Place nodes restrict the search to a radius of 3 km for suburbs and 7 km for larger places. These approximate limits can omit distant branches or include adjacent municipalities. A city label alone cannot generate a pin. Verify exact unit, entrance, current tenant and city, especially for shared premises, address ranges, variants and similarly named stores. A building point identifies a footprint. Check where the public enters.

## Review and export

1. Open the generated HTML file locally, leaving it in its generated folder. Select a match category and branch. Compare the registered details with each evidence item. The red pin marks the selected point. Numbered alternatives can be selected on the map or in the dropdown. Category filters overlap when a branch has several kinds of evidence.
2. **Load street map** requests [OpenFreeMap](https://openfreemap.org/quick_start/) Positron tiles in the browser. The provider receives your IP and viewed area. Branch records and notes stay local. The map uses [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js/releases/tag/v5.24.2). Evidence links open the corresponding OpenStreetMap objects.
3. Check the shop's current address and any alternative names. Click the map or enter coordinates to correct a point. Choose the appropriate source, supply a reusable HTTPS evidence URL and explain your decision. Use **Accept point** only after checking the exact branch. Use **Reject** with a reason for gaps or conflicting evidence. Never interpolate a house number or copy restricted coordinates. **Reset** clears a decision.
4. Decisions live in the open tab. Before closing, choose **Save review** for the complete JSON record, including pending and rejected cases. Choose **Export approved** separately for each batch of up to 100. Save beside the original review or move browser downloads there. Keep the source export unchanged. Run `pnpm shops --check PATH` on each nonempty approved file. Leave imports to the [operator workflow](shops.md#location-coverage-and-review) in the backfill phase.

Retain [OpenStreetMap attribution and ODbL information](https://www.openstreetmap.org/copyright) with the research data. Review the [OSMF geocoding guidance](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Geocoding_-_Guideline) before publishing derived data. Keep evidence and detailed notes outside application records.

## Attach address evidence

To include separately checked sources in the map, place `address-checks.json` in the generated folder and rerun the same command. Keep the export's exact `environment` and `exportedAt` fields and an `entries` array. Each entry contains the original `id`, `address` and `updated_at`, plus `checkedAt` (YYYY-MM-DD), an HTTPS `url` and a short `note`. The tool rejects stale entries, duplicate UUIDs and mismatched exports. Address evidence does not approve any coordinate.

## Research unregistered branches

For a separate registration draft of up to 100 branches, provide the draft followed by the current option 8 exports. Use the actual snapshot filenames.

```sh
node scripts/location-research/draft.mts shop-reviews/greece-2026-12-30.json \
  shop-reviews/locations/local/registry-LOCAL.json \
  shop-reviews/locations/production/registry-PRODUCTION.json
```

Open `shop-reviews/locations/drafts/greece-2026-12-30/review.html`. The draft stays separate from registry coverage. Same-city normalized name or address overlaps with any supplied snapshot or another draft entry are excluded for manual checking. Check alternative spellings and moves separately. Drafts must have no UUID or location fields.

**Export registrations** includes only accepted entries, keeping their public contacts and adding the confirmed coordinates and source. Review the contacts and run `pnpm shops --check PATH` before using option 4. Keep unconfirmed rows in the original draft. If a branch has since been registered, refresh the export and use the registered branch workflow.

## Compare Overture Places

Use the [Overture CLI](https://docs.overturemaps.org/getting-data/overturemaps-py/) in the research environment above. Choose an [available release](https://docs.overturemaps.org/getting-data/) and bounds covering the requested branches. The December sample covers this batch only. Keep the matching `.parquet.state` file with the download. Use a fresh filename for each release or region.

```sh
root=shop-reviews/locations
release=2026-12-16.0
base="$root/extracts/places-$release"
"$root/tools/bin/overturemaps" download --bbox=19.5,35,27.5,41.4 --release "$release" -f geoparquet --type=place -o "$base.parquet"
"$root/tools/bin/python" scripts/location-research/places.py "$base.parquet"
local_export="$root/local/registry-LOCAL.json"
prod_export="$root/production/registry-PRODUCTION.json"
for registry in "$local_export" "$prod_export"
do
  node scripts/location-research/research.mts "$registry" --all --places "$base.ndjson"
done
node scripts/location-research/draft.mts shop-reviews/greece-2026-12-30.json "$local_export" "$prod_export" --places "$base.ndjson"
```

The reduced index omits contacts and keeps named points with Greek or unspecified country. The comparison uses locality aliases and nearby OSM place centres (3.5 km for suburbs and 8 km otherwise). Missing country or locality, duplicate place names and neighbouring municipalities require special care. The original OSM reports stay intact. Each folder gets `comparison.json`, `comparison.md` and `review-3b.html`. Count a registered branch only once when combining environments.

- Filter by **new lead** for branches missing OSM evidence. Check each address, entrance and competing feature. A name match alone can still refer to a relocated branch.
- Compare distances to non-conflicting OSM points. The nearest eligible pair determines the distance band. Check all alternatives even if one pair is within 30 m. [Places confidence](https://docs.overturemaps.org/guides/places/) measures existence.
- An address conflict or separation over 100 m blocks direct acceptance of that suggestion. Closed, zero-confidence, geographically outlying or unrecognised licence records are withheld. Use independent evidence to resolve them or leave them pending.
- Save the full review with feature IDs, dates and [source licences and notices](https://docs.overturemaps.org/attribution/). Confirm the selected source before exporting a patch or registration. Apply migration `0018_overture_shop_locations` before importing Overture points. The production operator handles production migrations and imports.
