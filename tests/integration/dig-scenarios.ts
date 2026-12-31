import { publicDiscoverRepository } from "../../src/server/repositories/public-discover";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test } from "vitest";
import { scans, shops } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { homeSections, inactivityMs, type DigQuery } from "../../src/lib/digs";
import { digStatement, readDigs, readScanFeedback } from "../../src/server/repositories/digs";
import { aiRepository } from "../../src/server/repositories/ai";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { scanRepository } from "../../src/server/repositories/scans";
import { shopRepository } from "../../src/server/repositories/shops";
import { metadataRepository } from "../../src/server/repositories/metadata";

export function digScenarios(db: NodePgDatabase) {
  async function fixture() {
    const owner = { id: randomUUID() };
    await db.insert(user).values({ ...owner, name: "Digger", email: owner.id + "@example.com" });
    const album = await metadataRepository(db).save({
      title: "Test", artist: "Example", firstReleaseDate: "1980", musicbrainzId: randomUUID(),
    }, new Date());
    const scan = async (ms: number, shopId: string | null = null, capturedAt?: Date) => {
      const id = randomUUID();
      await db.insert(scans).values({ id, userId: owner.id, albumId: album.id, shopId,
        capturedAt, scannedAt: new Date(ms), status: "completed", idempotencyKey: randomUUID() });
      return id;
    };
    return { owner, album, scan, repo: discoveryRepository(db, owner),
      read: (query: DigQuery) => readDigs(db, owner, query) };
  }

  test("public directory and profile share only active branch facts and checked contacts", async () => {
    const id = randomUUID();
    const facts = { slug: id, name: "Records", address: "Road", neighbourhood: "Centre", city: "City", country: "GR" };
    await db.insert(shops).values({ ...facts, id, phone: "+302123456789" });
    const catalog = publicDiscoverRepository(db);
    expect(await catalog.shop(id)).toEqual({ ...facts, contacts: {}, location: null });
    const location = { latitude: 38, longitude: 23 };
    await db.update(shops).set({ verifiedAt: new Date(), ...location, locationSource: "manual",
      locationVerifiedAt: new Date() }).where(eq(shops.id, id));
    const { owner } = await fixture();
    const personal = await shopRepository(db, owner).list();
    expect(personal.find(row => row.id === id)?.location).toEqual(location);
    expect(await catalog.directory()).toContainEqual({ ...facts, location, contacts: { phone: "+302123456789", email: null } });
    await db.update(shops).set({ active: false }).where(eq(shops.id, id));
    expect(await catalog.shop(id)).toBeNull();
    expect((await catalog.directory()).some(shop => shop.slug === id)).toBe(false);
  });

  test("the test shop is private even for direct assignments and earlier encounters", async () => {
    const john = await fixture();
    await db.update(user).set({ email: "john@doe.com" }).where(eq(user.id, john.owner.id));
    const { owner, repo, read, album, scan } = await fixture();
    const id = randomUUID();
    await db.insert(shops).values({ id, slug: "johns-test-shop-skg", name: "John's Test Shop",
      address: "Road", city: "City", neighbourhood: "North", country: "GR" });
    const catalog = publicDiscoverRepository(db);
    expect(await catalog.shop("johns-test-shop-skg")).toBeNull();
    expect((await catalog.directory()).some(shop => shop.slug === "johns-test-shop-skg")).toBe(false);
    const allowed = shopRepository(db, john.owner);
    const denied = shopRepository(db, owner);
    expect((await allowed.list()).some(shop => shop.id === id)).toBe(true);
    await allowed.edit(await john.scan(1), id);
    expect((await john.read({ view: "home" })).digs[0].shop?.name).toBe("John's Test Shop");
    expect((await denied.list()).some(shop => shop.id === id)).toBe(false);
    const saved = await repo.save(album.id, "want", album.musicbrainzId);
    await expect(denied.assignSaved(album.id, saved.row.id, id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(scanRepository(db, owner).create(randomUUID(), Date.now(), undefined, id))
      .rejects.toMatchObject({ code: "INVALID_SHOP" });
    const prior = await scan(1, id);
    await expect(denied.edit(prior, id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await denied.forAlbum(album.id))[0].shop).toBeNull();
    expect((await repo.list("scans", { limit: 1 })).items[0].shop).toBeNull();
    expect((await repo.list("scans", { limit: 1 }, id)).items).toEqual([]);
    expect((await read({ view: "home" })).digs[0].shop).toBeNull();
    expect((await read({ view: "shop", shopId: id, limit: 1 })).digs).toEqual([]);
  });

  test("only assigned searches participate in digs and clearing a shop keeps History", async () => {
    const { owner, repo, read, album, scan } = await fixture();
    const [match] = await repo.catalogue({ ids: [album.musicbrainzId] });
    await repo.recordSearch(match, randomUUID());
    const directory = shopRepository(db, owner);
    const [entry] = (await repo.list("scans", { limit: 1 })).items;
    expect((await directory.forAlbum(album.id))[0].scans[0].digScans).toBe(0);
    const branch = randomUUID();
    await db.insert(shops).values({ id: branch, slug: branch, name: "Records",
      address: "Road", city: "City", neighbourhood: "North", country: "GR" });
    await directory.edit(entry.id, branch);
    expect((await read({ view: "home" })).digs).toMatchObject([{ id: entry.id, scans: 1, searches: 1, items: [{ manualSearch: true }] }]);
    const covers = await Promise.all([1, 2, 3, 4].map(i => scan(Date.parse(entry.timestamp) + i * 1000, branch)));
    const [visit] = (await read({ view: "archive", limit: 1 })).digs;
    expect(visit).toMatchObject({ scans: 5, searches: 1 });
    expect(visit.items.map(item => item.id)).toEqual(covers.reverse());
    for (const id of covers) await repo.removeScan(id);
    await directory.edit(entry.id, null);
    expect((await read({ view: "home" })).digs).toEqual([]);
    expect((await repo.list("scans", { limit: 1 })).items).toEqual([entry]);
  });

  test("assigning a saved album preserves the original date and quota under concurrent requests", async () => {
    const { owner, repo, album } = await fixture();
    const other = await fixture();
    const saved = (await repo.save(album.id, "want", album.musicbrainzId)).row;
    const directory = shopRepository(db, owner);
    const branch = randomUUID();
    const ai = aiRepository(db, owner);
    const limits = { limit: 1, reserve: 1, budget: 10000 };
    const entry = { libraryItemId: saved.id, provider: "openai", model: "test",
      billingMode: "hosted", operation: "enrich" } as const;
    await expect(aiRepository(db, other.owner).reserve({ ...entry, requestId: randomUUID() }, limits))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    await ai.reserve({ ...entry, requestId: randomUUID() }, limits);
    const assign = () => directory.assignSaved(album.id, saved.id, branch);
    await expect(assign()).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await db.insert(shops).values({ id: branch, slug: branch, name: "Records",
      address: "Road", city: "City", neighbourhood: "North", country: "GR" });
    await expect(shopRepository(db, other.owner).assignSaved(album.id, saved.id, branch))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    const results = await Promise.allSettled([assign(), assign()]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const history = await repo.list("scans", { limit: 20 });
    expect(history.items).toMatchObject([{ albumId: album.id, shop: { id: branch } }]);
    expect(Date.parse(history.items[0].timestamp)).toBe(saved.savedAt.getTime());
    await ai.reserve({ ...entry, requestId: randomUUID() }, limits);
    expect((await ai.allowance(limits)).used).toBe(1);
    await repo.removeScan(history.items[0].id);
    expect((await ai.allowance(limits)).used).toBe(1);
  });

  test("scan feedback is private, follows capture order and prioritizes Library status", async () => {
    const { owner, album, scan, repo } = await fixture();
    const other = await fixture();
    const feedback = (id: string) => readScanFeedback(db, owner, id);
    const now = Date.now();
    const branch = randomUUID();
    await db.insert(shops).values({ id: branch, slug: branch, name: "Vinyl Room",
      address: "Road", city: "City", neighbourhood: "North", country: "GR" });
    const recent = await scan(now, branch);
    const earlier = new Date(now - 60000);
    const first = await scan(now + 1, branch, earlier);
    expect(await feedback(first)).toBeUndefined();
    expect(await feedback(recent)).toEqual({ kind: "sameDig", scannedAt: earlier.toISOString() });
    const away = await scan(now + 2);
    expect(await feedback(away)).toEqual({
      kind: "previousDig", shop: "Vinyl Room", scannedAt: new Date(now).toISOString(),
    });
    const later = await scan(now + 2 + inactivityMs);
    expect(await feedback(later)).toEqual({
      kind: "previousDig", shop: null, scannedAt: new Date(now + 2).toISOString(),
    });
    const { row } = await repo.save(album.id);
    expect(await feedback(recent)).toEqual({ kind: "want" });
    await repo.updateStatus(row.id, "have");
    expect(await feedback(later)).toEqual({ kind: "have" });
    expect(await readScanFeedback(db, other.owner, later)).toBeUndefined();
    const foreign = await other.scan(now + 3 + inactivityMs);
    await db.update(scans).set({ albumId: album.id }).where(eq(scans.id, foreign));
    expect(await readScanFeedback(db, other.owner, foreign)).toBeUndefined();
  });

  test("reverse confirmations use capture order for Home, History, shop recency and dig splits", async () => {
    const { owner, scan, read, repo } = await fixture();
    const [a, b] = [randomUUID(), randomUUID()];
    await db.insert(shops).values([a,b].map(id => ({
      id, slug: id, name: id, address: "Road", city: "City", neighbourhood: "North", country: "GR",
    })));
    const hour = 3600000;
    const now = Date.now();
    const latest = await scan(now - 3, a, new Date(now - 4 * hour));
    const middle = await scan(now - 2, b, new Date(now - 6.5 * hour));
    const first = await scan(now - 1, a, new Date(now - 9 * hour));
    const ids = [latest, middle, first];
    const home = homeSections((await read({ view: "home" })).digs);
    expect(home.current).toBeUndefined();
    expect(home.recent.map(d => d.id)).toEqual(ids);
    expect(home.scans.map(i => i.id)).toEqual(ids);
    expect((await repo.list("scans", { limit: 3 })).items.map(i => i.id)).toEqual(ids);
    expect((await shopRepository(db, owner).list()).filter(s => s.lastScan).map(s => s.id)).toEqual([a,b]);
    const detail = () => read({ view: "detail", anchor: latest, limit: 20 });
    await scan(now, a, new Date(now - 6 * hour));
    expect((await detail()).digs[0].scans).toBe(1);
    await scan(now, a, new Date(now - 5 * hour));
    expect((await detail()).digs[0].scans).toBe(3);
    await scan(now, b, new Date(now - 4.5 * hour));
    expect((await detail()).digs[0].scans).toBe(1);
  });

  test("equal legacy and capture times use scan ID across pages, digs and shop summaries", async () => {
    const { owner, repo, read, album } = await fixture();
    const [a, b] = [randomUUID(), randomUUID()].sort();
    const [older, newer] = [randomUUID(), randomUUID()].sort();
    const time = new Date(Date.now() - inactivityMs);
    await db.insert(shops).values([a,b].map((id, i) => ({
      id, slug: id, name: i ? "Z" : "A", address: "Road", city: "City", neighbourhood: "North", country: "GR",
    })));
    const common = { userId: owner.id, albumId: album.id, status: "completed" } as const;
    await db.insert(scans).values([
      { ...common, id: older, shopId: a, scannedAt: time, idempotencyKey: randomUUID() },
      { ...common, id: newer, shopId: b, scannedAt: new Date(), capturedAt: time, idempotencyKey: randomUUID() },
    ]);
    const first = await repo.list("scans", { limit: 1 });
    const [stamp, id] = first.nextCursor!.split("~");
    const second = await repo.list("scans", { limit: 1, cursor: [stamp, id] });
    expect([first.items[0].id, second.items[0].id]).toEqual([newer, older]);
    expect(second.nextCursor).toBeNull();
    expect((await read({ view: "home" })).digs.map(d => d.id)).toEqual([newer, older]);
    const directory = shopRepository(db, owner);
    expect((await directory.list()).slice(0, 2).map(s => s.id)).toEqual([b, a]);
    expect((await directory.forAlbum(album.id)).map(g => g.shop?.id)).toEqual([b, a]);
    await repo.save(album.id);
    expect((await repo.list("library", { limit: 1 })).items[0].shop?.id).toBe(b);
  });

  test("elapsed time across midnight, DST and long visits, exact cutoff, ties and independent pages", async () => {
    const { scan, read, repo } = await fixture();
    const t = Date.parse("2025-03-08T23:30:00-05:00");
    const start = await scan(t);
    const middle = await scan(t + inactivityMs - 1);
    const end = await scan(Date.parse("2025-03-09T04:00:00-04:00"));
    const last = t + 5 * 3600000;
    await scan(last);
    const ties = [await scan(last + inactivityMs), await scan(last + inactivityMs)].sort();
    await scan(last + 2 * inactivityMs + 1);
    const page = await read({ view: "archive", limit: 2 });
    expect(page.digs.map(d => d.scans)).toEqual([1, 2]);
    expect(page.digs[1].id).toBe(ties[0]);
    expect((await read({ view: "archive", limit: 2, cursor: page.nextCursor! })).digs)
      .toMatchObject([{ id: start, scans: 4, albums: 1 }]);
    const query = { view: "detail", anchor: end, limit: 2 } as const;
    const first = await read(query);
    expect(first.nextCursor).toBe(end);
    expect((await read({ ...query, cursor: end })).digs[0].items.map(i => i.id)).toEqual([middle, start]);
    await repo.removeScan(middle);
    expect((await read(query)).digs[0].scans).toBe(2);
    await repo.removeScan(end);
    await expect(read(query)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("A → B → A, corrections, inactive shops, branch and dig Want, private anchors", async () => {
    const { scan, read, repo, album } = await fixture();
    const foreign = await fixture();
    const [a, b] = [randomUUID(), randomUUID()];
    await db.insert(shops).values([a,b].map(id => ({
      id, slug: id, name: id, active: id === a, address: "Road", city: "City", neighbourhood: "North", country: "GR",
    })));
    const t = Date.now() - 60000;
    const anchor = await scan(t, a);
    await foreign.scan(t + 1, b);
    await scan(t + 2, a);
    const between = await scan(t + 3, b);
    const latest = await scan(t + 4, a);
    const detail = { view: "detail", anchor, limit: 20, status: "want" } as const;
    await expect(foreign.read(detail)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await read(detail)).digs[0].items).toEqual([]);
    const { row } = await repo.save(album.id);
    expect((await read(detail)).digs[0]).toMatchObject({ scans: 2, wanted: 1, matches: 1 });
    const shop = { view: "shop", shopId: a, limit: 20 } as const;
    expect((await read(shop)).digs.map(d => d.scans)).toEqual([1, 2]);
    expect((await read({ ...shop, status: "want" })).digs).toMatchObject([{ id: latest }]);
    const home = homeSections((await read({ view: "home" })).digs);
    expect(home.current?.id).toBe(latest);
    expect(home.recent[0].shop?.active).toBe(false);
    expect(home.scans).toHaveLength(3);
    expect((await read(detail)).digs[0].items[0].status).toBe("want");
    await repo.updateStatus(row.id, "have");
    const have = await read({ ...detail, status: "have" });
    expect(have.digs[0]).toMatchObject({ scans: 2, wanted: 0, have: 1, matches: 1, items: [{ status: "have" }] });
    expect((await read(detail)).digs[0].items).toEqual([]);
    const all = await read({ view: "detail", anchor, limit: 20 });
    expect(all.digs[0].items.map(item => item.status)).toEqual(["have", "have"]);
    expect(have.digs[0].items[0].id).toBe(all.digs[0].items[0].id);
    expect((await read({ ...shop, status: "want" })).digs).toEqual([]);
    await db.update(scans).set({ shopId: a }).where(eq(scans.id, between));
    expect((await read(shop)).digs).toMatchObject([{ scans: 4 }]);
  });

  test("only completion joins a pending attempt to the timeline and viewing leaves usage unchanged", async () => {
    const { owner, album, read, scan } = await fixture();
    const id = randomUUID();
    await scan(Date.now() - inactivityMs - 1000);
    await db.insert(scans).values({ id, userId: owner.id, status: "needs_confirmation", idempotencyKey: randomUUID() });
    expect(homeSections((await read({ view: "home" })).digs).current).toBeUndefined();
    await db.update(scans).set({ status: "completed", albumId: album.id, scannedAt: new Date() }).where(eq(scans.id, id));
    const { current, recent } = homeSections((await read({ view: "home" })).digs);
    expect(current?.id).toBe(id);
    expect(recent).toHaveLength(1);
    await read({ view: "archive", limit: 20 });
    await read({ view: "detail", anchor: id, limit: 20 });
    expect((await db.execute(sql`select id from ai_usage where user_id = ${owner.id}`)).rows).toEqual([]);
  });

  test("album encounters count the full private dig before filtering to one album", async () => {
    const { owner, album, scan, repo } = await fixture();
    const other = await fixture();
    const t = Date.now() - 3 * inactivityMs;
    const first = await scan(t);
    const second = await scan(t + inactivityMs);
    await other.scan(t + inactivityMs + 1);
    const [extra] = await db.insert(scans).values({
      userId: owner.id, albumId: other.album.id, status: "completed",
      scannedAt: new Date(t + inactivityMs + 2), idempotencyKey: randomUUID(),
    }).returning();
    const history = shopRepository(db, owner);
    expect(await history.forAlbum(album.id)).toMatchObject([
      { shop: null, scans: [{ id: second, digScans: 2 }, { id: first, digScans: 1 }] },
    ]);
    expect(await shopRepository(db, other.owner).forAlbum(album.id)).toEqual([]);
    await repo.removeScan(extra.id);
    expect((await history.forAlbum(album.id))[0].scans[0].digScans).toBe(1);
  });

  test("large histories return bounded previews and detail pages", async () => {
    const { owner, album, read } = await fixture();
    await db.execute(sql`insert into scans (user_id, album_id, status, scanned_at, idempotency_key)
      select ${owner.id}, ${album.id}, 'completed', now() - i * interval '1 minute', i::text
      from generate_series(0, 9999) i`);
    const home = { view: "home" } as const;
    const plan = await db.execute(sql`explain (analyze, format json) ${digStatement(owner, home)}`);
    expect(plan.rows[0]["QUERY PLAN"]).toMatchObject([{ Plan: { "Actual Rows": 20 } }]);
    const { current, recent } = homeSections((await read(home)).digs);
    expect(current?.scans).toBe(10000);
    expect(current?.items).toHaveLength(20);
    expect(recent).toEqual([]);
    expect((await read({ view: "detail", anchor: current!.id, limit: 20 })).nextCursor).toBeTruthy();
  });
}
