# Testing

Follow the [local checks](../README.md#checks). Use disposable local databases and mocked external services. Keep production credentials and paid requests out of automated tests.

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

Run `pnpm exec vitest run tests/similarity.test.ts` to check the cutoff, missing tags, duplicate matches and tie-breaking. The [synthetic examples](../tests/similarity-examples.ts) cannot establish listener preferences.

The browser harness enables the three credit switches with an empty MusicBrainz User-Agent, preventing external requests. It exercises seeded Library-only credits and related links in both viewports. Integration tests start with the switches off and opt in per scenario. See [credit tests](../tests/credits.test.ts) for edition selection, queue priority, role and work matching, sound parity and deterministic ordering. Synthetic evidence cannot establish real catalogue coverage or recommendation quality.

## Record shops

Test file structure with `pnpm shops --check PATH`. Cover generated slug collisions, invalid links, UUID patches, explicit removal, cancellation, concurrent changes and status changes. Verify multiple links leave discovery counts unchanged.

Production registration tests mock Keychain and database access. Local integration tests register temporary branches and check identity conflicts, attribution, account isolation and Want counts. Playwright uses the disposable suite database for the picker, draft restoration, History corrections, Discover, album return and session activation. On a real phone, try switching between two branches and scanning without a shop after ending the session.

## Automatic digs

- [Grouping tests](../tests/integration/dig-scenarios.ts) exercise PostgreSQL with private accounts, gap boundaries, repeated albums, shop changes, corrections, cursors and a 10,000-scan timeline. The synthetic fixture uses the disposable integration database.
- [Browser scenarios](../tests/e2e/discovery.spec.ts) cover Home expiry, failed reads, History view changes, detail paging, list layout, album return and shop links on desktop and mobile.
- When changing grouping, check a visit that crosses local midnight and a same-day return to a branch. Confirm the scanner selection is independent, a new confirmation refreshes Home and browsing digs creates no AI usage.

## Saved covers

- [Home browser checks](../tests/e2e/saved-covers.spec.ts) compare immediate scan requests with empty, populated and paused queues. They exercise offline shop changes, interrupted uploads, failed writes, storage upgrades, tab coordination, billing changes, sign-out and metadata recovery.
- [Timeline scenarios](../tests/integration/dig-scenarios.ts) compare reverse confirmations and tied timestamps across History, Digs, Library and shop views. [Scan scenarios](../tests/integration/scan-scenarios.ts) check that retries and confirmation keep the initial capture time.
- On real iPhone and Android devices, check camera return, background suspension, expiry and storage pressure on an already loaded Home. Reopening or reconnecting must never submit a photo.
