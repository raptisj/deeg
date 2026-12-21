import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";
import { expect, test } from "vitest";
import { archivedSnapshot, localTarget, synchronize } from "../../scripts/vocabulary.mjs";

test("backfill a seeded 0012 database in restartable batches without rewriting insights", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const target = localTarget(url.href);
  if (!target.database.startsWith("deeg_test_")) throw new Error("Use pnpm test:integration");
  const admin = new pg.Client(target);
  const database = "deeg_test_" + randomBytes(10).toString("hex");
  url.pathname = "/" + database;
  const db = new pg.Client(localTarget(url.href));
  const run = async (...args: string[]) => (await promisify(execFile)(process.execPath,
    ["scripts/vocabulary.mts", ...args], { env: { NODE_ENV: "test", DATABASE_URL: url.href } })).stdout;
  const count = async () => (await db.query("select count(*)::int n from insight_vocabulary")).rows[0].n;
  const source = async () => (await db.query(`
    select (select jsonb_agg(i order by id) from album_insights i) originals,
      (select jsonb_agg(t order by insight_id,source,field,position) from insight_tags t) links,
      (select count(*) from ai_usage) charges`)).rows[0];
  await admin.connect();
  let created = false;
  try {
    await admin.query(`create database "${database}"`);
    created = true;
    await db.connect();
    const migrations = readMigrationFiles({ migrationsFolder: "drizzle" });
    for (const migration of migrations.slice(0, 13)) for (const sql of migration.sql) await db.query(sql);
    await db.query(`
      insert into "user"(id,name,email) values ('a','A','a@example.org'),('b','B','b@example.org');
      insert into albums(musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
        values(gen_random_uuid(),'Test','Test','{}','{}',now());
      insert into album_insights(id,album_id,user_id,summary,provider,model,prompt_version,genres,moods,personal)
      select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,id,
        case when n=0 then null when n=1 then 'b' else 'a' end,'private-summary','openai','test',n::text,
        '["Jazz"]','["Joyful","private-marker","Pastoral"]',
        case when n=1 then '{"genres":[],"subgenres":[],"characteristics":[],"moods":["Melancholy"],"instrumentation":["Synth"]}'::jsonb end
      from albums cross join generate_series(0,101) n`);
    const before = await source();
    for (const sql of migrations[13].sql) await db.query(sql);
    await expect(run("compare")).rejects.toThrow(/requires a seeded/);
    await synchronize(db, archivedSnapshot("0.1.0"), true);
    const comparison = async () => {
      const out = await run("compare");
      expect(out).toContain(`LOCAL ${database} READ ONLY`);
      expect(out).not.toContain("private-");
      return JSON.parse(out.split("BEGIN VOCABULARY COMPARISON")[1].split("END VOCABULARY COMPARISON")[0]);
    };
    expect(await comparison()).toMatchObject({
      current: "0.1.0", candidate: "0.2.0", records: 101, changedRecords: 101, personalVersions: 1,
      ai: { fields: { moods: { input: 303, current: { matched: 101 }, candidate: { matched: 202 } } } },
    });
    expect(await count()).toBe(0);
    expect(await source()).toEqual(before);
    expect((await db.query("select version from vocabulary_versions")).rows).toEqual([{ version: "0.1.0" }]);
    await db.query("update vocabulary_aliases set active=false where alias='synth'");
    await expect(run("compare")).rejects.toThrow(/Vocabulary mismatch/);
    await db.query("update vocabulary_aliases set active=true where alias='synth'");
    await run("seed");
    expect(await comparison()).toMatchObject({ current: "0.2.0", candidate: "0.2.0", changedRecords: 0 });
    const diagnostics = async () => {
      const out = await run("diagnose");
      expect(out).toContain(`LOCAL ${database} READ ONLY`);
      expect(out).not.toContain("private-");
      return JSON.parse(out.split("BEGIN VOCABULARY REPORT")[1].split("END VOCABULARY REPORT")[0]);
    };
    expect(await diagnostics()).toMatchObject({
      records: 101, pending: 101, personalVersions: 1,
      ai: { moods: { unmatched: 101, distinctProblems: 1, recurring: 1 } },
    });
    expect(await count()).toBe(0);
    const preview = await run("backfill","--dry-run");
    expect(preview).toContain("pending: 101");
    expect(preview).not.toContain("private-");
    expect(await count()).toBe(0);
    await db.query("update vocabulary_aliases set active=false where alias='synth'");
    await expect(run("backfill")).rejects.toThrow(/Vocabulary mismatch/);
    await expect(run("diagnose")).rejects.toThrow(/Vocabulary mismatch/);
    await run("seed");
    // Make the last page fail. Page one must remain committed.
    await db.query(`alter table insight_vocabulary add constraint last_page
      check (insight_id <> '00000000-0000-4000-8000-000000000101')`);
    await expect(run("backfill")).rejects.toThrow(/23514/);
    expect(await count()).toBe(100);
    await db.query("alter table insight_vocabulary drop constraint last_page");
    expect(await run("backfill")).toContain("written: 1");
    expect(await count()).toBe(101);
    expect(await source()).toEqual(before);
    const state = async () => (await db.query(`select i.user_id, v.ai,v.personal,v.genre_override,v.xmin::text
      from insight_vocabulary v join album_insights i on i.id=v.insight_id order by i.id`)).rows;
    const saved = await state();
    expect((await diagnostics()).pending).toBe(0);
    expect(await state()).toEqual(saved);
    expect(saved[0]).toMatchObject({ user_id: "b", genre_override: "cleared", ai: { moods: ["joyful","pastoral"] },
      personal: { moods: ["melancholic"], instrumentation: ["synthesizer"] } });
    expect(saved.slice(1).every(r => r.user_id === "a" && r.personal === null)).toBe(true);
    expect(await run("backfill")).toContain("written: 0");
    expect(await state()).toEqual(saved);
    // Restoring an edit invalidates only its projection. A competing edit must never be overwritten.
    await db.query("update album_insights set personal=null,revision=gen_random_uuid() where user_id='b'");
    expect(await count()).toBe(100);
    await db.query("begin");
    await db.query("select id from album_insights where user_id='b' for update");
    await expect(run("backfill")).rejects.toThrow(/Incomplete/);
    await db.query("commit");
    expect(await run("backfill")).toContain("written: 1");
    expect((await state())[0]).toMatchObject({ personal: null, genre_override: "none" });
    await db.query("delete from album_insights where user_id='b'");
    expect(await count()).toBe(100);
    expect(await run("backfill","--dry-run")).toContain("pending: 0");
  } finally {
    await db.end();
    if (created) await admin.query(`drop database "${database}" with (force)`);
    await admin.end();
  }
}, 45000);
