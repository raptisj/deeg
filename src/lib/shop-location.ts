export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function countryKey(value: string) {
  const key = normalize(value);
  return ["greece", "gr", "ελλαδα", "hellas"].includes(key) ? "gr" : key;
}

export function greekCity({ city, country }: { city: string; country: string }) {
  const key = normalize(city);
  if (countryKey(country) === "gr") {
    if (["thessaloniki", "θεσσαλονικη", "skg"].includes(key)) return "skg";
    if (["athens", "αθηνα", "athina", "ath"].includes(key)) return "ath";
  }
}
