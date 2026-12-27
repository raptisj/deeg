# Pending work

Use [product briefs](../product/README.md) for implemented behavior. These plans distinguish remaining checks from proposed features. Inclusion here does not imply approval, scheduling or deployment.

## Implemented features with follow-up work

| Plan | Remaining work |
| --- | --- |
| [Record shops v0](PARTNERSHIPS_V0.md) | Verify branch registration and run the return-visit field trial. |
| [Automatic digs](digs.md) | Check remaining browser scenarios and observe whether listeners understand visit boundaries. |
| [Saved covers](saved_covers.md) | Test on real phones. Decide whether to support opening the scanner offline in Phase B. |
| [Saved-cover search and timeouts](saved_cover_search.md) | Trace production failures, test title-only recovery and verify recognition charges stay unchanged. |
| [MusicBrainz credits](musicbrainz_enrichment.md) | Confirm access, coverage, latency and relevance before staged activation. |
| [Controlled vocabulary](controlled_vocabulary.md) | Review real examples, measure live provider costs and verify production rollout. |

## Proposed features

| Plan | Next decision |
| --- | --- |
| [Multiple albums, partial covers and record labels](multi_album_recognition.md) | Decide the three-item review limit and hosted allowance per photo. |
| [Account deletion](account_deletion.md) | Agree on confirmation, erasure and shared spending safeguards. |
| [Public Discover](PUBLIC_DISCOVER.md) | Define signed-out access while keeping personal activity private. |
| [Hosted scan allowance](hosted_scan_allowance.md) | Decide which failures restore quota and set retake and abuse limits. |
| [Album cover caching](image_caching.md) | Resolve artwork rights, Worker approval and Cloudflare setup. |
| [Record shop partnerships](PARTNERSHIPS.md) | Evaluate the private trial before considering a retailer pilot or commercial features. |
| [deeg for Shops — revised pilot](shop_inventory_discovery.md) | Test private Want matches and musical recommendations from an owner-approved stock snapshot. |
| [deeg for Shops — inventory and checkout](deeg_for_shops.md) | Revisit phone-only intake, handwritten numbers and optional printed tags if shops need operational tools. |

When a feature lands, move its behavior into a brief, link the relevant tests and leave only unresolved decisions, checks and future scope in its plan.
