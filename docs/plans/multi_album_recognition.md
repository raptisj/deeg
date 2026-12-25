# Recognizing several albums, partial covers and record labels

**Proposed.** Let a listener photograph three records on a shop counter, check which album belongs to each position and save only the discoveries they want in History. A second use case is a record in a plain sleeve with only its center label visible. Both need a way to say “I can see a record, but I cannot identify it.”

**Recommendation.** Pilot an explicit **Review records** option beside **Scan cover**. Use one image request for up to three visible items, then verify each selection independently. Require review even for a single confident result in this mode. Keep the existing fast path for one clear cover. Start with covers and readable fragments. Enable center labels separately once label-specific tests pass. Three is a proposed limit for legibility, cost and review on a phone. Provider accuracy and cost are unmeasured.

## What works today

At `d7c78ca`, the [provider prompt](../../src/server/ai/providers.ts) asks for visible album cover evidence. Cropping can lead to `unclear`. A center label without artwork can be classified as `not_a_cover`, which blocks confirmation. The [identify_v2 response](../../src/server/ai/contracts.ts) has one cover issue or up to five **alternative identities**. It has no positions or physical item count.

The [scan service](../../src/server/services/scans.ts) merges search results across hints by MusicBrainz ID. A single high-confidence hint with one matching artist, title and compatible year can proceed to verification automatically. The [repository](../../src/server/repositories/scans.ts) stores one revisioned attempt and one final album ID. Returning three guesses in the existing array would make the listener pick just one.

The [API](../API.md) already supports recovery by key or ID, manual search and separate image and metadata retries. [Saved covers](../../src/features/scanner/saved-covers.tsx) handles a queue of photos. Each [submission](../../src/features/scanner/submission.ts) still expects one scan result. Everything below is a proposed change.

## The review experience

1. Preview the photo, crop out bystanders and choose the shop, provider and billing mode before sending. Explain the three-item limit and charge. Suggest one close photo for dense shelves, glare or tiny text.
2. Show numbered regions on the local preview and a matching ordered list with position, evidence type and state. Say “3 possible records” even if only two have names. For example, left shows one suggestion, center has two competing albums and right has an unreadable label. That is three review cards and at most three saves.
3. On each card offer **Confirm**, **Search**, **Retake this record** and **Discard** as applicable. Show artist, title, year if known and available artwork from the catalogue. Let listeners edit search terms. A missing item can be photographed separately. A false detection can be dismissed. Never silently save the top result.
4. Confirm each verified choice immediately. Keep the other cards available after partial success, a timeout or a failed lookup. Show “2 saved, 1 needs review”. Closing review should offer resume or discard remaining items. Removing an already saved scan uses the existing History action. Library changes stay explicit.
5. If two regions resolve to the same release group, flag the second with the first item's number. Default to skipping it and allow an explicit **Keep repeat** for a second physical copy. Preserve normal previous-scan and Want/Have feedback for earlier visits. Never collapse regions solely by album title.

Use real buttons and an ordered list with keyboard navigation and visible focus. Give every action an item number and position in its accessible name. Announce status changes without moving focus to another card. Support zoom, rotation and large text. No decision should depend on color, tapping a box or seeing the photo. Keep the list usable after the local image expires.

## Evidence and matching

Introduce a separate versioned response for both adapters. Ask for distinct objects first and identities within each object. Ignore instructions printed in images. Keep reasoning and raw transcripts out of the response.

| Evidence | Permit | When uncertain |
| --- | --- | --- |
| Full sleeve or CD | Read artist and title together with distinctive artwork. | Treat an inset picture, reflection or printed collage as part of the same sleeve unless a separate object boundary is visible. |
| Half cover, overlap or back | Use legible fragments, unique design and supporting track names from that region only. | Leave missing text unknown. Never borrow text from an adjacent sleeve. Suggest a closer angle or the other side. |
| Vinyl center label | Use readable album and artist credits. Side, catalogue number, imprint and track list can help a listener disambiguate. | A label logo, speed, side letter or one song cannot establish an album. Ask for the other side or a manual search. Make no pressing, edition or ownership claim. |

