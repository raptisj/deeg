import type { Interpretation, Selections, TagOption } from "../../lib/insights";

export type Profile = {
  artist: string;
  firstReleaseDate: string | null;
  insights: Selections | Pick<Interpretation, "genres" | "subgenres" | "moods" | "characteristics" | "instrumentation">;
};

// Include the original 0006 tag_aliases, since rollback reads saved strings directly.
const aliases = new Map([
  ["shoe gaze", "shoegaze"], ["shoe-gaze", "shoegaze"],
  ["dreampop", "dream pop"], ["dream-pop", "dream pop"],
  ["hip hop", "hip-hop"], ["hiphop", "hip-hop"], ["trip hop", "trip-hop"],
  ["r&b", "rhythm and blues"], ["rnb", "rhythm and blues"], ["rhythm & blues", "rhythm and blues"],
  ["synth-pop", "synthpop"], ["synth pop", "synthpop"], ["post punk", "post-punk"],
  ["synth", "synthesizer"], ["synthesiser", "synthesizer"], ["sax", "saxophone"],
]);
const unknown = new Set(["", "unknown", "none", "n/a", "unspecified", "not available", "null", "-"]);
const genericCredits = new Set(["various artists", "various", "v/a", "unknown artist", "anonymous", "no artist", "traditional"]);

function normalize(value: string) {
  return value.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
}

// Only rollback and legacy fixtures use strings. Canonical matching uses IDs.
function tags(values: (string | TagOption)[], labels: Map<string, string>) {
  const result = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") {
      labels.set(value.id, value.label);
      result.add(value.id);
      continue;
    }
    const tag = normalize(value);
    if (!unknown.has(tag) && !/\p{Cc}/u.test(tag)) result.add(aliases.get(tag) ?? tag);
  }
  return result;
}

export function prepare({ artist, firstReleaseDate, insights }: Profile, capGenres = false) {
  const labels = new Map<string, string>();
  const union = capGenres ? insights.genres.flatMap((genre, i) =>
    [genre, ...insights.subgenres.slice(i, i + 1)] as (string | TagOption)[])
    .concat(insights.subgenres.slice(insights.genres.length)) : [...insights.genres, ...insights.subgenres];
  const genres = tags(union, labels);
  const credit = normalize(artist);
  const year = Number(firstReleaseDate?.slice(0, 4));
  return {
    labels, genres: capGenres ? new Set([...genres].slice(0, 5)) : genres,
    moods: tags(insights.moods, labels),
    characteristics: tags(insights.characteristics, labels),
    instrumentation: tags(insights.instrumentation, labels),
    decade: year >= 1000 ? Math.floor(year / 10) * 10 : null,
    credit: unknown.has(credit) || genericCredits.has(credit) || /^\[.*\]$/.test(credit) ? null : credit,
  };
}

const categories = [
  ["genres", 30, "genre"], ["moods", 25, "mood"],
  ["characteristics", 20, "musical characteristic"], ["instrumentation", 10, "instrumentation"],
] as const;

type Prepared = ReturnType<typeof prepare>;

export function compare(left: Prepared, right: Prepared) {
  let score = 0;
  const sharedTags: { category: (typeof categories)[number][2]; name: string }[] = [];
  for (const [field, weight, label] of categories) {
    const a = left[field];
    const b = right[field];
    const common = [...a].filter(tag => b.has(tag)).map(tag => left.labels.get(tag) ?? tag).sort();
    if (!common.length) continue;
    score += weight * common.length / (a.size + b.size - common.length);
    sharedTags.push({ category: label, name: common[0] });
  }
  const enoughEvidence = sharedTags.length >= 2;
  const sameDecade = left.decade !== null && left.decade === right.decade;
  const sameCredit = left.credit !== null && left.credit === right.credit;
  if (sameDecade) score += 10;
  if (sameCredit) score += 5;

  // Round away arithmetic noise at exact cutoff boundaries, without rescaling sparse inputs.
  return { score: Math.round(score * 1e6) / 1e6, enoughEvidence, sharedTags, sameCredit,
    decade: sameDecade ? left.decade : null };
}
