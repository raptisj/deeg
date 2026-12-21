import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { collector } from "../scripts/vocabulary-diagnostics.mjs";
import { options, snapshot } from "../scripts/vocabulary.mjs";

const data = snapshot();
const empty = { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [] };
const row = { id: randomUUID(), revision: randomUUID(), ai: empty, personal: null };

test("diagnostics are strictly read-only in both modes", () => {
  for (const command of ["diagnose", "production-diagnose"]) {
    expect(options([command])).toMatchObject({ diagnose: true, write: false, production: command.startsWith("production") });
    expect(() => options([command, "--write"])).toThrow();
  }
});

test("show only public AI suggestions, count repeats across records and exclude invalid input", () => {
  const audit = collector(data);
  const ai = { ...empty, genres: ["rap","hyper-techno"], moods: ["Private-Marker", "private-marker", "Broodingly"],
    characteristics: ["private sparse sound","unrecognized"], instrumentation: ["Drums","Drum kit"] };
  audit.visit({ ...row, ai, personal: { ...empty, moods: ["my private melancholy"], instrumentation: ["DRUMS"] } });
  audit.visit({ ...row, id: randomUUID(), ai: { ...empty, moods: ["broodingly"] } });
  audit.visit({ ...row, ai: { moods: ["not-valid"] } });
  const result = audit.result();
  expect(result).toMatchObject({ records: 3, invalid: 1, personalVersions: 1, drums: { ai: 1, personal: 1 },
    ai: {
      genres: { ambiguous: 1, reasons: { multiple: 1, withheld: 1 } },
      moods: { recurring: 1, distinctProblems: 2, emptied: 2, suggestions: { "probe → Brooding": 2 } },
      characteristics: { suggestions: { "phrase → Sparse": 1 }, retained: 0 },
      instrumentation: { alias: 1, exact: 1, duplicates: 1, retained: 1 },
    }, personal: { instrumentation: { alias: 1, retained: 1 } },
  });
  const output = JSON.stringify(result);
  for (const term of [row.id, row.revision, "private", "broodingly", "not-valid", "unrecognized"])
    expect(output.toLowerCase()).not.toContain(term);
  expect(result.personal.moods).not.toHaveProperty("suggestions");
});
