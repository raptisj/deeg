import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";
import { expect, test } from "vitest";
import { localTarget, snapshot, synchronize } from "../../scripts/vocabulary.mjs";

test("upgrade existing links, preview, serialize, fail atomically and retire without backfill", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const target = localTarget(url.href);
  if (!target.database.startsWith("deeg_test_")) throw new Error("Use pnpm test:integration");
  const admin = new pg.Client(target);
  const database = "deeg_test_" + randomBytes(10).toString("hex");
  url.pathname = "/" + database;
  const db = new pg.Client(localTarget(url.href));
  const run = async (...args: string[]) => (await promisify(execFile)(process.execPath,
    ["scripts/vocabulary.mts", ...args], { env: { NODE_ENV: "test", DATABASE_URL: url.href } })).stdout;
  const state = async () => (await db.query(`select
    (select count(*)::int from tags where active) tags,
    (select count(*)::int from vocabulary_aliases where active) aliases,
    (select count(*)::int from vocabulary_versions) versions`)).rows[0];
  const history = async () => (await db.query(`select i.revision,i.genres,i.personal,t.name,it.tag_id,it.source,it.position
    from insight_tags it join album_insights i on i.id=it.insight_id join tags t on t.id=it.tag_id
    order by it.source,it.position,t.name`)).rows;
  await admin.connect();
  let created = false;
  try {
    await admin.query(`create database "${database}"`);
    created = true;
    await db.connect();
    const migrations = readMigrationFiles({ migrationsFolder: "drizzle" });
    for (const migration of migrations.slice(0, 12)) for (const sql of migration.sql) await db.query(sql);
    await db.query(`
      insert into "user"(id,name,email) values ('fixture','test','test@example.org');
      with a as (insert into albums(musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
        values(gen_random_uuid(),'Test','Test','{}','{}',now()) returning id)
      insert into album_insights(album_id,user_id,summary,provider,model,prompt_version,genres,personal)
      select id,'fixture','Test','openai','test','test','["hip hop"]',
        '{"moods":["Joyful","private-marker"],"instrumentation":["Synth"]}' from a`);
    const legacy = async () => (await db.query("select * from tag_aliases order by category,alias")).rows;
    const spellings = await legacy();
    const before = await history();
    expect(before).toHaveLength(4);
    await db.query("begin");
    for (const migration of migrations.slice(12, 15)) for (const sql of migration.sql) await db.query(sql);
    await db.query("rollback");
    expect((await db.query("select to_regclass('vocabulary_versions'), to_regclass('insight_vocabulary') as projection, to_regclass('album_genres') as genres")).rows[0])
      .toEqual({ to_regclass: null, projection: null, genres: null });
    expect(await history()).toEqual(before);
    expect(await legacy()).toEqual(spellings);
    for (const sql of migrations[12].sql) await db.query(sql);
    expect(await run("status")).toContain("Pending changes");
    const preview = await run("seed", "--dry-run");
    expect(preview).not.toContain("private-marker");
    expect(await state()).toEqual({ tags: 0, aliases: 0, versions: 0 });
    const outputs = await Promise.all([run("seed"), run("seed")]);
    expect(outputs.filter(s => s.includes("committed"))).toHaveLength(1);
    expect(outputs.filter(s => s.includes("Already synchronized"))).toHaveLength(1);
    expect(await state()).toEqual({ tags: 2732, aliases: 1196, versions: 1 });
    expect(await history()).toEqual(before);
    expect((await db.query("select name from tags where vocabulary_label='hip hop'")).rows).toEqual([{ name: "hip-hop" }]);
    expect((await db.query("select active,vocabulary_key from tags where name='private-marker'")).rows)
      .toEqual([{ active: false, vocabulary_key: null }]);
    expect((await db.query("select count(*) from vocabulary_aliases where kind='search-hint'")).rows[0].count).toBe("80");
    expect(await legacy()).toEqual(spellings);
    const data = snapshot();
    const synth = before.find(row => row.name === "synthesizer");
    expect(synth).toBeDefined();
    const conflict = { ...data, version: "0.2.1", tags: data.tags.map(t =>
      t.key === "synthesizer" ? { ...t, key: "another-identity" } : t) };
    await expect(synchronize(db, conflict, true)).rejects.toThrow(/another stable identity/);
    await expect(synchronize(db, { ...data, digest: "0".repeat(64) }, true)).rejects.toThrow(/different digest/);
    const next = { ...data, version: "0.3.0", digest: "1".repeat(64),
      tags: data.tags.filter(t => t.key !== "joyful").map(t =>
        t.key === "synthesizer" ? { ...t, label: "Synthesiser", name: "synthesiser" } : t),
      aliases: data.aliases.filter(a => a.key !== "joyful").map(a =>
        a.alias === "synthesiser" ? { ...a, alias: "synthesizer" } : a) };
    await db.query("alter table vocabulary_versions add constraint test_failure check(version <> '0.3.0')");
    await expect(synchronize(db, next, true)).rejects.toMatchObject({ code: "23514" });
    expect(await state()).toEqual({ tags: 2732, aliases: 1196, versions: 1 });
    await db.query("alter table vocabulary_versions drop constraint test_failure");
    await synchronize(db, next, true);
    expect(await state()).toEqual({ tags: 2731, aliases: 1192, versions: 2 });
    expect(await history()).toEqual(before);
    expect((await db.query("select id from tags where vocabulary_label='Synthesiser'")).rows)
      .toEqual([{ id: synth.tag_id }]);
    expect(await legacy()).toEqual(spellings);
    await expect(synchronize(db, data, true)).rejects.toThrow(/downgrade/);
  } finally {
    await db.end();
    if (created) await admin.query(`drop database "${database}" with (force)`);
    await admin.end();
  }
}, 30000);
