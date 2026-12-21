export const normalize = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

// Only accept aliases explicitly present in the snapshot. Separator comparisons
// classify known aliases, never synthesize new matches from private text.
export function approved(a: { kind: string; alias: string }, name: string) {
  if (a.kind === "curated") return true;
  if (a.kind === "inline") return a.alias !== "sarcastic";
  if (a.kind !== "name") return false;
  return a.alias.replace(/[ -]/g, "") === name.replace(/[ -]/g, "")
    || (name === "r&b" && ["rnb", "rhythm and blues", "rhythm & blues", "r'n'b"].includes(a.alias))
    || (name === "drum and bass" && ["dnb", "d&b", "drum & bass"].includes(a.alias));
}

type Entry = { key: string; kind: "exact" | "alias" | "ambiguous" };
export function resolver(data: {
  tags: { category: string; key: string; name: string; active: boolean }[];
  aliases: { category: string; key: string; alias: string; kind: string; active: boolean }[];
}) {
  const index = new Map<string, Entry>();
  const targets = new Map<string, string>();
  function add(name: string, entry: Entry) {
    const existing = index.get(name);
    if (existing && existing.key !== entry.key) index.set(name, { key: "", kind: "ambiguous" });
    else if (!existing) index.set(name, entry);
  }
  for (const t of data.tags) if (t.active) {
    targets.set(t.category + ":" + t.key, t.name);
    for (const term of [t.name, t.key]) add(t.category + ":" + term, { key: t.key, kind: "exact" });
  }
  for (const a of data.aliases) {
    const name = targets.get(a.category + ":" + a.key);
    if (name && a.active) add(a.category + ":" + a.alias, {
      key: a.key, kind: approved(a, name) ? "alias" : "ambiguous",
    });
  }
  return (field: string, term: string) =>
    index.get((field === "subgenres" ? "genres" : field) + ":" + normalize(term));
}
