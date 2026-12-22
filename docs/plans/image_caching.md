# Album cover caching

**Pending implementation.** [Current cover delivery](../METADATA.md#optional-album-artwork) still uses `COVER_ART_ENABLED`. Artwork rights, Worker approval and infrastructure setup remain open.

**Target** — Launch with Cloudflare caching and on-demand image optimization enabled from day one. Remove `COVER_ART_ENABLED` during implementation. Use the Cover Art Archive as the source, with no permanent copies in R2.

## Cloudflare checklist for the project owner

### Before implementation

- [ ] [Create a Cloudflare account](https://dash.cloudflare.com/sign-up), verify your email and enable two-factor authentication.
- [ ] Pick a domain you control and reserve an unused hostname such as `covers.example.com`. If the domain is already active on Cloudflare, skip the DNS migration.
- [ ] Otherwise, follow [Domains → Onboard a domain](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/) for the root domain, e.g. `example.com`. Start on Free. Compare imported DNS records with the current provider, including email records. Follow the DNSSEC instructions before changing nameservers at your registrar. Wait for **Active** and verify the site and email still work.
- [ ] Start with [Images Free](https://developers.cloudflare.com/images/pricing/), which includes 5,000 unique transformations per month by default. No R2 bucket, image uploads or paid Images subscription are needed for testing.

### When the code is ready

- [ ] Approve the proposed [Cloudflare Worker](https://developers.cloudflare.com/images/optimization/transformations/transform-via-workers/) before adding it to the architecture. The implementation team will deploy the cover handler with `cf.image` and source restrictions in code. Leave public transformation URLs disabled. Their dashboard allowlist [does not govern Worker fetches](https://developers.cloudflare.com/images/optimization/transformations/sources/).
- [ ] In **Workers & Pages**, select the deployed Worker, then **Settings → Domains & Routes → Add → Custom Domain**. Enter the cover hostname and choose **Add Custom Domain**. [Cloudflare creates the DNS record and certificate](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Avoid a separate CNAME or a site-wide Worker route.
- [ ] Confirm HTTPS works and give the implementation team the final hostname. Check Images and Workers usage after testing and review limits before launch.

## Implementation

1. **Clear launch requirements.** Document permission for display, resizing and CDN caching, review privacy disclosures and confirm upstream cache rules. Treat unresolved [artwork rights](../METADATA.md) as a launch blocker.
2. **Route covers through Cloudflare.** Use a dedicated hostname and paths such as `/release-group/{mbid}/500.webp`. Validate the release-group UUID and allow only approved sizes. Construct the archive URL internally and restrict redirect destinations. Keep the canonical source URL and availability in PostgreSQL.
3. **Cache by album and size.** Start with 500px for album details and 128px for thumbnails. Target 30 days for successful images, 24 hours for missing covers and five minutes of backoff for transient failures, subject to source rules. Block suppressed IDs before cache lookup and purge every variant immediately.
4. **Update the UI.** Load covers independently of scanning, verification and insights. Show the vinyl placeholder while loading or on failure. Keep uploaded photos, account data and private API responses out of the CDN cache. Remove the flag from configuration, tests and setup docs.

## Verification

Test cache hits and misses, invalid paths, redirects, outages, suppression and purge. Confirm desktop and mobile browsers contact only the cover hostname for artwork. Compare cold and warm load times and bytes transferred against direct delivery, then check cache hit rate and transformation costs.
