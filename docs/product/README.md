# Product briefs

Start with [How deeg works](../PRODUCT.md) for a walkthrough. These briefs explain the behavior in the current app, including optional features and what happens when something goes wrong. [Pending work](../plans/README.md) tracks proposals, field trials and rollout decisions.

## Get started

| Listener question | Brief |
| --- | --- |
| Can I explore, install the app or get help before signing in? | [Getting started, help and installation](getting_started.md) |
| How do I sign in, reset a password or leave a shared device? | [Account access and Profile](account.md) |
| Who processes my photos, and what counts against my allowance? | [AI settings, personal keys and daily scans](ai_settings.md) |

## Identify a record

| Listener question | Brief |
| --- | --- |
| How do I scan a sleeve, check a match or recover a failed attempt? | [Cover scanning and verification](scanning.md) |
| Can I photograph a stack and scan it later? | [Saved covers](saved_covers.md) |
| What can I learn from an album page, and where can I listen? | [Album details and listening searches](album_details.md) |

## Find it again

| Listener question | Brief |
| --- | --- |
| How do I find, correct or delete an individual scan? | [History](history.md) |
| Which albums did I save for later or mark as Have? | [Library, Want and Have](library.md) |
| How do I find shops on a map and get directions? | [Record shop map](record_shop_map.md) |
| Where did I see this record? | [Record shops and Discover](record_shops.md) |
| What else did I find on that visit? | [Automatic digs](digs.md) |

## Explore connections

| Listener question | Brief |
| --- | --- |
| How do I edit an interpretation, and why do these albums sound related? | [Controlled vocabulary and sound matches](controlled_vocabulary.md) |
| Who played on this album, and where else have I heard them? | [MusicBrainz credits and connections](musicbrainz_enrichment.md) · Optional, disabled by default |

## How the features fit together

A listener chooses a branch, saves two covers and later scans them at home. The photos stay on that device until submission. Each confirmed scan joins History at its original capture time. The branch and time determine the dig. Marking one album **Want** makes it easy to find on a return visit.

Opening the album can generate a private sound interpretation. Related discoveries compares records already in this account. With credits enabled, the listener can also follow documented links between recordings. Scanning a record alone says nothing about whether the listener liked it.

For release decisions, use the [release checklist](../PROD.md). For exact request and storage contracts, see the [API](../API.md), [database](../DATABASE.md) and [security](../SECURITY.md) references.
