import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { comparison } from "../scripts/vocabulary-compare.mjs";
import { archivedSnapshot, options, snapshot } from "../scripts/vocabulary.mjs";

const current = archivedSnapshot("0.1.0");
const candidate = snapshot();
const empty = { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [] };

test("comparison validates both snapshots and accepts no write mode", () => {
  expect(current.digest).toBe("53a1436faae47428965ca3ffdd21a923473aa12681d304490fbb28355fcaeb1b");
  expect(current.tags).toHaveLength(2698);
  expect(current.aliases).toHaveLength(1092);
  expect(candidate.version).toBe("0.2.0");
  expect(candidate.tags.filter(t => t.category === "genres")).toEqual(current.tags.filter(t => t.category === "genres"));
  expect(() => archivedSnapshot("../0.1.0")).toThrow();
  for (const command of ["compare", "production-compare"]) {
    expect(options([command])).toMatchObject({ comparing: true, production: command.startsWith("production"), write: false });
    expect(() => options([command, "--write"])).toThrow();
  }
});

test("compare before and after caps, distinguish personal data, and omit private text and IDs", () => {
  const audit = comparison(current, candidate);
  const id = randomUUID();
  audit.visit({ id, revision: randomUUID(), ai: { ...empty,
    moods: ["Pastoral","Joyful","Tense","Warm","Dreamy","Angry","private-marker"],
    characteristics: ["Improvisation","Improvised","Walking bass"], instrumentation: ["Drums","Trap set"] },
    personal: { ...empty, moods: ["Contemplative", "Calm"] } });
  audit.visit({ id: randomUUID(), revision: randomUUID(), ai: null, personal: null });
  const result = audit.result();
  expect(result).toMatchObject({ records: 2, invalid: 1, changedRecords: 1, personalVersions: 1,
    ai: { fields: {
      moods: { input: 7, current: { retained: 5 }, candidate: { matched: 6, overflow: 1 }, lostKeys: 1 },
      characteristics: { candidate: { matched: 3, duplicates: 1 }, deltaRetained: 1 },
      instrumentation: { current: { matched: 1 }, candidate: { matched: 2, retained: 1 } },
      genres: { current: { percent: null }, deltaPoints: null },
    } },
    personal: { total: { input: 2, deltaPoints: 100 }, fields: { moods: { recoveredSections: 1 } } },
  });
  expect(JSON.stringify(result)).not.toContain("private-marker");
  expect(JSON.stringify(result)).not.toContain(id);
});
