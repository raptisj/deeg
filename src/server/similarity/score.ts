import type { Interpretation } from "../../lib/insights";

export type Profile = {
  artist: string;
  firstReleaseDate: string | null;
  insights: Pick<Interpretation, "genres" | "subgenres" | "moods" | "characteristics" | "instrumentation">;
};

const aliases = new Map([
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

function tags(values: string[]) {
  const result = new Set<string>();
  for (const value of values) {
    const tag = normalize(value);
    if (!unknown.has(tag) && !/\p{Cc}/u.test(tag)) result.add(aliases.get(tag) ?? tag);
  }
  return result;
}

export function prepare({ artist, firstReleaseDate, insights }: Profile) {
  const credit = normalize(artist);
  const year = Number(firstReleaseDate?.slice(0, 4));
  return {
    genres: tags([...insights.genres, ...insights.subgenres]),
    moods: tags(insights.moods),
    characteristics: tags(insights.characteristics),
    instrumentation: tags(insights.instrumentation),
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
  const evidence: string[] = [];
  for (const [field, weight, label] of categories) {
    const a = left[field];
    const b = right[field];
    const common = [...a].filter((tag) => b.has(tag)).sort();
    if (!common.length) continue;
    score += weight * common.length / (a.size + b.size - common.length);
    evidence.push(label + " (“" + common[0] + "”)");
  }
  const enoughEvidence = evidence.length >= 2;
  const sameDecade = left.decade !== null && left.decade === right.decade;
  const sameCredit = left.credit !== null && left.credit === right.credit;
  if (sameDecade) score += 10;
  if (sameCredit) score += 5;

  // Round away arithmetic noise at exact cutoff boundaries, without rescaling sparse inputs.
  return { score: Math.round(score * 1e6) / 1e6, enoughEvidence, evidence, sameCredit,
    decade: sameDecade ? left.decade : null };
}

export function explain(match: ReturnType<typeof compare>) {
  const shared = new Intl.ListFormat("en").format(match.evidence);
  return "Shared AI tags include " + shared + "." +
    (match.decade ? " Both were first released in the " + match.decade + "s." : "") +
    (match.sameCredit ? " The artist credits match." : "");
}
