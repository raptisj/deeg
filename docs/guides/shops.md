# Manage the record shop registry

Use the operator CLI for branches and public business contacts. The test branch is restricted by stable slug and account in [shop visibility](../../src/server/repositories/shop-visibility.ts). Other active branches are shared. The CLI has no access to personal scans through its menus. No account allowlist, admin web page or recurring AI job is required.

## Choose a database

| Task | Local Compose | Production |
| --- | --- | --- |
| Management menu | `pnpm shops` | `pnpm shops:prod` |
| Quick registration, five required fields only | `pnpm shop:register` | `pnpm shop:register:prod` |
| Review and import a file | `pnpm shops --file shop-reviews/branches.json` | `pnpm shops:prod --file shop-reviews/branches.json` |

Both registration shortcuts also accept `--file PATH`. Use a terminal from the repository root. Each invocation performs one action. No branch is installed automatically.

**Local** — Follow [setup](../SETUP.md) and apply migrations through `0018_overture_shop_locations` with `pnpm db:migrate`. The CLI uses the Compose password at 127.0.0.1 port 5433. Type **y** once to save the batch.

**Production** — Follow [operator setup](database-migrations.md#production-setup-on-macos), [temporary network access](database-migrations.md#manual-network-access) and [migration review](database-migrations.md#manual-production-execution). Apply migrations through 0018 if pending before releasing schema-dependent code. Run from a trusted checkout. The command uses the configured host, pinned CA and Keychain migration credential. Check the displayed production host and role. Check the previews and the number of changes, then type **y** or **Y** once to confirm the entire batch. Pressing Enter or giving any other answer cancels the entire operation. Remove temporary network access afterwards. Never share credentials with the research skill.

Changes to address, city or country clear any previous coordinates unless you verify a replacement in the same edit. Deactivation preserves coordinates. Reactivation clears them for fresh review. Renames and contact changes preserve them.

Local and production registries are independent. Use the UUID from the intended database for every update.

## Menu

| Option | Behaviour |
| --- | --- |
| 1 List | Prints all branches, including inactive ones, as JSON with UUIDs, slugs, contacts, coordinates, sources and verification timestamps. Use option 8 for location research. |
| 2 Register | Enter five required fields, then optional contacts, links and verified coordinates. Review the generated slug and all fields. |
| 3 Edit | Select by UUID or slug. Enter keeps a value. Type `-` to remove an optional value. At the latitude prompt, `-` clears the entire location. Review before confirming. |
| 4 Import JSON | Enter a path to a file in the format below. |
| 5 Deactivate | Hide a closed branch from new selections and Discover. Preserve previous discoveries and references. |
| 6 Reactivate | Restore the original branch with its existing UUID and slug. |
| 7 Verify | After checking the full listing, refresh verification dates without editing the details or changing active status. |
| 8 Location coverage report | Show totals, coverage by city and missing active branches. Optionally export a registry snapshot. |
| 9 Review and import coordinates | Enter the approved coordinate JSON path, then the original registry export path. |
| 0 Exit | Leave without saving. |

Keep one record per physical branch. Edit a relocation or rename and register a separate new location. Always check alternative spellings and inactive entries. The CLI checks address, city and country, but cannot infer that two spellings represent the same site. Include a unit number for shared buildings. An exact repeat leaves the record alone. Resolve suspected duplicates manually. No delete or merge action is provided.

Slugs use normalized names with Greek transliteration and a city suffix. For Greece, Athens uses `ath` and Thessaloniki uses `skg`. Other cities use their normalized name. A collision adds the neighbourhood and then a number if necessary. Existing slugs never change.

## Location coverage and review

1. Run **8** in the intended environment. Coverage is the share of active public branches with verified locations. Inactive branches are counted separately. The private test branch is excluded. Answer **y** to save a timestamped JSON file under Git-ignored `shop-reviews/locations/local/` or `shop-reviews/locations/production/`.
2. Follow the [local matching and map review guide](shop-locations.md) for coordinate research. Keep the original export unchanged. It contains the environment, export time and a `branches` array with UUIDs, slugs, names, addresses, neighbourhoods, cities, countries, active status, location fields and modification times. Keep evidence and review notes in a separate file.
3. Put approved points in a separate JSON file using UUIDs from that export. Check it offline with `pnpm shops --check PATH`. Use **9** for coordinate-only updates. Each object needs exactly these four fields.

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "latitude": 40.63412,
  "longitude": 22.94155,
  "locationSource": "openstreetmap"
}
```

4. Supply the original export when prompted. **4** and `--file` require the same check for any UUID patch containing coordinates, including a relocation. An environment mismatch, missing branch, changed address, city, country, slug, status or modification timestamp stops the batch before preview. Export again and review stale branches. A current export with identical coordinates and source produces no location write.
5. Check every proposed point and source. Approve the entire batch with one **y**. Cancellation or a concurrent registry change discards the batch. Coordinate-only changes leave listing and link verification dates alone. Run **8** again to check coverage.

## Research and review

Use the [repository skill](../../.agents/skills/deeg-shop-research/SKILL.md) in a Codex session opened in this repository. If it is absent from an existing session, start a new one or reference the file directly.

> $deeg-shop-research Prepare registrations for Velona Records and Lotus Record Shop in Thessaloniki, Greece. Include sources and flag ambiguous social profiles.

> $deeg-shop-research Refresh the attached branch list. Keep the UUIDs, propose only verified changes and identify stale contacts separately.

> $deeg-shop-research Check missing pins in this local registry export and independently recheck the moved shop at its new address. Keep the same UUID and include only supported changes.

Location research is included for new shops, city batches and refreshes. Supply the original **option 8** export for the target environment and relevant **List** rows for contact comparisons. The skill uses the [location tools](shop-locations.md#choose-a-research-command) and prepares JSON and Markdown evidence in Git-ignored `shop-reviews/`. Check the notes for approximate positions, moves and gaps. Only the normal CLI batch confirmation is required. The skill does not import, approve or publish anything.

Check a file without connecting to any database or opening Keychain.

```sh
pnpm shops --check shop-reviews/branches.json
```

This checks structure and field formats. Offline validation also rejects repeated UUIDs. Branch identity and UUID existence are checked against the selected database at import. For `--file` and menu options **4** and **9**, the CLI previews all changes and asks once to save them together. The prompt identifies the environment and counts only changed branches. Enter or any response other than **y** or **Y** cancels the whole batch. If nothing changes there is no confirmation prompt. If the registry changed during review, rerun and check the new preview.

## JSON contract

Use one object or an array of 1–100 objects, up to one million characters in UTF-8. These examples are illustrative.

```json
[
  {
    "name": "Example Records",
    "address": "1 Example Street",
    "neighbourhood": "Centre",
    "city": "Thessaloniki",
    "country": "Greece",
    "website": "https://records.example.org/",
    "email": "hello@records.example.org"
  }
]
```

Without an ID, all five location and name fields are required. To change an existing branch, provide its actual UUID and only changed fields.

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "website": "https://new.example.org/"
}
```

