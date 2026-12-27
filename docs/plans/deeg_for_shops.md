# deeg for Shops

**Proposed pilot.** Help listeners find records on one shop’s shelves using its existing stock list. Start with a read-only Discogs export. Build phone-based inventory and checkout only if the owner needs them.

Each checkbox is one implementation or fieldwork step. Stop after phase 4 to decide what to build next. The [data model](#data-model) shows which tables each feature needs.

## Phase 0 — Shop workflow

- [ ] **0.1 Observe a sale.** Follow one copy from intake to checkout and see how the owner updates Discogs.
- [ ] **0.2 Define eligible stock.** Confirm which records are physically available at this branch. Use an owner-curated list if the export cannot distinguish them.

## Phase 1 — Offline matching

- [ ] **1.1 Parse CSV.** Validate headers and rows. Report malformed data and duplicate listing IDs by row number.
- [ ] **1.2 Count stock.** Exclude drafts and unavailable listings. Count sale quantities separately from distinct albums.
- [ ] **1.3 Match albums.** Normalize artist and title and look for a unique local album. Flag ambiguous or missing matches. Never infer a pressing.
- [ ] **1.4 Verify coverage.** Run the same file twice without database writes or network calls. Both reports should agree.

The local sample at `tests/fixtures/discogs/inventory.csv` has 31 listings. Excluding two drafts leaves 29 listings, 30 copies and 28 artist/title pairs. Expect 22 matches in the development catalogue and five more with the private reference export.

## Phase 2 — Private stock import

- [ ] **2.1 Request access.** Under **Profile → Manage a shop**, an existing user selects a branch for verification.
- [ ] **2.2 Verify membership.** An operator confirms ownership. Check active membership on every management request, including after revocation.
- [ ] **2.3 Switch views.** The owner switches between Personal and Shop with one login. Personal activity stays private.
- [ ] **2.4 Preview import.** Upload a CSV and show matches, exclusions and unresolved records before replacing anything.
- [ ] **2.5 Select visibility.** Let the owner choose eligible listings and customer-facing bin locations. Start with everything hidden.
- [ ] **2.6 Activate snapshot.** Preview the listener view and confirm sharing. Replace the previous snapshot atomically. Failed imports leave it intact.
- [ ] **2.7 Withdraw stock.** Hide a listing or pause the whole branch immediately.
- [ ] **2.8 Refresh availability.** Reconfirm before each trial session. Hide stock after 24 hours. Replaying a file alone never renews confirmation.

## Phase 3 — Listener discovery

- [ ] **3.1 Find Wants.** An invited signed-in listener opens **Discover → Shop → Find records for me**. Show each matching Want once, regardless of copy count.
- [ ] **3.2 Locate a record.** Show the last stock check and approved bin location. Keep prices, quantities and the full catalogue private.
- [ ] **3.3 Suggest unfamiliar albums.** Exclude Want, Have and previous discoveries. Show up to three suggestions, each explained by shared musical traits or credits. Fall back to Wants alone when evidence is thin.
- [ ] **3.4 Save a discovery.** Offer the existing Want action. Viewing results never starts a dig or changes History. The shop cannot see personal matches.

## Phase 4 — Field trial

- [ ] **4.1 Check stock accuracy.** Aim to locate at least 18 of 20 suggested records.
- [ ] **4.2 Test discovery.** Invite 10–20 listeners to dig before showing matches. Aim for half of those shown unfamiliar picks to find one worth exploring. Record purchases separately.
- [ ] **4.3 Check owner effort.** Time a refresh. Target under ten minutes and ask whether the owner would repeat the trial and pay to continue.

Repeat at a second shop if discovery works. If stale listings are the main issue, try step 7.1 first. If intake or checkout is slow, trial phase 5.

## Phase 5 — Inventory and checkout

- [ ] **5.1 Register one copy.** Enter artist, title, format, price and optional grades manually. Each confirmed save creates a permanent virtual tag. Retry safely without duplicating it.
- [ ] **5.2 Assign a short number.** Display a never-reused branch number such as #04821 for the owner to handwrite on a price sticker.
- [ ] **5.3 Manage inventory.** Search by number, artist or title. Edit price and location or withdraw a copy.
- [ ] **5.4 Build a basket.** Enter a number or choose an exact copy from search. Reject duplicate lines. Cancelling leaves stock unchanged.
- [ ] **5.5 Confirm a sale.** Take payment through the existing till. Recheck prices and availability, then record the entire sale once and mark its copies sold in one transaction.
- [ ] **5.6 Reverse a sale line.** Restore only the returned copy, once, retaining its original number and sale history.
- [ ] **5.7 Register imported copies.** Explicitly confirm each selected listing’s physical quantity. Skip previously linked copies. A snapshot refresh never creates tags or restores sold copies.
- [ ] **5.8 Add cover recognition.** Suggest an album for confirmation. Keep manual entry available.
- [ ] **5.9 Scan manufacturer barcodes.** Show all matching copies when the barcode is shared.
- [ ] **5.10 Speed up batch intake.** **Save & next** retains format and section while prompting for the next copy’s price and grade.
- [ ] **5.11 Show daily totals.** Display available stock, additions and sales on Shop Home.
- [ ] **5.12 Export CSV.** Let the verified owner download branch inventory.

**Checkout example.** Two copies of *Dummy* get #04821 and #04822. Selling #04821 leaves #04822 available. The owner still updates Discogs separately.

## Phase 6 — Labels and public tags

- [ ] **6.1 Open a tag.** An unpredictable QR link opens one read-only music page without sign-in. Scanning it never changes stock.
- [ ] **6.2 Control public details.** Price and branch availability are independent, off by default and hidden after sale or withdrawal. The music page remains.
- [ ] **6.3 Print one label.** Download a PDF using the existing number and QR code. Printing stays optional.
- [ ] **6.4 Print a batch.** Select copies for an A4 sheet. Confirm successful prints and flag outdated labels after price changes.
- [ ] **6.5 Scan at checkout.** Inside authorized checkout, the same QR adds the exact available copy to the basket.

## Phase 7 — Optional extensions

- [ ] **7.1 Reconcile Discogs.** Compare a fresh export with counter sales. Flag discrepancies for review before considering automatic updates.
- [ ] **7.2 Show new arrivals.** Use confirmed arrival dates rather than upload dates.
- [ ] **7.3 Find similar records here.** Suggest eligible alternatives to a record the listener is viewing.
- [ ] **7.4 Publish selected listings.** Require separate owner consent and allow individual withdrawal.

## Data model

Reuse [Better Auth](../../src/db/schema/auth.ts) and the [existing tables](../../src/db/schema/app.ts). Each `shops` row represents a physical branch. Each `albums` row represents a MusicBrainz release group. The SQL below illustrates proposed PostgreSQL relationships. Introduce them through reviewed Drizzle migrations only when the corresponding steps are approved.

```text
"user" ──< shop_memberships >── shops
shops ──< shop_snapshots ──< shop_listings >── albums
"user" ──< library_items >── albums

shops ──< shop_items >── albums
shops ──< shop_sales ──< shop_sale_lines >── shop_items
```

Each fork marks the many side. A listing may represent several copies. An item represents exactly one. Keep source references on registered copies so replacing a temporary snapshot cannot erase sale history.

<details>
<summary>Steps 2.1–3.1 · Membership, snapshots and Want matches</summary>

```sql
CREATE TABLE shop_memberships (
  shop_id uuid REFERENCES shops(id),
  user_id text REFERENCES "user"(id),
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  status text NOT NULL CHECK (status IN ('pending', 'active', 'revoked')),
  PRIMARY KEY (shop_id, user_id)
);

CREATE TABLE shop_snapshots (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops(id),
  confirmed_at timestamptz,
  active boolean NOT NULL DEFAULT false,
  CHECK (NOT active OR confirmed_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_active_snapshot
  ON shop_snapshots (shop_id) WHERE active;

CREATE TABLE shop_listings (
  snapshot_id uuid REFERENCES shop_snapshots(id) ON DELETE CASCADE,
  listing_id text,
  release_id text,
  artist text NOT NULL,
  title text NOT NULL,
  album_id uuid REFERENCES albums(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  public_bin text,
  shared boolean NOT NULL DEFAULT false,
  PRIMARY KEY (snapshot_id, listing_id)
);
```

For step 3.1, verify pilot access first. Bind `$1` from the authenticated session and `$2` to the selected branch. A missing album match cannot produce a Want result. No listener profile or match table is needed.

```sql
SELECT DISTINCT a.id, a.artist_credit, a.title, s.confirmed_at
FROM shop_snapshots s
JOIN shops b ON b.id = s.shop_id AND b.active
JOIN shop_listings l ON l.snapshot_id = s.id AND l.shared
JOIN albums a ON a.id = l.album_id
JOIN library_items w ON w.album_id = a.id
WHERE w.user_id = $1 AND w.status = 'want'
  AND s.shop_id = $2 AND s.active
  AND s.confirmed_at > now() - interval '24 hours';
```

</details>

<details>
<summary>Steps 5.1–6.5 · Copies, sales and tag settings</summary>

```sql
CREATE TABLE shop_items (
  shop_id uuid REFERENCES shops(id),
  item_no bigint CHECK (item_no > 0),
  registration_id uuid NOT NULL,
  tag_code text NOT NULL UNIQUE,
  album_id uuid REFERENCES albums(id),
  artist text NOT NULL, title text NOT NULL, format text NOT NULL,
  barcode text, media_grade text, sleeve_grade text, bin text,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  status text NOT NULL CHECK (status IN ('available', 'sold', 'removed')),
  added_at timestamptz NOT NULL DEFAULT now(),
  source_listing_id text, source_copy_no integer,
  label_version integer NOT NULL DEFAULT 1,
  printed_version integer,
  PRIMARY KEY (shop_id, item_no),
  UNIQUE (shop_id, registration_id),
  UNIQUE (shop_id, source_listing_id, source_copy_no),
  CHECK ((source_listing_id IS NULL) = (source_copy_no IS NULL))
);

CREATE TABLE shop_sales (
  shop_id uuid REFERENCES shops(id),
  sale_id uuid,
  sold_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, sale_id)
);

CREATE TABLE shop_sale_lines (
  shop_id uuid, sale_id uuid, item_no bigint,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  reversed_at timestamptz,
  PRIMARY KEY (shop_id, sale_id, item_no),
  FOREIGN KEY (shop_id, sale_id) REFERENCES shop_sales(shop_id, sale_id),
  FOREIGN KEY (shop_id, item_no) REFERENCES shop_items(shop_id, item_no)
);
CREATE UNIQUE INDEX one_unreversed_sale_per_copy
  ON shop_sale_lines (shop_id, item_no) WHERE reversed_at IS NULL;

CREATE TABLE shop_tag_settings (
  shop_id uuid PRIMARY KEY REFERENCES shops(id),
  show_price boolean NOT NULL DEFAULT false,
  show_availability boolean NOT NULL DEFAULT false
);
```

Allocate numbers atomically per branch and display them with at least five digits. Reuse registration and sale IDs on retries. Composite keys keep sales and copies in the same branch. Store the price paid on each line so later edits cannot rewrite sales history. The pilot assumes EUR.

</details>
