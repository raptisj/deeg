# Testing

Follow the [local checks](../README.md#checks). Use disposable local databases and mocked external services. Keep production credentials and paid requests out of automated tests.

The [vocabulary CLI](guides/vocabulary.md) has offline checks in `tests/vocabulary.test.ts`. Run `pnpm test:integration` to exercise the 0011 upgrade, read-only previews, concurrent seeds, stable IDs, rollback, retirement and version safeguards in an isolated local database. No production commands or credentials are needed.

The Phase 3 tests in `tests/insight-backfill.test.ts` and `tests/integration/insight-backfill.test.ts` cover ordered matching, caps and duplicates, uncertain aliases, explicit genre clears, malformed input, seeded 0012 upgrades, ownerless rows, separate account edits, dictionary drift, interrupted batches, locked rows, idempotency, invalidation and deletion. They compare original records, associations and usage counts before and after the CLI run.

Phase 3.1 checks the read-only CLI modes, approved drum mapping, candidate isolation, privacy and cross-record recurrence in `tests/vocabulary-diagnostics.test.ts` and the backfill tests. Integration tests exercise multi-page reports before and after projection writes and reject dictionary drift.

Candidate comparison tests verify the original 0.1.0 digest, unchanged genres, alias recovery, five-tag displacement, empty denominators, privacy and read-only flags. The backfill integration fixture compares 101 owned interpretations across versions, checks that the database and source records remain unchanged, and rejects missing seeds and dictionary drift. See the [comparison guide](guides/vocabulary.md#compare-a-candidate-before-seeding).

## Saved interpretation compatibility

Run `pnpm test` for the legacy and replacement schemas and editor change detection. Run `pnpm test:integration` for the seeded, disposable PostgreSQL scenarios. The tests use `enrich_v2` alongside saved `enrich_v1` records and mock both provider SDKs. They check selection order, distinct candidates, restore, stale revisions, account and model isolation, all five mapped sections, missing and malformed mappings, partial edits, and provider and usage counts. Run `pnpm build` then `pnpm test:e2e` to check desktop and mobile overflow, editing and restore against a disposable seeded database.

## Controlled enrichment and editing

Run `pnpm vocabulary:measure` without arguments for an offline preview. Automated checks never use the live measurement option. Unit tests cover the shared provider payload, five-item schemas and UUID-only edits. The browser checks verify genre source text and restore wording. Integration tests exercise active alias search past the former 1,000-row limit, rejected writes, private labels, normalization, compatibility with existing reservations and preservation of independent work connections. The desktop and mobile album test checks paginated browsing, keyboard selection, unselected search text, direct API rejection, the five-tag limit and expansion on narrow screens.

Run `pnpm exec vitest run tests/genre-cap.test.ts --reporter verbose` to reproduce the genre comparison. The same 22 existing synthetic pairs plus four dense pairs are scored twice. Both variants keep the 30-point genre weight, two-category requirement and 33-point cutoff. Alternating starts with Genres and discards duplicates before taking five.

| Genre policy | Expected matches retained | Missed | False positives |
| --- | ---: | ---: | ---: |
| Distinct union | 11 | 2 | 0 |
| Alternating five | 10 | 3 | 0 |

Keep the union. The capped variant lost a match relying on later shared styles. These fixtures test behavior and do not estimate real-world relevance.

## Coverage by area

| Area | Cases to check |
| --- | --- |
| Accounts | Verification, reset, expired sessions, foreign origins and attempts to access another account’s records |
| Database | Fresh install, upgrade with existing records and repeated migrations |
| Scanning | Invalid images, ambiguous matches, manual selection, retries and provider outages |
| Billing | Tampered keys, concurrent reservations, daily limits and duplicate requests without duplicate charges |
| Albums | Incomplete metadata, insight reuse, private edits, restoring originals and library-only access |
| Library | Repeat scans, unique entries, Want and Have filters, status changes, search, filtered totals, Load more, refresh and album return at the same scroll position, independent deletion and refresh across sessions |
| Browser | Keyboard navigation, mobile and desktop layouts, offline recovery and private cache isolation |

## Additional checks

- Stop the dev server before running `node scripts/test-db.mjs local-auth`. After building, run `node scripts/test-db.mjs password-only` for password access without email delivery.
- To exercise optional features, run `SHOW_BYOK=true pnpm test:e2e` and `TEST_COVER_ART=true pnpm test:e2e` separately.
- Check installation, camera capture and gallery selection on real iOS and Android devices. See [release checks](PROD.md).

## Related discoveries

Run `pnpm exec vitest run tests/similarity.test.ts` to check the cutoff, missing tags, duplicate matches and tie-breaking. Without the decade bonus, the rhythm and percussion pair falls below 33 in all modes. The partial bebop and mood match also falls below 33 in legacy mode. The [synthetic examples](../tests/similarity-examples.ts) cannot establish listener preferences.

The browser harness enables the three credit switches with an empty MusicBrainz User-Agent, preventing external requests. It exercises seeded Library-only credits and related links in both viewports. Integration tests start with the switches off and opt in per scenario. See [credit tests](../tests/credits.test.ts) for edition selection, queue priority, role and work matching, sound parity and deterministic ordering. Synthetic evidence cannot establish real catalogue coverage or recommendation quality.

## Record shops

Exercise [the map scenario](../tests/e2e/shop-map.spec.ts) in the disposable browser suite with the default style URL. Run with public Discover both on and off. Playwright intercepts the style request and supplies a local background.

Check coordinate bounds, incomplete pairs, invalid sources and placeholders in Zod and PostgreSQL. Integration tests upgrade an existing branch, correct a pin without refreshing contacts, reject stale writes and exercise moves, deactivation and reactivation.

Check coverage across Greek city aliases, inactive branches and the private test branch. Exercise menu exports and coordinate-only imports with stale addresses, mismatched environments, unchanged coordinates, concurrent edits and cancelled batches.

Test file structure with `pnpm shops --check PATH`. For local and simulated production imports, verify that every change is previewed before one batch confirmation and that cancellation writes nothing. Cover generated slug collisions, invalid links, UUID patches, explicit removal, cancellation, concurrent changes and status changes. Verify multiple links leave discovery counts unchanged.

Production registration tests mock Keychain and database access. Local integration tests register temporary branches and check identity conflicts, attribution, account isolation and Want counts. Playwright uses the disposable suite database for the picker, draft restoration, History corrections, Discover, album return and session activation. On a real phone, try switching between two branches and scanning without a shop after ending the session.

### Map rollout

- Compare fresh local and production exports independently against the [location criteria](guides/shop-locations.md#location-criteria). Check coverage by city and status, missing pins, shared points, outliers and changed addresses. Verify active public pins against the approved positions.
- For coordinate updates, compare each environment with its own snapshot. Verify that branch IDs, slugs, contacts, verification dates, visibility, scan associations, digs and Library data remain unchanged. Keep the protected snapshot for rollback, including previously empty coordinates.
- Run the automated checks above. As a guest and as a member, check List and Map filters, branch visibility, private activity, clusters, overlapping pins, keyboard focus and back navigation. Verify that List works after tile or WebGL failure.
- On real phones, check gestures, Greek labels, pin accuracy, detail sheet placement and attribution. Confirm List makes no tile requests, Map sends no private fields to providers and the configured style introduces no recurring charge.

## Automatic digs

- [Grouping tests](../tests/integration/dig-scenarios.ts) exercise PostgreSQL with private accounts, gap boundaries, repeated albums, shop changes, corrections, cursors and a 10,000-scan timeline. The synthetic fixture uses the disposable integration database.
- [Browser scenarios](../tests/e2e/discovery.spec.ts) cover Home expiry, failed reads, History view changes, detail paging, list layout, album return and shop links on desktop and mobile.
- When changing grouping, check a visit that crosses local midnight and a same-day return to a branch. Confirm the scanner selection is independent, a new confirmation refreshes Home and browsing digs creates no AI usage.

Remaining Playwright checks

- [ ] Follow a first scan through expiry and reopen the dig from History. Include a shop switch before scanning, an unassigned dig and two same-day visits. Verify mobile navigation, artwork fallback, album return position and History search.
- [ ] Check that Recent digs stays hidden during the first dig. After expiry or a confirmed scan at another branch, the previous dig should appear first. With four completed digs and one current, only the latest three completed digs should appear.
- [ ] Verify both Home archive links select the correct History view. Open a dig from each entry point, follow album and shop links and return. Check the mosaic with fewer than four covers and the date-only title for unassigned digs.

## Saved covers

- [ ] In Playwright, save three covers and complete one. Return an HTML 504 for one remaining manual search and a Deeg JSON 504 for the other. Check distinct messages, counts, suggestions and editable titles. Retry by title and double-tap Confirm. Verify one encounter per attempt and no extra recognition calls or charges, including with hosted allowance exhausted.
- [ ] On a phone, repeat title recovery over Wi-Fi and mobile data. Check that reload and reconnect preserve unexpired items without uploading and that sign-out clears them.

- [Home browser checks](../tests/e2e/saved-covers.spec.ts) compare immediate scan requests with empty, populated and paused queues. They exercise offline shop changes, interrupted uploads, failed writes, storage upgrades, tab coordination, billing changes, sign-out and metadata recovery.
- [Timeline scenarios](../tests/integration/dig-scenarios.ts) compare reverse confirmations and tied timestamps across History, Digs, Library and shop views. [Scan scenarios](../tests/integration/scan-scenarios.ts) check that retries and confirmation keep the initial capture time.
- On real iPhone and Android devices, check camera return, background suspension, expiry and storage pressure on an already loaded Home. Reopening or reconnecting must never submit a photo.

## Release-group genres

Run `pnpm test` for fixture-based lookup and parsing tests and `pnpm test:integration` for disposable PostgreSQL refresh, scoring, privacy, edit and restore scenarios. Run `pnpm build` then `pnpm test:e2e` to check genre attribution and original AI values on desktop and mobile. The browser suite checks genre display with synthetic rows and an empty MusicBrainz User-Agent. No live MusicBrainz or AI credentials are required.

## Ranking review

Run `pnpm vocabulary:evaluate` offline. The [suite](../tests/vocabulary-rollout.test.ts) freezes sound eligibility and ordered results with their sound and work reasons. It uses 22 synthetic calibration and validation pairs plus two four-candidate libraries covering dense tags and a less common style (zeuhl). OpenAI and Gemini are paired **simulated** inputs. The last library varies Drums versus Drum kit. No provider performance can be inferred.

The comparison uses identical candidates, timestamps, distinct recordings, fixed work evidence and expanded connections throughout. It keeps the genre union, weights and cutoff fixed. Legacy uses original spelling rules. Normalized resolves active identities and removes duplicates without truncation. Capped also retains the first five supported identities per section. The separate [genre union benchmark](#controlled-enrichment-and-editing) addresses a different limit.

### Local 0.2.0 results

| Fixture input | Mode | Sound eligible (+/− vs legacy) | Relevant shown | Precision@3 | Missed | False positives | Covered / 24 | Changed lists | Lost evidence |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| OpenAI | Legacy | 13 | 15 | .208 | 3 | 0 | 11 | 0 | 0 |
| OpenAI | Normalized | 13 (+3/−3) | 13 | .181 | 5 | 1 | 10 | 5 | 9 |
| OpenAI | Capped | 14 (+4/−3) | 12 | .167 | 6 | 2 | 10 | 6 | 15 |
| Gemini | Legacy | 12 | 15 | .208 | 3 | 0 | 11 | 0 | 0 |
| Gemini | Normalized | 13 (+4/−3) | 13 | .181 | 5 | 1 | 10 | 6 | 9 |
| Gemini | Capped | 14 (+5/−3) | 12 | .167 | 6 | 2 | 10 | 7 | 15 |

Sound eligibility counts all 30 pairs before ranking. Precision divides relevant final recommendations by 72 slots, counting unfilled slots as zero. Most libraries contain only one candidate, so compare deltas within this suite. Missed counts relevant candidates absent from the final list, including displacement at the three-result limit. Coverage counts nonempty lists. Changed lists count membership or order differences. Lost evidence counts distinct shared terms per candidate and category that disappear after accounting for resolved aliases.

**Review before activation.** Normalization loses the ambient/drone atmosphere pair, the sparse fingerpicked/lute pair and the dub/echo pair. It admits a weak genre and mood overlap. In the dense library the cap promotes a candidate sharing only jazz and Warm, displacing a relevant candidate while preserving the independent work connection. The zeuhl library has four relevant candidates for three slots. Review the missing descriptors, weak overlaps and ordering with listeners before changing the dictionary or cutoff.

### Using independently reviewed libraries

Prepare a local JSON array outside version control using permitted public examples. Have reviewers label relevance independently of the algorithm for the same candidate sets across both providers. Include sparse, dense, cross-genre and obscure examples with at least three candidates per library for precision review. Use pre-recorded tags only, without private records or credentials. This minimal example demonstrates the format.

```json
[{
  "target": {"artist":"A","year":"1970","openai":{"genres":["soul"]},"gemini":{"genres":["soul"]}},
  "candidates": [
    {"artist":"B","openai":{},"gemini":{},"work":true,"relevant":true}
  ]
}]
```

```sh
VOCABULARY_REVIEW_FILE=/absolute/path/review.json pnpm vocabulary:evaluate
```

Both provider objects and each candidate's boolean `relevant` are required. Omitted tag sections are empty. Each accepts up to twelve historical strings. Optional `artist` and `year` affect sound scoring. Use distinct artist codes for shared works. `work` models a qualifying shared work on different recordings and defaults to false. List candidates oldest first. The additional local reports use one-based library and candidate positions. Review `sound`, `gained`, `dropped`, `lost`, final reasons, misses and false positives against the same positions. Review snapshot differences individually before accepting any future baseline change.

### Phase 7 local checks

Lint, typecheck, Turbopack build, Drizzle check, vocabulary validation and offline prompt measurement passed. Vitest passed 176 unit and 75 integration tests. Playwright passed 73 scenarios with one intentional mobile hover skip. The browser checks include a 360px touch viewport, clipboard paste, alias selection, prose-only saves with overflow, all five populated groups, restoration and refreshed explanations. The integration suite rolls back 0012–0014 in a disposable transaction, checks retained history, exercises repeated seeds and verifies a paused cache miss creates no enrichment usage. The optional JSON workflow was smoke-tested with a synthetic file. No production execution, live measurements or human review took place.

## Public Discover rollout

1. Verify [trusted ingress and origin protection](SETUP.md#public-record-shops) before enabling guest shops. In a controlled environment, test shared Wi-Fi, varied URLs and simultaneous cold requests from multiple addresses. Measure render latency and database load. Check that signed-in flows stay responsive and that replicas coordinate limits and cache invalidation.
2. Run the guest, album and city checks below. Open the same links as a guest and two members on desktop and mobile. Check sign-in returns, HTML, APIs, previews and caches for private activity. Public requests must trigger no server enrichment. Verify that closures remove public links and preserve private history.
3. Check direct links, canonical metadata, sitemap entries and removal after cache expiry before indexing. City guides follow the shop switch. Pilot [public albums](SETUP.md#public-albums) separately after verifying provider display rights. With cold caches, check that accounts share one URL per eligible release group and that identically named groups remain distinct.
4. Compare directory visits, directions clicks, album exploration and completed **Start digging** actions with the previous period using only approved aggregate measurements. Report sample sizes. Stop expansion if private activity leaks or browsing triggers enrichment. For a privacy incident, disable the affected switch, purge cached responses and verify sitemap removal and continued private access.

## Guest shop directory

Run the browser suite against the local production build with `PUBLIC_DISCOVER_ENABLED=true pnpm test:e2e` and leave `DISCOVER_CLIENT_IP_HEADER` unset. The guest tests seed disposable branches, inspect the initial HTML and canonical URL, verify private branches and unverified contacts stay hidden, and check sign-in returns, private API failure and throttling. Repeat with the flag off to check the original dashboard redirect. Do not send test traffic to production.

In a local production build with a simulated trusted header, a one-minute check sent 600 requests to Discover with varying query strings from one test address. The server returned 69 successful responses and 531 HTTP 429 responses. A second address could still browse. The first recovered after a pause and an invalid configured IP value returned HTTP 503. Real ingress header handling and production capacity still need verification.

## Public album catalogue

Use the disposable browser suite with `PUBLIC_DISCOVER_ENABLED=true PUBLIC_ALBUMS_ENABLED=true TEST_COVER_ART=true pnpm test:e2e`. The album scenario follows a search result, checks canonical and preview metadata, follows a renamed URL, checks a saved thumbnail and cover, simulates a failed image, checks the public overview, genre and instrument tags and listening links, opens older credits with a freshness notice and verifies the sign-in return. It checks for unexpected browser traffic, new scans, insights and Library changes. Repeat with `TEST_COVER_ART=false` to check that no cover is requested. With only the shop flag enabled, the public catalogue and detail routes must return 404.

The integration suite covers release-group pagination, provenance, read-only credit snapshots and access via completed scans or Library entries. Unit tests cover stable URLs, malformed input and cache separation between searches.

## City guide

Run the disposable browser suite with `PUBLIC_DISCOVER_ENABLED=true pnpm test:e2e`. The guide scenario covers guest navigation, mobile width, directions, cross-neighbourhood walking links, canonical metadata and sitemap removal after a branch closes. Repeat with public Discover disabled to check that the guide stays unavailable.

## Local coordinate research

Use [the operator guide](guides/shop-locations.md) to prepare the local tools. Unit tests cover Greek address variants, house suffixes, city boundaries, shared locations, private branch exclusion, export identity and untrusted evidence. With a disposable snapshot, check that the review opens without tile requests, changing a candidate updates the marker, rejected rows stay out of approved exports and the exported batch passes `pnpm shops --check PATH`. For Overture comparisons check distance bands, aliases, competing features, closed businesses and missing licences. Confirm that conflicting suggestions cannot be accepted directly. Check that the selected source survives export and option 9 import. Keep real decisions separate from tests.
