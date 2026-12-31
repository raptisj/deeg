import { locationImportScenario } from "./shop-locations";
import { devSeedScenario } from "./seed-dev";
import { snapshot, synchronize } from "../../scripts/vocabulary.mjs";
import { digScenarios } from "./dig-scenarios";
import { manageShops, registerShop, verifyShopLocation } from "../../scripts/register-shop.mjs";
import { creditScenarios } from "./credit-scenarios";
import { relatedScenarios } from "./related-scenarios";
import { discoveryScenarios } from "./discovery-scenarios";
import { albumScenarios } from "./album-scenarios";
import { scanScenarios } from "./scan-scenarios";
import { metadataScenarios } from "./metadata-scenarios";
import { aiScenarios } from "./ai-scenarios";
import { randomUUID } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import journal from "../../drizzle/meta/_journal.json";
import { session, user } from "../../src/db/schema/auth";
import {
  scans,
  aiCredentials,
  userSettings,
  libraryItems,
  albums,
  aiUsage,
} from "../../src/db/schema/app";
import { ownedBy } from "../../src/server/repositories/ownership";
import { createAuth } from "../../src/server/create-auth";
import { readAuthEnvironment } from "../../src/server/env";
import { testAuth } from "../test-auth";

const { auth, pool, register, inbox } = testAuth();
const db = drizzle(pool);
const origin = "http://127.0.0.1:3100";
const legacyId = randomUUID();
const password = randomUUID();

