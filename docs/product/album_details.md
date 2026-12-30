# Album details and listening searches

**Purpose.** Help a listener decide what to hear next by bringing together the saved album, a private interpretation, the places they found it and links to search for music.

Choose **Open album** after verifying a search, **View album** after a [scan](scanning.md), or a record in History, Library, a dig, a shop or Related discoveries. Repeat encounters with the same MusicBrainz release group open the same album page. Use the back arrow to resume browsing.

## Public albums

When [public albums](../SETUP.md#public-albums) are enabled, open **Discover → Browse albums** to search the verified catalogue by artist or title. **View public album** on a verified private album leads to the same page. **Share album** uses the canonical address for the MusicBrainz release group, even after a title correction.

The public page shows the title, artist, available release year, MusicBrainz source, listening searches and saved reference credits when enabled. Older credits are labelled as previously saved. Missing or disputed editions stay hidden. The catalogue and detail page reuse confirmed covers when artwork is enabled. Opening either page never triggers an availability check, generates insights, refreshes credits, creates a scan or adds anything to Library. Private edits, shop visits and personal connections stay private.

**About this album** uses the saved release year and reference tracklist. When available, it shows up to five [MusicBrainz community genres](../METADATA.md#release-group-genres) and up to five instruments credited on the reference edition. Albums without this data omit the corresponding sections. AI descriptions, mood tags and personal corrections stay in your private album. **Find a stream** offers the same Spotify, YouTube and Bandcamp searches in both views.

Guests can sign in and return to the same album. **Open in deeg** is available to listeners with a completed scan or Library entry for that record. Others can choose **Search in deeg** to reach Home and use the normal verification flow.

## What each private section tells you

| Section | Source and actions |
| --- | --- |
| **Unverified** | See when the album was last updated. Reopen the album to check Deeg’s local catalog. A unique verified match can link immediately. |
| Album heading and **Verified with MusicBrainz** | Check the credited artist, title and first release date. Follow the source link to the release group. A partial date stays partial. Missing dates show **Unknown**. |
| **+** or current status | Add the album to [Library](library.md), change Want or Have, or remove it. |
| **About the sound** | Read an AI interpretation based on album metadata. Edit the text and tags privately or restore the original. These edits leave the verified artist, title and date unchanged. |
| **Find a stream** | Search Spotify, YouTube or Bandcamp in a new tab using the saved artist and title. The listener chooses the result on that service. Availability and edition can vary. |
| **Discovered at** | See the original save date and time for albums without History. Add a shop to a saved album or review [shop encounters](record_shops.md), correct a scan’s shop or open the associated dig. |
| **Album credits** | When enabled and available, inspect performers and producers for a [reference edition](musicbrainz_enrichment.md). |
| **Related discoveries** | Open up to three other albums from this account. [Shared sound tags](controlled_vocabulary.md) and optional documented musical connections explain why they appear. |

## When does opening an album cost anything?

A visible private album page can automatically request a missing interpretation from the default provider for any saved album in History or Library. This may incur charges. The provider receives the artist, title and date with a release-group ID only when verified. The description is an interpretation without audio analysis. Prefetching a page, reading a compatible saved interpretation and calculating related matches each avoid new generation.

If generation fails, the saved album and listening searches remain usable. Check [AI settings](ai_settings.md) and choose **Retry insights** to authorize another attempt. Reopening the same failed attempt does not automatically retry it. Switching the default provider can select a different saved interpretation or require a new one.

## Cover images

When artwork is enabled, deeg checks the Cover Art Archive after confirmation and on private album visits. The browser requests the external image directly, which reveals the requested image and IP address to the host. A different edition may be pictured. A record icon covers disabled, missing, loading or failed artwork. Lists can show that icon until a later refresh. Artwork availability never determines whether an album is verified.

## Who can open an album?

| What remains in this account | Access |
| --- | --- |
| At least one confirmed scan, with or without a Library entry | Open the album and request missing insights. |
| Verified search or Library entry without a photo scan | Open the album to read or generate insights from verified metadata. New hosted insights use one daily scan. |
| Neither | The album is unavailable through the old URL. A cached interpretation or another person’s link does not grant access. |

See [album API](../API.md#albums-and-insights), [artwork behavior](../METADATA.md#optional-album-artwork), [insight reuse](../AI.md#insights) and [album tests](../../tests/integration/album-scenarios.ts).
