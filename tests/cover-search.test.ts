import { expect, test } from "vitest";
import { broaderQueries, rankCoverMatches } from "../src/lib/cover-search";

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
