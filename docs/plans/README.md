# Pending work

Use [product briefs](../product/README.md) for implemented behavior. These plans distinguish remaining checks from proposed features. Inclusion here does not imply approval, scheduling or deployment.

## Implemented features with follow-up work

| Plan | Remaining work |
| --- | --- |
| [Public Discover](PUBLIC_DISCOVER.md) | Verify trusted ingress before enabling guest shops. Pilot public albums separately. City guides appear automatically for eligible cities. Review community contributions later. |
| [Record shops v0](PARTNERSHIPS_V0.md) | Verify branch registration and run the return-visit field trial. |
| [Automatic digs](digs.md) | Check remaining browser scenarios and observe whether listeners understand visit boundaries. |
| [Saved covers](saved_covers.md) | Test on real phones. Decide whether to support opening the scanner offline in Phase B. |
| [Saved-cover search and timeouts](saved_cover_search.md) | Trace production failures, test title-only recovery and verify recognition charges stay unchanged. |
| [MusicBrainz credits](musicbrainz_enrichment.md) | Confirm access, coverage, latency and relevance before staged activation. |
| [Controlled vocabulary](controlled_vocabulary.md) | Review real examples, measure live provider costs and verify production rollout. |

## Proposed features

| Plan | Next decision |
| --- | --- |
| [Shared album interpretations](shared_album_interpretations.md) | Agree on the pilot budget and who reviews public drafts. |
| [Multiple albums, partial covers and record labels](multi_album_recognition.md) | Decide the three-item review limit and hosted allowance per photo. |
| [Account deletion](account_deletion.md) | Agree on confirmation, erasure and shared spending safeguards. |
| [Hosted scan allowance](hosted_scan_allowance.md) | Decide which failures restore quota and set retake and abuse limits. |
| [Album cover caching](image_caching.md) | Resolve artwork rights, Worker approval and Cloudflare setup. |
| [Album sound carousel](album_previews.md) | Confirm Apple’s promotional use and URL retention terms before a post-MVP pilot with shared PostgreSQL caching. |
| [Record shop map](record_shop_map.md) | Pilot free coordinate matching in Athens and Thessaloniki before reviewing the full registry and adding the Map view. |
| [Record shop partnerships](PARTNERSHIPS.md) | Evaluate the private trial before considering a retailer pilot or commercial features. |
| [deeg for Shops](deeg_for_shops.md) | Pilot CSV and Excel imports with private discovery in phases 1–4. Evaluate Discogs, Google Sheets, OneDrive, direct stock management and labels after the MVP. |
| [Discogs inventory](discogs_inventory.md) | Phase 5 after the Shops MVP. Test seller exports, verify API permissions and evaluate one-click refresh with removal handling. |

When a feature lands, move its behavior into a brief, link the relevant tests and leave only unresolved decisions, checks and future scope in its plan.
