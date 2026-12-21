import { expect, test } from "vitest";
import { calibration, validation } from "./similarity-examples";
import { compare, prepare, type Profile } from "../src/server/similarity/score";
import { cutoff } from "../src/server/similarity/rank";

function sample(genres: string[], subgenres: string[]): Profile {
  const options = (values: string[]) => values.map(id => ({ id, label: id }));
  return {
    artist: "", firstReleaseDate: null,
    insights: { genres: options(genres), subgenres: options(subgenres),
      moods: options(["Warm"]), characteristics: [], instrumentation: [] },
  };
}

test("canonical identity determines matches and the display label explains them", () => {
  const left = sample(["one"], []);
  const right = sample(["two"], []);
  right.insights.genres = [{ id: "two", label: "one" }];
  expect(compare(prepare(left), prepare(right)).enoughEvidence).toBe(false);
  right.insights.genres = [{ id: "one", label: "changed spelling" }];
  expect(compare(prepare(left), prepare(right)).sharedTags[0]).toEqual({ category: "genre", name: "one" });
});

test("genre union vs alternating five on the same fixtures, including late matches", () => {
  const a = sample(["jazz", "soul", "funk", "blues", "rock"], ["jazz", "bebop", "fusion", "swing", "cool jazz"]);
  expect([...prepare(a, true).genres]).toEqual(["jazz", "soul", "bebop", "funk", "fusion"]);
  expect(prepare(a).genres.size).toBe(9);
  const pairs: typeof calibration = [...calibration, ...validation,
    ["identical dense records", true, a, a],
    ["shared later styles", true, a, sample(["blues", "rock"], ["swing", "cool jazz"])],
    ["incidental lead styles", false, a, sample(["jazz", "soul", "house", "dance", "pop"], ["disco", "deep house"])],
    ["dense and disjoint", false, a, sample(["ambient", "techno", "house"], ["drone", "acid house", "dub"])],
  ];
  function measure(cap: boolean) {
    let hits = 0, missed = 0, falsePositives = 0;
    for (const [, expected, left, right] of pairs) {
      const match = compare(prepare(left, cap), prepare(right, cap));
      const related = match.enoughEvidence && match.score >= cutoff;
      if (expected && related) hits++;
      if (expected && !related) missed++;
      if (!expected && related) falsePositives++;
    }
    return { pairs: pairs.length, hits, missed, falsePositives };
  }
  const union = measure(false), capped = measure(true);
  console.table({ union, capped });
  expect(union.missed).toBeLessThan(capped.missed);
  expect(union.falsePositives).toBeLessThanOrEqual(capped.falsePositives);
});
