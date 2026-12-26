import { expect, test } from "vitest";
import { broaderQueries, rankCoverMatches, titleMatches } from "../src/lib/cover-search";

test("guest credits can be shortened without guessing at band names", () => {
  const title = "Impressions of Samos";
  const artist = "Greg Foat and Sokratis Votskos";
  expect(broaderQueries({ artist: artist + " with The Giorgos Pappas Trio", title }))
    .toEqual([{ artist, title }, { q: title }]);
  for (const credit of ["Earth, Wind & Fire", "Belle and Sebastian", "Various Artists"]) {
    expect(broaderQueries({ artist: credit, title })).toEqual([{ q: title }]);
  }
});

test("title results rank by title, artist and year without changing catalog facts", () => {
  const hint = { artist: "Raphaël Melki", title: "Someone I Love", year: 2001 };
  const best = { artist: "Raphael Melki", title: "Someone, I Love!", firstReleaseDate: "2001", musicbrainzId: "a" };
  const earlier = { ...best, firstReleaseDate: "1998", musicbrainzId: "b" };
  const unrelated = { ...best, artist: "Other", firstReleaseDate: null, musicbrainzId: "c" };
  expect(rankCoverMatches(hint, [unrelated, earlier, best, best])).toEqual([best, earlier, unrelated]);
});

test("title-only recovery excludes loose word matches from unrelated records", () => {
  const title = "Someone I Love";
  const candidates = ["For Someone I Love", "Play For Someone You Love", "Someone That I Used to Love", "Someone, I Love!"]
    .map((name, i) => ({ title: name, artist: "Example", firstReleaseDate: null, musicbrainzId: String(i) }));
  expect(titleMatches(title, candidates)).toEqual([candidates[3]]);
});

test("a shorter cover hint replaces the fallback only when grounded in the original credit", () => {
  const credit = { artist: "Example featuring Guest", title: "Record (Deluxe Edition)" };
  const searchHint = { artist: "Example", title: "Record" };
  expect(broaderQueries({ ...credit, searchHint })).toEqual([searchHint, { q: "Record" }]);
  for (const bad of [credit, { artist: "Invented", title: "Record" }, { artist: "Example", title: "Other" }]) {
    expect(broaderQueries({ ...credit, searchHint: bad })).toEqual(broaderQueries(credit));
  }
});
