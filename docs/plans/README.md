# Product roadmap

**Build account deletion first. In parallel, test whether listeners can save a cover in a shop and find the record again on their next visit.** Those tests use features already in the app and can guide the next scanner and shop decisions.

This is a recommended order for private music discovery. [Product briefs](../product/README.md) describe what works today. The [release checklist](../PROD.md) governs public launch, which remains on hold. Priorities and trial targets below do not authorize spending, recruitment, production changes or new infrastructure.

## 1. Start now

| Priority | Work | What would let us move on? |
| --- | --- | --- |
| First build | [Account deletion](account_deletion.md). Usage records currently block deletion. Agree on retention, a private data-copy route and email confirmation. Preserve the shared daily spending cap before adding the Profile action. | Test both sign-in methods, revoke old sessions and verify that deletion leaves other accounts and the spending cap intact. Rehearse a backup restore without bringing back deleted accounts. |
| Device checks | [Saved covers, Phase A](saved_covers.md). Losing a photo or paying twice can cost a listener the only chance to identify a record. Test camera return, interruptions and account changes on iPhone and Android. | Fix lost drafts, unintended submissions or cross-account access first. Record how often Home was closed or unloaded when reception failed and whether listeners finished before expiry. |
| Field trial | [Record shops v0](PARTNERSHIPS_V0.md). Verify four or five branches, then revisit a regular stop and two nearby shops over three to four weeks. | Aim to select the shop on at least 80% of intended visits, resolve every attribution mistake and reopen shop history twice. Did it help find a previously wanted record at least once? |

If return lookups help but listeners forget to select a shop, test a simpler entry prompt. If lookups rarely help, pause retailer work. A personal trial alone cannot establish retailer demand.

## 2. Improve the everyday scan

Take these in order after the first build. Move a demonstrated cause of lost scans ahead of an unproven convenience.

1. **Make [hosted scan allowance](hosted_scan_allowance.md) predictable.** A provider failure can consume a daily slot today. Define eligible failures, a limited retake policy and abuse limits before changing the counters. Test the last slot across immediate and saved scans, concurrent requests and midnight. Restoring a slot must never release the provider cost from the shared budget.
2. **Evaluate [MusicBrainz credits and connections](musicbrainz_enrichment.md).** The implementation already has separate switches. Check access, coverage and scan latency first. Review credits before displaying them. Expand matching only if human review of the top three finds useful connections without displacing better results.
3. **Pilot [multiple albums and partial covers](multi_album_recognition.md).** Once the allowance per photo is settled, compare one online photo of up to three records with separate scans. Require confirmation per record. Expand only if review saves time at acceptable accuracy and cost per verified album. Keep ordinary single scans fast. Test center labels and saved batches separately.

**When to change the order.** If the phone trial shows frequent missed captures because Home was closed, move [offline launch, Phase B](saved_covers.md) ahead of multi-album review. Limit it to capture after a prior online visit. Verify the account online before explicit submission. Recognition stays online.

## 3. Test retailer demand before building inventory tools

| Order | Smallest useful test | Decision |
| --- | --- | --- |
| 1 | [Record shop partnerships](PARTNERSHIPS.md). After a useful return trial, interview 5–10 owners and 20–30 diggers. | Look for a recurring problem and at least three willing shops before trying QR referrals with optional attribution. Measure successful first scans, return visits and hosted costs. Keep personal histories private. |
| 2 | [deeg for Shops, phases 1–4](deeg_for_shops.md). If listeners want help finding records on shelves and an owner can maintain stock, start with offline CSV and Excel matching. Then test owner-confirmed stock and private Want matches at one branch. | Before expanding, aim to locate 18 of 20 records, refresh stock in under ten minutes and have at least half of listeners receiving unfamiliar picks find one they missed. |
| 3 | [Discogs inventory, phase 5](discogs_inventory.md). Compare two draft exports locally before considering a live connection. | Connect only if uploads are a recurring burden, shops use Discogs and the intended use is permitted. Verify withdrawals and incomplete refreshes. Choose other connectors only from observed demand. |

Keep checkout, copy tracking, printed labels, holds, public listings and paid retailer tools outside the listener MVP. A past discovery says nothing about current stock.

## 4. Defer until there is a specific reason to invest

| Plan | Why wait? | Revisit when |
| --- | --- | --- |
| [Album cover caching](image_caching.md) | A new Worker adds infrastructure before the performance benefit is known. | Review artwork rights now. If approved delivery is slow or costly on phones, compare cold and warm loads and obtain architecture approval before adding the cache. |
| [Production diagnostics from Codex Cloud](codex_production_access.md) | Existing operator tools cover investigations. Remote access adds credentials and load to the web process. | Mac access repeatedly delays incident response. Start with restricted read-only logs and deployment details, then assess demand for database reports. |
| [Shared album interpretations](shared_album_interpretations.md) | Public pages already offer facts. Shared AI text adds recurring review and generation costs. | Visitors need more context and a reviewer and budget are available for ten public drafts. Never reuse private interpretations. |
| [Discovered here](discovered_here.md) | Sparse contributions could identify listeners or suggest stock that is no longer available. | Synthetic examples show useful coverage at a safe participation threshold. Approve explicit consent, withdrawal and deletion handling before any pilot. |
| [Album sound carousel](album_previews.md) | Embedded playback is outside the MVP. Existing streaming links let listeners explore an album. | After the MVP, test a mockup if leaving the app interrupts discovery. Resolve playback, territory and URL retention permissions before live use. |

When work ships, move the behavior into a product brief and link the relevant tests. Update this roadmap when trial results change the order, and retire plans with no remaining decisions or work.