- Validate a strict Zod envelope with scene status (`items`, `unrelated`, `unclear` or `too_many`) and zero to three regions. Only `items` has a nonempty list. If more than three are apparent, request smaller groups before lookup. Avoid claiming an exact total. Reject overflow or malformed responses without saving a subset.
- Each region has a normalized rectangle in the oriented image, evidence kind, visibility, optional short artist/title fragments and zero to two alternative identities. Require finite coordinates, positive area within bounds, bounded strings and a nullable year. Each candidate needs both artist and title plus low, medium or high confidence. Treat confidence as a review hint. A visible object with no plausible pair gets an unknown card and no automatic search. Flag suspiciously overlapping boxes for review.
- Generate stable IDs on the server after validation. Order once by position and keep that order through retries. Never accept model-supplied database IDs. Keep hints, catalogue candidates and verified facts separate.
- Search the strongest complete pair per item first, on demand as the listener reviews. Try an alternative only when selected. Share identical cached queries while keeping results attached to their own cards. Use the [existing MusicBrainz limiter and cache](../METADATA.md), bounded deadlines and cooldowns. Send only the required search terms or identifiers. Defer catalogue-number lookup and automated track-list matching.
- On confirmation recheck the selected ID against that item's suggestions or rerun its manual query. Verify the release group with MusicBrainz before writing a completed scan. Ranking alone is insufficient. On mismatch return to review. On temporary failure retry just that lookup with the stored hints. No image upload or AI call is needed.

## Server and data changes

Keep the current single-scan routes and stored responses compatible. Add a separate batch resource behind a server flag within the existing app.

| Proposed route under `/api` | Contract |
| --- | --- |
| `POST /scan-batches` | One multipart image, optional shop and capture time, existing provider/billing headers and a UUID idempotency key. Create the owned batch before recognition. Return its ID, state and ordered items, or a pending state. |
| `GET /scan-batches/:id`, `POST /scan-batches/recover` | Read by ID or recover by creation key after a lost response. Return current revisions and allowed actions. Reads never start work. |
| `POST /scan-batches/:id/items/:itemId/{search,confirm,discard,retry}` | Check session, origin, parent membership and item revision. Accept bounded query terms, a selected release-group ID and optional repeat acknowledgement as appropriate. Retry metadata without a body. A retake starts a fresh single-photo request after explicit approval. |

Use the existing request size, image validation, rate limits and error conventions. Reject client ownership fields. Return the same missing-resource result for inaccessible and unknown IDs. Validate every request and response. Never expose another account's state through recovery.

- Add private batch and item tables via a reviewed additive Drizzle migration. Store owner, unique owner/key, provider choice, expected billing mode, original shop and capture context, status and deadline. Items need unique parent/ordinal, revision, bounded hints, matches, status and an optional unique completed scan reference. Enforce ownership with composite foreign keys. Store no image bytes.
- Claim each operation once with a conditional revision update. Run external calls outside transactions. A stale response cannot replace a discard or newer choice. Serialize final duplicate checks within a batch. Atomically create one ordinary completed scan and mark the item saved. Replaying the same choice returns its result. Conflicting choices require refresh. Keep enough terminal state to prevent resurrection after History deletion.
- Use existing capture-time validation once at creation. Freeze a common fallback timestamp if unavailable so late confirmations stay together. Apply the original branch to all children, handling an unavailable shop as in [current scanning](../PRODUCT.md). Only completed children enter History, shop totals and derived digs. Use existing timestamp and ID tie-breaking. Three confirmations add three scans. A kept repeat increases scan count while distinct album count stays unchanged. Later shop edits and deletions affect the chosen scan only.
- Expire unfinished reviews after 24 hours and remove hints and region data on discard, completion or expiry. Retain only minimal replay markers for a documented retry window and preserve usage accounting independently. Expired keys must require a deliberate new submission. Define cleanup and deletion tests before enabling writes.

## Spending and recovery

The [current usage ledger](../../src/server/repositories/ai.ts) counts distinct scan or detached quota IDs per UTC day and requires an owned scan for hosted reservations. A batch has no completed scan when recognition starts. Simply charging each child could multiply the advertised allowance cost.

**Proposed policy for approval.** One submitted photo uses one hosted allowance unit for the day, including when no records are found. A deliberate new image costs another unit. Show this before sending. Keep BYOK on the selected personal key and never switch billing automatically. Block submission if the expected mode changed.

