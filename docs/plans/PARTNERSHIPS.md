# deeg — Record shop partnerships

**Proposed strategy.** The [signed-in shop directory and private scan associations](../product/record_shops.md) already exist. Complete the [v0 field trial](PARTNERSHIPS_V0.md) before deciding whether to pursue retailer participation. [Guest browsing](../product/record_shops.md#browse-before-signing-in) is available when public Discover is enabled.

Reuse the branch registry and existing scan associations. Treat proposed models and routes below as design options to reconcile with the [architecture](../ARCHITECTURE.md), [database](../DATABASE.md) and [security rules](../SECURITY.md). Private scan associations provide no consent for commercial attribution or reporting.

All shops, customer journeys, prices, statistics and reservation outcomes below are illustrative. No partner agreements or measured commercial results are assumed.

## 1. Executive summary

Deeg helps people discover unfamiliar music through physical records. Independent record shops are a natural distribution channel because they already attract the audience at the moment of need. A partnership should make discovery easier for customers, help shops convert curiosity into purchases and give deeg a repeatable acquisition channel.

The long-term objective is a network of trusted physical music retailers and curators, connected through a shared discovery experience. This complements the first moat: human-generated discovery signals and album connections.

**Positioning for shops:** A digital companion to your staff's expertise, not a price-comparison engine or a replacement for your shop.

**Positioning for customers:** Discover what a record sounds like, remember where you found it, and return to the shop when you are ready to buy it.

## 2. Why this could become a moat

| Asset | How it accumulates | Why it matters |
|---|---|---|
| Distribution network | Shop relationships, physical signage, staff referrals | Reaches diggers at the point of discovery without relying entirely on paid acquisition |
| Trusted curators | Attributed staff picks and album connections | Human expertise that is not interchangeable with generic AI summaries |
| Shop context | Consented links between discoveries and shops | Connects digital exploration to physical retail |
| Demand intelligence | Aggregated scans, bookmarks, enquiries and fulfilled holds | Helps partners understand interest beyond completed sales |
| Local community | Repeat visits, shop follows, record-fair participation | Encourages recurring engagement and local density |

AI scanning alone is replicable. A productive shop network, sustained trust, and unique, permissioned discovery data are harder to recreate. None is automatically exclusive: shops can use competing tools and an inactive network has little value. Defensibility depends on measured retailer outcomes, customer retention and the quality of contributions, not the number of registered shops alone.

AGPL-3.0 makes the software available under its license; it does not automatically grant access to the hosted service's private user data. Data rights, portability and partner content terms must be respected. Avoid exclusivity requirements and artificial lock-in.

## 3. Value exchange

| Participant | Gives | Receives |
|---|---|---|
| Customer | Attention, optional shop attribution, voluntary feedback | Fast discovery, bookmarks, local recommendations and convenient holds |
| Shop | QR placement, staff recommendations, timely responses to enquiries | Qualified visits, potential incremental sales, visibility and demand insights |
| deeg | Hosted technology, onboarding, support and privacy safeguards | Distribution, retention, permissioned discovery signals and potential B2B revenue |

Shops must receive value even if they do not subscribe. Customers must still be able to use deeg independently of any shop. Do not require a retailer to digitize its entire stock, change its POS or install a separate app to participate.

## 4. Product principles

- Start with a low-friction QR referral and optional shop attribution; defer inventory and payment integration.
- Treat a scan as curiosity, a bookmark as interest, a listening click as listening intent and a fulfilled hold as a stronger commercial outcome. None alone proves incremental revenue.
- Keep factual album metadata, AI interpretations, staff opinions and community feedback distinguishable.
- Never infer current stock from a photograph or historical scan. A release-group is not a specific physical copy or pressing.
- Do not display competing sellers or online price comparisons in the in-store discovery flow.
- Make staff curation and basic participation free; label commercial placements clearly if introduced later.
- Do not expose identifiable customer histories to retailers. Give customers control of shop attribution, sharing and deletion.

## 5. Customer and shop experience

### Use case A — First scan in a record shop

**Actor:** A visitor unfamiliar with a record. **Goal:** Understand it without leaving the shop experience.

1. The visitor scans a shop's printed QR code using their phone camera.
2. The browser opens a mobile-first partner landing page, e.g. `https://deeg.example/shop/example-records` (placeholder domain).
3. The visitor sees the shop name and a prominent **Scan a record** action. No app installation is required.
4. They photograph an album cover. Deeg identifies it, verifies metadata through MusicBrainz and displays insights and listening links.
5. The visitor may save the album, sign in, and optionally associate the discovery with the shop.
6. The shop receives aggregated activity reporting once enough participation exists, not the customer's identity or private history.

**Working example — proposed screen:**

```text
Example Records • partner shop
Discover what you find in the crates.

[ Scan a record ]
[ Explore staff picks ]
No installation required.
```

```text
Places and Spaces — Donald Byrd
1975 • Jazz-funk / soul-jazz
Warm arrangements and electric grooves.

[ Listen on Spotify ]  [ Save for later ]
Discovered at Example Records (optional)
[ Remove shop association ]
```

A guest first scan is a proposed pilot enhancement, not currently approved. If adopted, use a short-lived anonymous session, server-enforced quotas, abuse protection and an explicit conversion to authenticated history. Never expose hosted AI keys or grant unrestricted anonymous AI requests. Otherwise use the existing sign-in flow and measure its friction.

### Use case B — Return to a record discovered yesterday

**Actor:** A customer who saved an album but did not purchase it.

The next day, the customer opens their bookmark, listens to the album and decides to buy it. Deeg shows the shop they voluntarily associated with the discovery, contact details and an **Ask about availability** action. The historical shop association is not a live stock listing.

```text
Places and Spaces — Donald Byrd
Saved yesterday at Example Records
Availability: not confirmed

[ Ask about availability ]
[ Visit shop profile ]
```

If the shop cannot supply the record, the customer can retain the bookmark or optionally request a restock notification in a future release. Do not send unsolicited marketing or promise a restock.

### Use case C — Availability enquiry and reservation

**Actor:** A signed-in customer and a verified shop staff member. **Goal:** Arrange a physical pickup without online checkout or inventory integration.

1. The customer requests a hold from the saved album screen, selects the format and optionally enters pressing preferences.
2. Deeg creates a request and notifies the shop using Resend; the staff member opens an authenticated dashboard or secure, expiring action link.
3. Staff checks physical stock, confirms a specific copy, its condition, price, currency and proposed pickup deadline; or declines the request.
4. The customer reviews the offer and accepts or declines. The shop agrees to set the copy aside during the offer window; if it cannot do so, it must explicitly say so and not issue a hold offer.
5. An accepted offer becomes a confirmed hold. The customer receives confirmation with pickup details and the expiration time.
6. The customer visits the shop, inspects the record and pays the retailer directly. Staff marks the hold collected or not collected.

**Customer request example:**

```text
Request a hold — Example Records
Album: Places and Spaces / Donald Byrd
Format: Vinyl LP
Pressing preference: Any
Note: Prefer a clean playing copy.

[ Send request ]
No payment. Stock and price will be confirmed by the shop.
```

**Shop response example:**

```text
Request D-1042
Places and Spaces — Donald Byrd
Copy: LP, reissue (exact edition not verified)
Condition: VG+ media / VG sleeve (shop assessment)
Price: €24.00
Offer expires: Saturday, 12:00 local time
Pickup deadline if accepted: Sunday, 18:00 local time

[ Send hold offer ] [ Decline ]
```

**Customer confirmation example:**

```text
Example Records has offered to hold a copy.
€24.00 • VG+ media / VG sleeve
Accept by Saturday 12:00; collect by Sunday 18:00.

[ Accept hold ] [ Decline ]
```

After acceptance, display a reservation reference and shop opening/pickup information. Prices and times here are fictional. No payment is taken by deeg, and no stock guarantee exists before the shop makes an offer.

#### Reservation state machine

```mermaid
stateDiagram-v2
    [*] --> Requested
    Requested --> Offered: staff checks and sets copy aside
    Requested --> Declined: unavailable
    Requested --> Expired: response deadline passes
    Requested --> Cancelled: customer cancels
    Offered --> Confirmed: customer accepts before deadline
    Offered --> Cancelled: customer declines or shop withdraws
    Offered --> Expired: offer deadline passes
    Confirmed --> Collected: staff records pickup
    Confirmed --> Expired: pickup deadline passes
    Confirmed --> Cancelled: customer cancels or shop withdraws
    Collected --> [*]
    Declined --> [*]
    Expired --> [*]
    Cancelled --> [*]
```

Proposed defaults: 24-hour response deadline, shop-defined offer window, and 48-hour pickup window following acceptance, subject to opening hours and shop policy. Store actual deadlines in UTC; display the shop's local timezone. The retailer can configure reasonable alternatives. No automatic charge or penalty for non-collection in the pilot.

Prevent duplicate active requests for the same user/shop/album. Use a shop-specific copy reference or staff-managed allocation to prevent conflicting holds; an album ID alone cannot represent stock. Enforce state transitions and deadline checks atomically in PostgreSQL. Expired holds must cease being active even if a notification or cleanup task is delayed. Notify both sides of cancellations and material changes. If a price or condition changes, issue a new offer for explicit acceptance, not a silent edit.

### Use case D — Staff-curated discovery paths

**Actor:** A shop employee with specialist music knowledge.

Staff creates a public three-record journey, attaches a short explanation to each connection and shares it through a shop profile, QR card or social link.

```text
Example Records presents: A journey through 1970s jazz-funk

Places and Spaces — Donald Byrd
  → Blacks and Blues — Bobbi Humphrey
    "Explore a related blend of melodic jazz and funk."
  → Music Is My Sanctuary — Gary Bartz
    "Continue into soulful saxophone-led grooves."

[ Explore this path ] [ Follow shop ]
```

These are example editorial connections, not claims about current stock. Users can save individual albums and provide relevance feedback. Staff contributions become attributed edges in the future discovery graph, alongside distinct factual and algorithmic edges. Preserve attribution, moderation status and user consent; staff recommendations should not automatically outrank relevant independent recommendations simply because a shop pays.

### Use case E — Shop demand intelligence

**Actor:** A shop owner deciding what to stock or promote.

A dashboard could show the following hypothetical 30-day activity:

| Metric | Example |
|---|---:|
| Attributed successful scans | 428 |
| Unique signed-in diggers | 136 |
| Attributed bookmarks | 94 |
| Listening-link opens | 182 |
| Availability requests | 22 |
| Confirmed holds | 15 |
| Collected holds | 12 |

Derived example: 12 / 15 = 80% collection rate for confirmed holds in a fully observed cohort. In a real report, only compare cohorts with elapsed pickup windows and disclose denominators. A listening-link open does not prove that the user listened; a collected hold is staff-reported, not a verified POS transaction.

The owner sees that jazz-funk receives unusually high interest and decides to feature more titles in that section. This is a stocking hypothesis, not a demand forecast. Suppress small cohorts and do not provide raw user-level event exports.

## 6. Shop onboarding and distribution

### Pilot onboarding checklist

- Recruit the owner or authorized manager; verify control of shop identity, contact channels and profile.
- Agree on free pilot participation, data handling, content rights, support and exit terms.
- Create a shop slug, public profile and revocable referral code. Print a tested QR sign linking to the shop page.
- Place signage near crates or listening stations; give staff a short demonstration and a simple customer introduction.
- Agree on what outcomes to review. If testing holds, designate a responsible staff member and publish response/pickup policies.
- Review weekly feedback with the owner and remove inactive or misleading listings.

**Suggested signage:** “Don't judge a record by its cover. Scan it, discover its sound, save it for later. Free to try — no app download.” Avoid implying free unlimited hosted AI usage.

**Suggested owner pitch:** “Deeg helps customers understand unfamiliar records while they browse. It can remember where a record was discovered and help interested customers return to your shop. We provide a free QR sign and handle the technology. There is no inventory upload or commission required for the initial pilot.”

### Acquisition channels

| Channel | Mechanism | Priority |
|---|---|---|
| Independent shops | Staff referrals and QR signage | First |
| Record fairs | Organizer partnerships, vendor-specific QR cards | Next |
| DJs and curators | Shareable discovery paths and attributed recommendations | Next |
| Local music communities | Demonstrations, listening events and community feedback | Next |
| Social media / SEO | Shareable public shop and curated-path pages | Once content is sufficient |
| Paid advertising | Controlled tests after retention and unit economics are understood | Later |

Choose one city where the founding team can visit shops regularly. Athens or Thessaloniki are examples, not a decided launch location. Expand geographically only after the local model is repeatable.

## 7. Rollout and validation gates

These are proposed partnership stages, separate from the existing engineering roadmap.

| Stage | Deliverable | Gate before expanding |
|---|---|---|
| S0 — Interviews | Speak with 5–10 owners and 20–30 diggers; observe shopping workflow | At least 3 willing pilot shops and evidence of a recurring customer problem |
| S1 — Acquisition pilot | 3–5 shops, QR referrals, basic optional attribution; existing MVP experience | 100 attributed first-time scanners across pilot and usable feedback; sustainable hosted AI costs |
| S2 — Return visits | Bookmark-to-shop context, availability enquiries, manual partner reports | Owners report useful enquiries; measure completed visits rather than only clicks |
| S3 — Holds | Manual copy confirmation, offer/accept flow, email notifications | Reliable response times and manageable workload; no unresolved double-hold issues |
| S4 — Curation | Staff picks, public paths, follows, graph contribution provenance | Repeat staff contributions and evidence of discovery/visit value |
| S5 — Retailer product | Aggregated analytics, optional paid tools, inventory integration experiments | Demonstrated willingness to pay and retention; privacy and licensing review |

Treat thresholds as hypotheses, not guarantees. A pilot can fail even with high scan volume if no visits or sales follow. Do not scale simply because shops accept free signs.

### Measurement framework

| Metric | Definition / interpretation |
|---|---|
| Active partner shops | Shops generating qualifying activity or staff contributions in a defined rolling period |
| QR-to-scan conversion | Unique referral sessions with a successful first scan / eligible QR sessions |
| Scan-to-registration | Guest first scanners who create an account / eligible guest first scanners (only if guest mode is approved) |
| Discovery engagement | Attributed bookmarks or link opens / eligible attributed scans; report separately |
| Seven-day return | Eligible first-time users returning in a defined seven-day window / cohort size |
| Enquiry-to-offer | Requests receiving offers / resolved eligible requests |
| Offer-to-confirmation | Accepted offers / resolved offers |
| Hold collection rate | Collected holds / confirmed holds with elapsed pickup windows |
| Shop retention | Pilot shops still active after 30 and 90 days |
| Acquisition cost | Signage, onboarding/support labor and attributable AI/marketing cost / newly activated users |
| Contribution quality | Relevance feedback and downstream exploration of attributed staff connections |

Track baseline and pilot periods with participating shops; where feasible compare similar days or stagger signage placement. Ask customers and owners whether purchases were influenced by deeg. Without a credible counterfactual, report observed conversions, not claimed incremental revenue. Set numerical targets after baseline collection and report sample sizes. Pilot reporting should be consented and aggregated.

## 8. Commercial model

| Tier | Proposed offer |
|---|---|
| Free partner | Profile, QR referrals, staff picks and basic shop context; pilot enquiry/hold handling |
| deeg for Shops | Advanced aggregate demand analytics, reservation management tools, optional stock integration, reports |
| deeg Pro (consumer, separate initiative) | Advanced discovery paths, digging sessions and personal taste intelligence |

A shop subscription around €19.99/month is a price-test hypothesis, not an approved price or revenue forecast. Start with free founding partners. Validate paid interest through interviews and actual subscription experiments before building billing.

Example: a shop earning €8 contribution margin per incremental sale needs 3 additional monthly sales to cover a €19.99 subscription (3 × €8 = €24), excluding staff effort and other costs. This is hypothetical; ask shops for their own margins and quantify support burden. Do not assume observed holds are incremental sales.

Avoid transaction fees, deposits and payment processing initially. If introduced later, review refunds, disputes, consumer obligations and retailer contracts. Do not sell personal discovery histories or paywall contributions to the network.

## 9. Proposed technical architecture

Reuse the approved Next.js PWA modular monolith, Better Auth (four generated core tables unchanged), Drizzle/PostgreSQL, Zod, Resend, Vitest/Playwright and DigitalOcean App Platform + Managed PostgreSQL in FRA1. Continue using MusicBrainz for album identity, OpenAI/Gemini for recognition and existing temporary-photo handling. No separate merchant backend or graph database is required.

### Logical data additions (not approved migrations)

| Entity | Purpose / essential fields |
|---|---|
| `shops` | id, slug unique, display name, verified public contact/address, timezone, status |
| `shop_memberships` | shop_id, user_id referencing generated auth user, role, status; unique pair |
| `shop_referrals` | shop_id, public opaque referral code, campaign, active/revoked status |
| `discovery_shop_attributions` | user_id, scan_id or bookmark association, shop_id, source, timestamp; removable, distinct from inventory |
| `activity_events` | minimal permissioned event type, album/shop references where relevant, timestamp, deduplication key; avoid raw photos and unnecessary identifiers |
| `hold_requests` | shop_id, user_id, album_id, requested format/preferences, status, deadlines, idempotency key |
| `hold_offers` | request_id, shop copy reference, price minor units, currency, condition, edition details, offer/pickup deadlines, version |
| `hold_events` | request_id, actor reference, prior/new state, timestamp, reason code; audit trail |
| `shop_curations` / `shop_curation_items` | shop author, public title, ordered albums and explanations, publication/moderation status |
| `shop_follows` | user_id, shop_id, timestamp; separate notification preferences |

Introduce only tables needed for the approved stage. Reuse shared albums rather than duplicate music metadata. Existing scans and Library entries remain the personal source of truth. If a future activity-event/graph design already exists, reconcile it instead of creating parallel systems. All personal ownership uses the actual generated Better Auth ID type. Use Drizzle migrations and preserve existing data.

### Proposed routes and APIs

| Route / endpoint | Purpose |
|---|---|
| `GET /shop/:slug` | Public partner landing page |
| `GET /r/:code` | Validated referral redirect; no arbitrary redirect destinations |
| `POST /api/shop-attributions` | Explicitly associate a discovery with a shop |
| `DELETE /api/shop-attributions/:id` | Remove own attribution |
| `POST /api/holds` | Create signed-in customer request |
| `GET /api/holds` | List customer's own requests |
| `POST /api/holds/:id/accept` | Accept current unexpired offer version |
| `POST /api/holds/:id/cancel` | Cancel own eligible request |
| `GET /api/shops/:id/holds` | Authorized staff request list |
| `POST /api/shops/:id/holds/:holdId/offer` | Verify copy and issue offer |
| `POST /api/shops/:id/holds/:holdId/decline` | Decline request |
| `POST /api/shops/:id/holds/:holdId/cancel` | Withdraw eligible offer/hold with reason |
| `POST /api/shops/:id/holds/:holdId/collect` | Staff confirms collection |
| `GET /api/shops/:id/analytics` | Authorized aggregated metrics |

Paths are proposed contracts; align with existing API conventions. Mutations require validated inputs, authorization and appropriate idempotency. Use 409 for conflicting transitions or unavailable copy allocations. Notification delivery failures must not roll back a successful state change; use durable notification records/retries when the reservation stage is approved. Do not run uncontrolled background processing in a request handler. A periodic expiry/retry mechanism needs explicit deployment design review.

### Example request/response (illustrative, not a live API)

```json
{
  "shopId": "shop-example",
  "albumId": "album-example",
  "format": "vinyl_lp",
  "pressingPreference": "any",
  "idempotencyKey": "example-request-001"
}
```

```json
{
  "id": "hold-example",
  "status": "requested",
  "availability": "unconfirmed",
  "price": null,
  "paymentRequired": false
}
```

A verified album can exist without any available shop copy. A reservation must never turn into a confirmed offer merely because the AI identifies the album.

## 10. Privacy, security and trust

- Confirm lawful basis, notices, retention periods, partner roles and data-subject workflows before enabling new analytics; obtain appropriate consent where required. Optional attribution and marketing subscriptions must be separately controllable.
- Do not collect GPS coordinates or infer visits from location tracking. A shop referral is not proof of physical presence; disclose attribution limitations.
- Keep customer records private by default. Share only information necessary to fulfill a requested hold, transparently disclosed to the customer; avoid sharing unrelated history or credentials.
- Enforce shop membership and role checks server-side for every retailer operation. Never trust a client-supplied shop/user ID alone. Test cross-shop and cross-user isolation.
- Use revocable staff access, secure notification links and rate limits. Prevent spam, abusive requests, fraudulent shop claims, malicious QR redirects and stored XSS in user/staff text.
- Use minimum cohort thresholds and suppression for small analytics groups (proposed minimum 10 distinct contributors, subject to privacy review); prevent differencing attacks and avoid identifiable breakdowns.
- Preserve content provenance, reporting/moderation, correction and removal mechanisms. Obtain permission for staff text and shop branding; resolve artwork rights independently.
- Keep hosted scan quotas and global AI spending limits. Never store scan photographs permanently or expose BYOK keys to partners.
- Provide partner offboarding: revoke codes/access, remove public profiles as appropriate, notify outstanding hold participants and apply approved retention/deletion rules. Do not delete customers' independent bookmarks.

## 11. Acceptance criteria by release

| Area | Acceptance criteria |
|---|---|
| Referral | Valid QR opens correct shop page; revoked/unknown code handles safely; no open redirect; core scanning works without a partner |
| Attribution | User can opt in, inspect and remove association; repeated requests do not create duplicate events; no claim of stock |
| Guest scan (if approved) | Limited first scan, no installation required, bounded spend, no permanent photo retention, safe account linking and rate-limit tests |
| Hold workflow | Request, offer, accept, decline, cancel, expiry and collection work end to end; no silent price changes, no double allocation, no unauthorized access; email failure recovery |
| Staff curation | Attributed and moderated paths can be published, followed and shared; AI/community/staff provenance remains distinct |
| Analytics | Metrics match documented denominators, suppress small groups, exclude unauthorized/deleted data as required; no raw customer histories |
| Device testing | QR-to-scan and hold acceptance tested on iOS Safari and Android Chrome; keyboard/accessibility checks |

Use Vitest for state transitions, metric aggregation, ownership checks and concurrency integration tests; Playwright for referral, customer and staff journeys. Mock external email and AI in automated tests; validate real devices and delivery separately. Measure staff handling time and customer feedback during pilot.

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Shops see deeg as a showroom for online sellers | In-store retail-friendly UX, no competing seller ads, measure return visits and actual purchases |
| Staff workload exceeds value | No inventory requirement; low-touch QR pilot; opt-in holds with limited capacity and clear deadlines |
| Low conversion or infrequent visits | Validate first-scan usefulness; encourage useful saved discoveries and optional shop follow-up rather than spam |
| Stock inaccuracies and no-shows | Manual copy verification, clear expiry, cancellations and no upfront payment in pilot |
| Fake engagement or biased recommendations | Separate provenance, moderation, rate limits and independent relevance signals; do not reward raw event volume |
| Free AI costs exceed acquisition value | Quotas, caching where permitted, guest abuse controls, global budget and pilot cost measurement |
| Privacy or licensing problems | Data minimization, explicit review, separate metadata/artwork terms, transparent partner agreements |
| Partners leave or multi-home | Earn continued use through measurable outcomes; provide portability and painless offboarding |

## 13. Roadmap integration and approval decisions

Each commercial stage requires separate approval before implementation. Use the trial results and the gates in section 7 to decide whether to proceed.

Proposed smallest engineering addition, if approved: shop profiles/referral links, QR materials and optional shop attribution. Guest scanning requires a separate cost/security decision. A manual partner report can precede a dashboard. Reservations, staff curation, community graph integration and subscriptions should follow real-world validation rather than be bundled into the initial pilot.

Before implementation, obtain approval for:

- Pilot city, partner selection criteria, ownership and support process.
- Whether the field trial justifies a referral and attribution pilot.
- Anonymous scan eligibility, quotas, consent and hosted spending limits.
- Event definitions, privacy/legal review, retention and minimum aggregation thresholds.
- Hold policy, cancellation/expiry defaults, staff roles and notification mechanism.
- Paid tier feature boundaries, pricing experiments and inventory/payment integration scope.

After approval, document the selected scope and acceptance criteria. Update product and technical references as each stage ships.

## 14. Definition of success

The partnership strategy works when customers discover music more easily, return to participating shops, and shops can demonstrate enough incremental value to continue promoting deeg voluntarily. The discovery graph gains authentic attributed knowledge, and the hosted service acquires users at a sustainable cost. These outcomes must be tested rather than assumed.

**Strategic thesis:** AI makes physical music discovery accessible; human taste makes it distinctive; record shop partnerships make it discoverable and locally useful. Together, they can build a defensible network that improves with participation.
