# Product requirements — v1.0

## Goal and audience

Help record-shop visitors, DJs and music enthusiasts discover unfamiliar music through physical album covers. Personal utility must work without a community. Scan history represents curiosity, not necessarily ownership or preference.

## P0 requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| P0-01 | Photograph or upload a vinyl/CD cover | Mobile camera and gallery work; identify artist/title; uncertain matches allow selection or manual search; retry without re-upload while browser retains image. |
| P0-02 | Verify metadata through MusicBrainz | Confirm a release-group match before creating a verified album; show title, artist, original release year and optional source-backed details; missing fields remain unknown. |
| P0-03 | Album insights | Show concise sound description, genres/subgenres, moods, musical characteristics, instrumentation and context when supported; label AI interpretation; never claim audio analysis. |
| P0-04 | Listening destinations | Spotify, YouTube and Bandcamp search links or verified direct URLs; never fabricate availability; open externally. |
| P0-05 | History | Every confirmed scan appears with timestamp, searchable and removable; repeat scans allowed; sync across devices. |
| P0-06 | Bookmarks | Save/remove independently of scan history; no duplicate bookmarks; sync across devices. |
| P0-07 | Connected discoveries | Return up to three meaningful prior albums from user's history/bookmarks; exclude current album, deduplicate, explain overlap; show empty state instead of forced matches. |

## Screens

Discover (camera/gallery, recent scans), album details (metadata, insights, listening links, related discoveries, bookmark), history (chronological search/delete), bookmarks (search/remove), settings (account and AI credentials), authentication (Google and email/password, verification/reset). Mobile-first navigation: Discover, History, Bookmarks. Include accessible labels, keyboard navigation, loading/error/empty states and responsive desktop layout.

## Flow

Capture → identify → verify candidate → confirm if ambiguous → save scan → view album → automatically generate missing insights for scanned albums → show connections when available. Failed identification permits manual search. Enrichment failure must be recoverable without losing a verified album. Offline shell only; network required for new scans. Photos discarded after request; browser can retain transient image for retry, then discard on completion or exit.

## Non-goals

Collection ownership, pressing identification, social profiles, social recommendations, messaging, exchanges, marketplace, subscriptions, native apps, embedded playback, Spotify API, permanent uploads, offline recognition, push notifications, embeddings.

## Beta targets (hypotheses, not benchmarks)

90% correct identification on diverse labeled test set; median scan result under 5s, p95 under 15s (measure cached/uncached separately); 80% relevant related suggestions in human review; 25% scans bookmarked, 30% listening-link engagement, 30% seven-day returning users. Analytics implementation is not approved; use consented beta evaluation or aggregated operational data pending approval.