beforeAll(async () => {
  // Start with just the first migration and a real existing identity.
  const dir = mkdtempSync(join(tmpdir(), "deeg-upgrade-"));
  try {
    mkdirSync(join(dir, "meta"));
    writeFileSync(
      join(dir, "meta/_journal.json"),
      JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }),
    );
    copyFileSync("drizzle/0000_auth.sql", join(dir, "0000_auth.sql"));
    await migrate(db, { migrationsFolder: dir });
    await db
      .insert(user)
      .values({
        id: "fixture",
        email: "fixture@example.com",
        name: "Existing",
      });
    const prior = journal.entries.slice(0, 3);
    writeFileSync(
      join(dir, "meta/_journal.json"),
      JSON.stringify({ ...journal, entries: prior }),
    );
    for (const { tag } of prior.slice(1))
      copyFileSync("drizzle/" + tag + ".sql", join(dir, tag + ".sql"));
    await migrate(db, { migrationsFolder: dir });
    await pool.query(`
      with legacy as (
        insert into albums (musicbrainz_release_group_id, title, artist_credit, metadata, provenance, fetched_at)
        values (gen_random_uuid(), 'Fixture', 'Example', '{}', '{}', now()) returning id
      )
      insert into album_insights (album_id, summary, provider, model, prompt_version)
      select id, 'Legacy insight', 'openai', 'test-model', 'enrich_v1' from legacy
    `);
    await pool.query(
      `insert into bookmarks (id, user_id, album_id, saved_at)
      select $1, 'fixture', id, '2026-01-01T00:00:00Z' from albums`,
      [legacyId],
    );
    const beforeTags = journal.entries.slice(0, 6);
    writeFileSync(
      join(dir, "meta/_journal.json"),
      JSON.stringify({ ...journal, entries: beforeTags }),
    );
    for (const { tag } of beforeTags.slice(3))
      copyFileSync("drizzle/" + tag + ".sql", join(dir, tag + ".sql"));
    await migrate(db, { migrationsFolder: dir });
    await pool.query(`insert into album_insights (album_id,user_id,summary,genres,provider,model,prompt_version)
      select id,'fixture','Pre-migration','["Shoe gaze","shoegaze"]','openai','test-model','enrich_v1' from albums`);
    const beforeLocations = journal.entries.slice(0, 17);
    writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: beforeLocations }));
    for (const { tag } of beforeLocations.slice(6))
      copyFileSync("drizzle/" + tag + ".sql", join(dir, tag + ".sql"));
    await migrate(db, { migrationsFolder: dir });
    await pool.query(`INSERT INTO shops (id,slug,name,address,neighbourhood,city,country,active)
      VALUES (gen_random_uuid(),'legacy-pin','Legacy','Old Road','Centre','City','GR',false)`);
    await migrate(db, { migrationsFolder: "drizzle" });
    await migrate(db, { migrationsFolder: "drizzle" });
    // Exercise the same active genre dictionary used by Related discoveries.
    const client = await pool.connect();
    try {
      await synchronize(client, snapshot(), true);
    } finally {
      client.release();
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
afterAll(() => pool.end());

test("operator registration is repeatable and rejects conflicting branches", async () => {
  const client = await pool.connect();
  const shop = {
    name: "Demo",
    address: "123 Road",
    city: "City",
    country: "GR",
    neighbourhood: "Centre",
  };
  try {
    const first = await registerShop(client, shop, "demo-city");
    expect(first.created).toBe(true);
    expect(await registerShop(client, shop, "demo-city")).toEqual({
      id: first.id,
      created: false,
    });
    await expect(
      registerShop(
        client,
        { ...shop, name: "Alias", address: "123 ROAD" },
        "alias-city",
      ),
    ).rejects.toThrow("Conflicting");
    await expect(
      registerShop(client, { ...shop, address: "Other" }, "demo-city"),
    ).rejects.toThrow("registry changed");
    const second = await registerShop(
      client,
      { ...shop, address: "Other" },
      "demo-city-centre",
    );
    expect(second.created).toBe(true);
    expect(second.id).not.toBe(first.id);
    await expect(
      registerShop(client, { ...shop, name: " " }, "demo-city"),
    ).rejects.toThrow();
  } finally {
    client.release();
  }
});

test("shop management previews, cancels and applies atomic changes while keeping branch identity", async () => {
  const client = await pool.connect();
  const input = {
    name: "Blue",
    address: "1 Road",
    city: "Athens",
    country: "GR",
    neighbourhood: "Centre",
    website: "https://blue.example.org",
    phone: "+302100000000",
  };
  const branch = async () =>
    (await client.query("SELECT * FROM shops WHERE slug='blue-ath'")).rows[0];
  const run = (answers: string[], entries?: unknown) =>
    manageShops(
      client,
      {
        question: async () => answers.shift() ?? "",
      },
      { production: false, menu: true, entries },
    );
  try {
    const batch = [input, { ...input, address: "2 Road" }];
    await run([""], batch);
    expect(await branch()).toBeUndefined();
    await run(["y"], batch);
    expect((await client.query("SELECT id FROM shops WHERE name='Blue'")).rowCount).toBe(2);
    const { id } = await branch();
    await run(["y"], {
      id,
      name: "Renamed",
      address: "3 Road",
      phone: null,
      instagram: "https://instagram.com/demo",
    });
    expect(await branch()).toMatchObject({
      id,
      name: "Renamed",
      address: "3 Road",
      phone: input.phone,
      verified_at: expect.any(Date),
    });
    const links = async () =>
      (
        await client.query(
          "SELECT platform FROM shop_links WHERE shop_id=$1 ORDER BY platform",
          [id],
        )
      ).rows;
    expect(await links()).toEqual([
      { platform: "instagram" },
      { platform: "website" },
    ]);
    await run([
      "3",
      "blue-ath",
      "",
      "",
      "",
      "",
      "",
      "-",
      "",
      "-",
      "",
      "",
      "",
      "", // Keep location
      "y",
    ]);
    expect(await links()).toEqual([{ platform: "instagram" }]);
    expect((await branch()).phone).toBeNull();
    await run(["5", id, "y"]);
    expect((await branch()).active).toBe(false);
    await run(["6", "blue-ath", "y"]);
    expect((await branch()).active).toBe(true);
    await run(["7", id, "y"]);
    await expect(
      manageShops(
        client,
        {
          question: async () => {
            await pool.query("UPDATE shops SET name='Concurrent' WHERE id=$1", [
              id,
            ]);
            return "y";
          },
        },
        { production: false, menu: true, entries: { id, name: "Stale" } },
      ),
    ).rejects.toThrow("registry changed");
    expect((await branch()).name).toBe("Concurrent");
  } finally {
    client.release();
  }
});

test("shop location exports, reviews, corrections and atomic imports", () => locationImportScenario(pool));

const missingLocation = {
  latitude: null, longitude: null, location_source: null, location_verified_at: null,
};

test("existing branches migrate without pins and PostgreSQL rejects invalid location writes", async () => {
  const branch = (await pool.query("SELECT * FROM shops WHERE slug='legacy-pin'")).rows[0];
  expect(branch).toMatchObject({ ...missingLocation, active: false, name: "Legacy" });
  for (const values of [
    [null, 1, "manual", new Date()], [1, null, "manual", new Date()],
    [1, 1, null, new Date()], [1, 1, "manual", null], [null, null, null, new Date()],
    [NaN, 1, "manual", new Date()], [1, Infinity, "manual", new Date()],
    [91, 1, "manual", new Date()], [1, -181, "manual", new Date()],
    [0, 0, "manual", new Date()], [1, 1, "guess", new Date()],
  ]) {
    await expect(pool.query(`UPDATE shops SET latitude=$1, longitude=$2, location_source=$3,
      location_verified_at=$4 WHERE slug='legacy-pin'`, values))
      .rejects.toMatchObject({ constraint: "shops_verified_location" });
  }
});

test("location verification is independent of contacts and follows branch moves and status", async () => {
  const client = await pool.connect();
  try {
    const input = { name: "Pins", address: "4 Avenue", city: "City", neighbourhood: "Centre",
      country: "GR", website: "https://pins.example.org" };
    const point = { latitude: 40, longitude: 22, locationSource: "manual" } as const;
    const { id } = await registerShop(client, input, "pins-city", point);
    const read = async () => (await client.query(`SELECT s.*, s.updated_at::text AS version,
      l.verified_at AS link_time FROM shops s JOIN shop_links l ON s.id=l.shop_id WHERE s.id=$1`, [id])).rows[0];
    const run = (answers: string[], entries?: unknown) => manageShops(client,
      { question: async () => answers.shift() ?? "" }, { menu: true, production: false, entries });
    const first = await read();
    expect(first).toMatchObject({ latitude: 40, longitude: 22, location_source: "manual",
      location_verified_at: expect.any(Date) });
    await run(["y"], { id, name: "New Pins", phone: "+302100000000" });
    const renamed = await read();
    expect(renamed.location_verified_at).toEqual(first.location_verified_at);
    const corrected = { ...point, longitude: 23, locationSource: "openstreetmap" };
    await expect(verifyShopLocation(client, { id, updatedAt: first.version }, corrected)).rejects.toThrow("changed");
    await verifyShopLocation(client, { id, updatedAt: renamed.version }, corrected);
    const pinned = await read();
    expect(pinned).toMatchObject({ verified_at: renamed.verified_at, link_time: renamed.link_time,
      longitude: 23, location_source: "openstreetmap" });
    expect(pinned.version).not.toBe(renamed.version);
    expect(pinned.location_verified_at.getTime()).toBeGreaterThan(first.location_verified_at.getTime());
    for (const edit of [{ address: "5 Avenue" }, { city: "Town" }, { country: "Italy" }]) {
      await run(["y"], { id, ...edit });
      const moved = await read();
      expect(moved).toMatchObject(missingLocation);
      await verifyShopLocation(client, { id, updatedAt: moved.version, address: "New " + moved.address }, point);
      expect(await read()).toMatchObject({ address: "New " + moved.address, longitude: 22 });
    }
    await run(["5", id, "y"]);
    expect(await read()).toMatchObject({ active: false, latitude: 40 });
    await run(["6", id, "y"]);
    expect(await read()).toMatchObject({ active: true, ...missingLocation });
  } finally {
    client.release();
  }
});

test("upgrade and repeat migration preserve identity and produce twenty-five tables", async () => {
  const tables = await pool.query(
    "select tablename from pg_tables where schemaname='public'",
  );
  expect(tables.rows).toHaveLength(25);
  expect(tables.rows.map((row) => row.tablename)).toEqual(
    expect.arrayContaining([
      "vocabulary_aliases",
      "vocabulary_versions",
      "insight_vocabulary",
      "album_genres",
      "album_search_results",
    ]),
  );
  const [item] = await db
    .select()
    .from(libraryItems)
    .where(eq(libraryItems.id, legacyId));
  expect(item).toMatchObject({
    userId: "fixture",
    status: "want",
    savedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const duplicate = await pool.query(
    `insert into bookmarks (user_id,album_id)
    values ('fixture',$1) on conflict do nothing returning id`,
    [item.albumId],
  );
  expect(duplicate.rowCount).toBe(0);
  const migrated =
    await pool.query(`select i.genres, t.name from album_insights i
    join insight_tags it on it.insight_id=i.id join tags t on t.id=it.tag_id where i.user_id='fixture'`);
  expect(migrated.rows).toEqual([
    { genres: ["Shoe gaze", "shoegaze"], name: "shoegaze" },
  ]);
  const legacy = await pool.query(
    "select user_id from album_insights where summary = 'Legacy insight'",
  );
  expect(legacy.rows).toEqual([{ user_id: null }]);
  expect(
    await db.select().from(user).where(eq(user.id, "fixture")),
  ).toHaveLength(1);
});

async function login(email: string, secret = password) {
  const response = await auth.api.signInEmail({
    body: { email, password: secret },
    asResponse: true,
  });
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { status: response.status, headers: new Headers({ cookie }) };
}

test("unverified users are blocked, verification enables login, expiry revokes access", async () => {
  const email = "expiry@example.com";
  const verify = await register(email, password);
  expect((await login(email)).status).toBe(403);
  await verify();
  const { headers } = await login(email);
  const current = await auth.api.getSession({ headers });
  expect(current?.user.email).toBe(email);
  await db
    .update(session)
    .set({ expiresAt: new Date(0) })
    .where(eq(session.userId, current!.user.id));
  expect(!!(await auth.api.getSession({ headers }))).toBe(false);
});

test("local password login keeps the email unverified until the owner follows a requested link", async () => {
  const registrations: string[] = [];
  const local = createAuth(
    pool,
    readAuthEnvironment({
      ...process.env,
      NODE_ENV: "development",
      LOCAL_SKIP_EMAIL_VERIFICATION: "true",
    }),
    async (to, _, link) => {
      inbox.set(to, link);
    },
    (_, method) => registrations.push(method),
  );
  const email = "local@example.com";
  await local.api.signUpEmail({ body: { name: "Local", email, password } });
  const response = await local.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
  expect((await local.api.getSession({ headers }))?.user.emailVerified).toBe(
    false,
  );
  expect(registrations).toEqual(["email"]);
  expect(inbox.has(email)).toBe(false);
  const requestLink = (address: string) =>
    local.api.sendVerificationEmail({
      headers,
      body: { email: address, callbackURL: "/profile" },
      asResponse: true,
    });
  expect((await requestLink("other@example.com")).status).toBe(400);
  expect((await requestLink(email)).ok).toBe(true);
  const verify = await local.handler(
    new Request(inbox.get(email)!, { headers }),
  );
  expect(verify.status).toBe(302);
  expect(new URL(verify.headers.get("location")!, origin).pathname).toBe(
    "/profile",
  );
  expect((await local.api.getSession({ headers }))?.user.emailVerified).toBe(
    true,
  );
});

test("reset is non-enumerating, single use and revokes existing sessions", async () => {
  const email = "reset@example.com";
  await (
    await register(email, password)
  )();
  const { headers } = await login(email);
  const reset = (address: string) =>
    auth.api.requestPasswordReset({
      body: { email: address, redirectTo: "/sign-in" },
    });
  expect(await reset(email)).toEqual(await reset("unknown@example.com"));
  const redirect = await auth.handler(new Request(inbox.get(email)!));
  const token = new URL(
    redirect.headers.get("location")!,
    origin,
  ).searchParams.get("token")!;
  const newPassword = randomUUID();
  const submit = () =>
    auth.api.resetPassword({ body: { token, newPassword }, asResponse: true });
  expect((await submit()).ok).toBe(true);
  expect((await submit()).ok).toBe(false);
  expect(!!(await auth.api.getSession({ headers }))).toBe(false);
  expect((await login(email)).status).toBe(401);
  expect((await login(email, newPassword)).status).toBe(200);
});

test("Google starts only at the configured callback and foreign origins fail", async () => {
  const start = (site: string) =>
    auth.handler(
      new Request(origin + "/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          origin: site,
          cookie: "test=1",
          "content-type": "application/json",
        },
        body: JSON.stringify({ provider: "google", callbackURL: "/home" }),
      }),
    );
  expect((await start("https://example.invalid")).ok).toBe(false);
  const response = await start(origin);
  const url = new URL((await response.json()).url);
  expect(url.hostname).toBe("accounts.google.com");
  expect(url.searchParams.get("redirect_uri")).toBe(
    origin + "/api/auth/callback/google",
  );
  expect(url.searchParams.has("state")).toBe(true);
});

test("two verified sessions cannot read or delete each other's records by guessing IDs", async () => {
  async function identity(email: string) {
    await (
      await register(email, password)
    )();
    const { headers } = await login(email);
    return (await auth.api.getSession({ headers }))!.user;
  }
  const a = await identity("first@example.com");
  const b = await identity("second@example.com");
  const userId = a.id;
  const [album] = await db
    .insert(albums)
    .values({
      title: "Test",
      artistCredit: "Test",
      musicbrainzReleaseGroupId: randomUUID(),
      fetchedAt: new Date(),
      metadata: {},
      provenance: {},
    })
    .returning();
  const [scan] = await db
    .insert(scans)
    .values({ userId, status: "pending", idempotencyKey: "one" })
    .returning();
  const [mark] = await db
    .insert(libraryItems)
    .values({ userId, albumId: album.id })
    .returning();
  const [key] = await db
    .insert(aiCredentials)
    .values({
      userId,
      provider: "openai",
      ciphertext: "fixture",
      nonce: "fixture",
      authTag: "fixture",
      keyVersion: 1,
    })
    .returning({ id: aiCredentials.id });
  await db.insert(userSettings).values({ userId });
  expect(
    await db.select().from(userSettings).where(ownedBy(b).settings),
  ).toHaveLength(0);
  expect(
    await db.delete(userSettings).where(ownedBy(b).settings).returning(),
  ).toHaveLength(0);
  expect(
    await db.select().from(userSettings).where(ownedBy(a).settings),
  ).toHaveLength(1);
  for (const [table, row] of [
    [scans, scan],
    [libraryItems, mark],
    [aiCredentials, key],
  ] as const) {
    expect(
      await db
        .select({ id: table.id })
        .from(table)
        .where(ownedBy(b).record(table, row.id)),
    ).toHaveLength(0);
    expect(
      (await db.delete(table).where(ownedBy(b).record(table, row.id))).rowCount,
    ).toBe(0);
    expect(
      await db
        .select({ id: table.id })
        .from(table)
        .where(ownedBy(a).record(table, row.id)),
    ).toHaveLength(1);
  }
  const usage = {
    userId,
    scanId: scan.id,
    requestId: randomUUID(),
    provider: "openai",
    model: "fixture",
    operation: "identify",
    billingMode: "byok",
    status: "failed",
  } as const;
  await expect(
    db.insert(aiUsage).values({ ...usage, userId: b.id }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    db.insert(aiUsage).values({ ...usage, inputTokens: -1 }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  await expect(
    db.insert(libraryItems).values({ userId, albumId: album.id }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await db.delete(scans).where(ownedBy(a).record(scans, scan.id));
  expect(
    await db
      .select()
      .from(libraryItems)
      .where(ownedBy(a).record(libraryItems, mark.id)),
  ).toHaveLength(1);
});

test("sign-in throttling cannot be bypassed by changing forwarding headers", async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const response = await auth.handler(
      new Request(origin + "/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "x-forwarded-for": "192.0.2." + i,
        },
        body: JSON.stringify({ email: "missing@example.com", password }),
      }),
    );
    statuses.push(response.status);
  }
  expect(statuses[0]).toBe(401);
  expect(statuses.at(-1)).toBe(429);
});

aiScenarios(db, async () => {
  const email = randomUUID() + "@example.com";
  await (
    await register(email, password)
  )();
  const { headers } = await login(email);
  return (await auth.api.getSession({ headers }))!.user;
});

metadataScenarios(db);
scanScenarios(db);
albumScenarios(db);
discoveryScenarios(db);
digScenarios(db);
relatedScenarios(db);
creditScenarios(db);
devSeedScenario(pool, auth);