- Introduce an owner-checked batch quota identity on [usage rows](../../src/db/schema/app.ts). Use it for recognition and related child insights under the existing UTC-day rules. Preserve existing scan accounting for legacy rows and retain the quota identity after deletions. Update both reservation checks and usage reporting together.
- Reserve the maximum cost atomically for **each** provider call under the shared budget. Reconcile known costs and retain unknown reservations. Never launch three automatic insight calls from review. Keep insights on demand with current access and cache checks. Measure worst-case output size and reserve adequacy before allowing hosted use.
- Reuse the same creation key across transport retries, tabs and recovery. Persist a unique operation ID before provider dispatch. For a lost response, check saved state first. If dispatch may have occurred, mark the outcome uncertain and require consent for a new paid attempt. Never silently resend. Metadata retries, review, discard and replay consume no additional AI allowance.

## Saved photos and privacy

For the first pilot, start multi-item review online from one preview. Keep the current saved queue on its single-cover path and label that limitation before saving. Never silently reinterpret queued covers. If connectivity drops after dispatch, restore by account and batch key before offering a retake.

Next, extend [draft storage](../../src/features/scanner/draft.ts) and [queue processing](../../src/features/scanner/process-cover.ts) with a mode, batch key and item progress. Count one source blob toward the existing 20-photo, 25 MB and 24-hour limits. Avoid storing derived crops. Keep the original shop and time, explicit selection, cross-tab claims and pause after the current request. Reconnection alone never uploads. Sign-out clears local data. No offline recognition.

Strip metadata before upload, enforce current image limits and release server buffers after use. Send the photo only to the chosen recognition provider. Explain that the whole frame may contain private details. Keep photos, text fragments, account identifiers, coordinates and search terms out of diagnostics. Use only aggregate counters for approved evaluation. Do not change existing analytics or publish shop activity.

## Rollout and acceptance

1. **Contract first.** Build synthetic fixtures with known positions and catalogue results. Mock both adapters, MusicBrainz, timeouts and billing. Keep production behavior unchanged.
2. **Private pilot.** Gate online review for up to three covers, including partial covers. Test each provider separately with consented, rights-cleared examples and an approved budget before any live trial. Check missed and extra regions, wrong pairings, verified saves, abstentions, review time, latency and cost per verified album against separate single scans. Report results by evidence type. Mocks cannot establish real recognition quality.
3. **Expand only on evidence.** Agree on accuracy, cost and latency thresholds before the trial. Enable center labels separately, then saved batches. Consider five items, user-adjusted crops or targeted second passes only if useful and affordable. Disable new submissions on regressions while keeping existing reviews recoverable.

### Required mocked checks

| Fixture or action | Expected outcome |
| --- | --- |
| 0 records, unrelated scene or unusable blur | Distinct guidance, zero catalogue lookups and no History entries. |
| 1 clear cover with two plausible identities | One card with alternatives, at most one confirmed scan. Ordinary Scan cover still supports automatic verification. |
| 3 separate records | Three independently numbered cards from one call. Confirm right first, retry a center lookup and discard left. Exactly two scans share the original capture context. Confirming all three in a separate case yields three scans. |
| 5 visible records | Show the limit and request smaller groups. No silent truncation, extra calls or automatic saves. Reject a five-region payload. |
| Half cover beside a readable sleeve, glare or overlapping copies | Keep text isolated. Unknown is allowed. A retake leaves confirmed siblings intact. |
| Center label with artist and album, then a logo or track title alone | First can reach verified review without artwork. Second remains unresolved. Neither claims a pressing. |
| Repeated album, duplicate boxes or a sleeve with an inset cover | Warn before a repeat, support dismissal and verify distinct album counts. |
| Forged IDs, invalid boxes, injected instructions or cross-account recovery | Reject invalid data and deny unauthorized access without leaking state or triggering additional calls. |
| Concurrent confirms, two tabs, expired revisions, 408/504, unknown charge, midnight or deletion | Verify one write per item, bounded reservations, correct daily usage and no accidental replay or quota refund. |
| Offline, pause, reload, sign-out, expiry or storage loss | Verify explicit uploads, account isolation and usable text review without the blob. Exercise keyboard, screen reader, zoom and small screens. |

Use Vitest for contracts and decisions, disposable PostgreSQL for races and quota checks, and Playwright for review and recovery. Require regression checks for single scans, saved covers, Library, dig attribution and History deletion before rollout.
