# Hosted scan allowance for unsuccessful scans

**Proposed.** The decisions below determine when retakes and provider failures should restore a scan slot. The same [current billing rules](../AI.md#billing) apply to immediate scans and [saved covers](../product/saved_covers.md) submitted for recognition.

## Goal

Give users a limited number of chances to retake unclear or unrecognized covers and restore their allowance when recognition fails at the provider. Keep the shared spending cap effective for every hosted request across Gemini and OpenAI.

Today the [usage repository](../../src/server/repositories/ai.ts) counts distinct hosted scans per account per UTC day from reservation onward, regardless of outcome. A retake creates a new scan.

## Proposed rules

Reserve one allowance slot before sending a new hosted scan. Settle that reservation using the server’s validated result.

| Outcome | Effect on daily allowance |
| --- | --- |
| Verified match or plausible suggestions awaiting confirmation | Count once, even if the user leaves without choosing. |
| Unrelated image (`not_a_cover`) | Count once. Keep manual confirmation blocked. |
| Unclear or unrecognized cover (`unclear`, `unrecognized`) | Restore the slot if a daily retake credit remains. Consume one credit across both categories and providers. Otherwise count once. |
| Recognition provider failure | Restore the slot without consuming a retake credit. Keep rate limits in force. |
| MusicBrainz failure after successful recognition | Keep the original charge. Retrying metadata costs no additional slot. |
| Invalid upload rejected before dispatch, manual search, or personal API key | No hosted allowance consumed. |

A retake goes through normal admission checks. For example, with one scan and one credit left, a blurry photo leaves one scan and zero credits. A successful retake then leaves zero scans. A second blurry photo would also leave zero scans.

Restoring a slot never releases the shared cost reservation. Keep recording each provider call, use estimated cost when available and retain the full reservation for unknown costs. Preserve the existing daily reset at midnight UTC.

## Decisions before implementation

- [ ] Choose the daily credit cap per account and whether to expose it as a deployment setting.
- [ ] Define eligible provider errors, including timeouts, refusals and malformed responses. Decide how to handle abandoned requests whose outcome remains unknown.
- [ ] Decide whether manually confirming a credited scan consumes a slot, including when no slots remain. Keep manual search free. Specify how later insight generation interacts with that decision.
- [ ] Set a per-account attempt limit for repeated provider failures so restored slots cannot fund unlimited requests.

## Implementation checklist

- [ ] Separate allowance accounting from provider costs in the [AI repository](../../src/server/repositories/ai.ts). Record the original UTC day, account, scan, reservation state and credit use. Preserve existing usage and deletion behavior. Review any generated Drizzle migration and test the upgrade.
- [ ] Settle outcomes in the [AI service](../../src/server/services/ai.ts) and [scan service](../../src/server/services/scans.ts) using authenticated ownership and validated provider data. Never accept a client-supplied outcome. Keep provider calls outside transactions.
- [ ] Atomically check remaining slots and credits. Settle each reservation once, even on duplicate requests, stale responses or concurrent scans. A retry after a refund must reserve again. A same-day retry of an already counted scan must not double count.
- [ ] Recover interrupted settlements without applying a refund to the next day. Preserve counts and consumed credits when history is deleted.
- [ ] Use the same accounting for admission and `GET /usage`. Refresh Discover and Settings after settlement. Show whether the scan counted and how many retake credits remain. Explain when the shared budget prevents another scan.
- [ ] Update the product, AI, API and database documentation when the behavior ships.

## Acceptance tests

- [ ] Exercise every outcome with mocked Gemini and OpenAI responses, including the last credit, exhausted credits, switching providers and BYOK.
- [ ] Race two scans for the last credit and last slot. Verify replay, retries, delayed settlement across midnight, history deletion and account isolation.
- [ ] Verify manual confirmation and insight generation follow the chosen policy. A failed insight request must never refund a successful identification.
- [ ] Verify refunded calls still consume shared budget, unknown costs remain reserved and repeated failures hit the attempt limit.
- [ ] Check messages and counters on desktop and mobile, including a retake after using the last available slot. Run lint, typecheck, unit and integration tests, the production build and Playwright.