- **Required fields** — `name`, `address`, `neighbourhood`, `city`, `country`. Each accepts 1–200 characters.
- **Optional location** — Supply numeric WGS84 `latitude` (−90 to 90), `longitude` (−180 to 180) and `locationSource` (`openstreetmap`, `overture`, `official_website` or `manual`) together. Omit all three for an unverified location. The pair (0, 0) is rejected. PostgreSQL records verification time.
- **Optional contacts** — `phone` in international format with a leading plus and 7–15 digits, and `email` as a business email address.
- **Optional links** — `website` accepts a reviewed HTTPS domain. `instagram` and `facebook` accept direct HTTPS profile URLs. `discogs` accepts an HTTPS seller URL such as `https://www.discogs.com/seller/Example/profile`. Use the platform domain with or without www. Remove tracking parameters and fragments from profiles.
- **Updates** — Omitted fields and null contact values preserve existing information, except for location clearing on moves. Use Edit for deliberate removal. A branch UUID can appear only once per file. Unknown IDs, unknown fields, manual slugs, timestamps and status changes are rejected. The complete List output is for research, not direct import.
- **Verification** — Registration, changes to details and Verify attest that the operator reviewed the entire resulting listing and all links. Status changes alone do not renew verification. Use Verify for an unchanged listing. An import never silently reactivates a branch.

## Check the result

Open Discover and select the shop. Directions uses the public branch address with [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started). Other actions appear only when verified information exists. Links open externally. The app does not fetch profiles, check inventory or send personal scan history. A shop with no contacts still supports directions, scanning and private history.
