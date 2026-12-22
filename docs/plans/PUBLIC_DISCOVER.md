# Public Discover and record shop profiles

**Status** — Proposed for later implementation. Discover and shop pages currently require sign-in.

Extend [the existing signed-in directory](../product/record_shops.md) so anyone can explore record shops before creating an account. Each physical branch keeps one registry entry and one canonical profile URL. Signed-in visitors see their own activity on that same page.

**Proposed visibility.** Publish branch information only. Keep personal discoveries private by default. Any future sharing of personal activity requires explicit consent.

## First release

| Route | Everyone | Signed-in visitors also see |
| --- | --- | --- |
| `/discover` | Record shops from the active registry | Recent shops, last scan dates, discovery counts and Want counts |
| `/discover/shops/[slug]` | Branch name, neighbourhood, city, address, directions, verified contact links, Share and Start digging | Session controls and **Your discoveries here** with the existing **All** and **Want** filters |

Keep the directory on Discover while shops are its only public category. Preserve existing shop slugs and links. There is no separate public profile route or view switch.

### Getting there

- Add **Discover** to the public landing page navigation. Let visitors open a shop by name and return to Discover without signing in.
- Keep the signed-in bottom tabs and existing navigation from **Discovered at** on album details. Make shop names in History and Library lead to the corresponding profile while keeping the album itself accessible.
- Let anyone share a shop’s canonical URL. Use that same address for search results, external links and future QR codes. Sharing should omit personal filters, return paths and session state.
- Give Discover and each active profile a distinct page title, description and canonical URL. Render public shop information in the initial HTML so search engines and link previews can read it.

### Starting a session

Opening or sharing a profile never changes the active shop.

1. A signed-in visitor chooses **Start digging** on a row or profile. Preserve the existing flow that selects the branch and opens Home.
2. A signed-out visitor chooses **Start digging**. Explain why sign-in is needed and return them to the selected profile after authentication. Keep the action visible so they can start digging there.
3. Validate the return destination as a local shop route and check that the branch is still active. If it has closed, offer a return to Discover and leave the current session unchanged.

## Implementation order

1. **Separate public and private reads.** Reuse the registry. Return only active branches and explicitly selected public fields through a validated public response. Keep scan history, associations, recency, counts, Want status and writes behind authenticated, owner-scoped operations.
2. **Open the two routes.** Move Discover and shop profiles outside the dashboard’s mandatory sign-in boundary. Preserve authentication for Home, History, Library, albums and account pages. Render the appropriate navigation for each visitor.
3. **Add personal sections.** Load them only for the signed-in account. Keep private data out of shared caches, metadata and link previews. Clear it on sign-out or account changes. A failed personal request should leave the public profile usable.
4. **Connect navigation, sign-in and sharing.** Add the landing page link, shop links, return flow, share action and metadata. Reuse existing session behaviour and shop management tools.

## Acceptance checks

- In a signed-out browser, reach a shop from the landing page, reload its direct URL and return to Discover. No sign-in prompt appears until a personal action is selected.
- Open the same URL as two different users and as a guest. All three see the same public details. Each user sees only their own activity. Verify anonymous HTML, API responses and previews contain no personal data, including counts.
- Start from a shared link, sign in and return to the correct branch. Confirm that browsing alone never starts a session and that external return URLs cannot redirect visitors away from deeg.
- Verify inactive or unknown shops are absent from the directory and unavailable publicly. Preserve historical associations for their owners.
- Check mobile and desktop navigation, including the existing signed-in tabs, shop back arrow, **All** and **Want** filters, session controls and sign-out.

## Later possibilities

As Discover grows, keep it as the public hub. Show **Your recent shops** only to signed-in visitors and add **See all** links when categories need their own pages.

| Possible route or section | Purpose |
| --- | --- |
| `/discover/shops` | Full directory once the hub contains more than shops |
| `/discover/cities/[slug]` | Local record shop guides |
| `/discover/people/[handle]` | Opt-in curator profiles and voluntarily published collections or Want lists |
| Community discoveries | Records people explicitly choose to share at a shop |

Defer these features, cross-category search, QR generation, shop galleries, opening hours and reviews. Public profiles for people and community activity require a separate product and privacy review before implementation.
