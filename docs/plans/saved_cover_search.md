# Saved covers and MusicBrainz search

**Status** — Manual title recovery, bounded album search and diagnostics implemented locally. Saved covers automatically broaden successful empty searches by default. Production rollout and real-device validation remain open.

## Incident review · 26 December 2026

Assuming Athens time, the photos were selected around 10:08 UTC and the screenshots show 12:07 UTC. The actual search time is unknown. Deployment `cd11b028` (source `24d47cd`) covered that interval. Available runtime logs began at 12:47 UTC. DigitalOcean rejected runtime and restarted-container log requests for the superseded deployment, which had no configured log forwarding. No incident request IDs or upstream timings were recoverable. The deployed manual GET had no completion event. Separate public catalog checks returned five HTTP 503s, which cannot explain the earlier phone responses.

**Goal** — Let someone finish a saved scan from the artist and title already recognized, even if the credit differs or a catalog request fails. Keep another potentially billable image recognition optional.

## What the two examples tell us

| Example | Observed in public API checks | What to establish next |
| --- | --- | --- |
| Impressions of Samos | The full manual query including “with The Giorgos Pappas Trio” returned zero. The same manual search using only the title returned [one release group](https://musicbrainz.org/release-group/e93c0e33-146f-443d-a107-0d06f5992625), credited to Greg Foat & Sokratis Votskos. The full structured request returned HTTP 503. | Reproduce the structured search against a healthy service. The [artist’s listing](https://gregfoat.bandcamp.com/album/impressions-of-samos) includes the trio, so a valid cover credit can still be too specific. |
| Someone I Love | Both structured and manual searches with Raphaël Melki returned zero. Title-only attempts encountered HTTP 503. | Check the original sleeve or label credit, then repeat title-only search when healthy. Leave catalog coverage and recognition accuracy unresolved until verified. |

The original screenshots show two successive states. In the current [saved-cover view](../../src/features/scanner/saved-covers.tsx), the recognition retry prompt can appear when a saved scan has no candidates. The timeout beneath it belongs to a subsequent manual search. [The client](../../src/features/scanner/submission.ts) shows that exact wording for an unexpected 408 or 504 response. A valid Deeg metadata timeout has different wording. Public API 503s demonstrate intermittent failures during testing but cannot establish what caused either phone request.

## Follow-up review

The later “Someone I Love” screenshots show partial word matches with different titles. Saved-cover title recovery shows normalized full title matches first and keeps partial matches in a collapsed list. The editable search still accepts a different artist or title. A shorter search hint in the original recognition call can help with guest credits and edition text. The screenshot does not establish a corrected artist or a catalog entry. Check a clear sleeve or label before drawing a conclusion.

## Production investigation

### Capture one occurrence

- [ ] Record the deployment, device/browser, network, local time with timezone and UTC time for **Review**, **Search** and **Confirm** separately. The saved timestamp is when the photo was selected. It may be hours before the failing search.
- [ ] On a controlled device, preserve the Network panel across navigation. Record method, path without query string, status, duration, response content type, safe Deeg error code and `X-Request-Id` when present. Distinguish the scan write, `GET /api/albums/search` and confirmation. A gateway response may lack a Deeg ID.
- [ ] Use **Search** with the existing text, then the title alone. Record candidate counts and whether the same saved item survives reload. Avoid **Retry recognition** during diagnosis.
- [ ] Keep photos, raw searches, full URLs, cookies, account identifiers, credentials, response bodies and unredacted HAR files out of logs and tickets.

### Inspect DigitalOcean

Use the authorized account and app ID from the [deployment guide](../deployment.md#check-the-existing-app). Start with recent runtime logs. For older incidents use retained logs covering the UTC window and the deployment active then.

```sh
doctl account get
doctl apps list-deployments "$DEEG_APP_ID" --format ID,Phase,Created
doctl apps logs "$DEEG_APP_ID" web --type run --tail 1000 |
  grep -E '"event":"(scan_request|scan_stage|musicbrainz_scan)"'
```

- [ ] Group events by `requestId`. Each HTTP action can have its own ID. Compare `scan_request` action, stage, outcome, status and elapsed time with the browser timeline.
- [ ] Follow `scan_stage` through recognition, `musicbrainz_search` and verification. A positive `candidateCount` counts AI suggestions. Only a **successful** search with `matchCount: 0` establishes an empty result. A failed stage can have partial matches.
- [ ] For `musicbrainz_scan`, inspect search versus lookup, attempt, upstream status, error code and retry delay. Shared requests log under the initiating ID. Missing upstream status alone cannot identify the cause.
- [ ] A `scan_request` at stage `gateway` is a browser report tied to a separate recovery request. Pair it with `recovery` under that ID. Manual GET searches do not use scan recovery and have no equivalent stage logs today.
- [ ] Compare available ingress/access records with browser timing and app completion. Check deployed timeout settings, restarts, CPU/memory, database connection waits and concurrent scan or enrichment traffic. If evidence is missing, record the gap and reproduce after adding diagnostics.

| Evidence | Next action |
| --- | --- |
| HTTP 200 with zero candidates | Compare full credit and title-only queries. Check cached empty results and their age. |
| HTTP 429 or 503 | Distinguish Deeg’s per-account limit, shared queue saturation and upstream rejection. Check cooldown and request volume. |
| Valid Deeg 504 with metadata timeout code | Inspect queue wait, provider duration and retry budget. |
| Unexpected 408/504, HTML or malformed response | Compare edge and app timings. Check whether Deeg completed after the browser timed out. Leave attribution open without corroboration. |
| Candidates visible but confirmation fails | Trace the repeated search and release-group verification separately. Check for expired cache, changed results or a mismatched selection. |

## Proposed changes in priority order

1. **Measure manual search first.** Add a structured completion event to the [search route](../../src/app/api/albums/search/route.ts) using its existing request ID. Include query mode, cache hit, queue wait, provider duration, retry count, candidate count, HTTP status, safe failure category and total elapsed time. Separate session and artwork/database time from provider time. Record low-cardinality categories only. Test redaction on success and failure.
2. **Make metadata recovery the primary action.** After a timeout, retry the same lookup with the saved suggestion. After an empty result, prefill the editable field with the title and use one **Search** button for submissions and retries. Keep **Retry recognition (may incur charges)** secondary when eligible. Preserve the suggestion and any prior candidates through errors, within the existing 24-hour lifetime. Never upload on reload or reconnect.
3. **Broaden successful empty searches conservatively.** Keep the exact structured search first. Try the title with a reliable lead artist, then title alone. Skip uncertain splits and duplicate queries. Keep manual title search available for existing saved covers. Stop at useful candidates or an error. Deduplicate by release-group ID. Rank using title, artist overlap and year. Normalize accents and punctuation for ranking only. Require confirmation for every broadened match, even a single result.
4. **Preserve confirmation integrity.** The [scan service](../../src/server/services/scans.ts) repeats a manual query during confirmation. Submit the exact successful query or retain server-derived candidates on the attempt for structured fallbacks. Reject unrelated IDs and verify the selected group before saving. Keep the existing strict automatic-match criteria.
5. **Bound the complete request.** Set an overall deadline below the verified ingress timeout with response headroom. Include queueing, retries and optional artwork. Skip optional work when time is short. Limit retries to transient failures within budget, honor Retry-After and cancel expired queued work. Keep shared throttling and the ten-searches-per-account-per-minute limit. Never cache failures as empty results or broaden a failed search. See [metadata limits and caching](../METADATA.md).

## Regression and release checklist

Use deterministic provider fixtures for automated tests. Keep live catalog checks separate because availability, credits and result ordering change.

| Layer | Test | Expected result |
| --- | --- | --- |
| Unit | Full Samos credit returns zero, title returns the known group | One candidate for confirmation. Exact high-confidence matches still take the existing fast path. |
| Unit | Melki query returns zero, then 503. Also test common titles, accents, punctuation, multiple artists and conflicting years | Distinct empty and unavailable states. No invented artist corrections or automatic saves from loose matches. |
| Unit | Simulate slow body, queued request, network failure, 429 with Retry-After, 502/503/504 and permanent 400 | Bounded retries, no work after deadline, no retry on permanent errors, no negative cache entry on failure. |
| Integration | Repeat an empty query, switch to title-only, confirm after cache expiry, then submit an unrelated ID and another account’s attempt | Separate query keys, correct selection verified, invalid and unauthorized writes rejected. |
| Integration | Concurrent identical searches, a busy queue and the eleventh account search inside a minute | Shared upstream work, enforced limits and useful diagnostics without private data. |
| Browser | Save three covers, complete one, leave two needing attention. Fail one manual GET with HTML 504 and another with valid JSON 504 | Correct message per item, stable counts, editable query, no loss of prior suggestions. |
| Browser | Retry metadata, double-tap confirm, reload and reconnect. Repeat with hosted allowance exhausted | One encounter per confirmed attempt, zero additional recognition calls or recognition charges, no automatic uploads. |
| Real phone | Repeat on mobile data and Wi-Fi, background the tab, restore, then check expiry and sign-out | Actions remain usable on a narrow screen. Unexpired items survive interruption and private data clears as designed. |

- [ ] Extend [metadata tests](../../tests/metadata.test.ts), [scan integration scenarios](../../tests/integration/scan-scenarios.ts), [metadata scenarios](../../tests/integration/metadata-scenarios.ts) and [browser tests](../../tests/e2e/shell.spec.ts). Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration` and `pnpm test:e2e` with the local test database.
- [ ] Monitor manual timeout rate, successful empty-result rate, p95 latency, upstream requests per search and 429/503 rates. Compare equivalent traffic windows after rollout. Report counts alongside percentages and track how many fallback searches lead to verified confirmations.
- [ ] Pause automatic broadening if rate limits or timeout rates rise. Roll back affected changes immediately for incorrect automatic saves, duplicate encounters, unexpected recognition charges or private log data. Keep title-only manual search available where safe.
- [ ] Record the deployment, UTC window, sanitized request IDs, observed outcomes, unresolved evidence gaps and release decision in the incident record.
