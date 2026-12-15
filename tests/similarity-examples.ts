import type { Profile } from "../src/server/similarity/score";

// Synthetic pairs, labeled by intended musical overlap. Empty fields represent missing evidence.
// Order: genre, mood, musical characteristic, instrument, year, artist credit.
function profile(genre = "", mood = "", sound = "", instrument = "", year = "", artist = ""): Profile {
  const split = (field: string) => field ? field.split("|") : [];
  return { artist, firstReleaseDate: year || null, insights: {
    genres: split(genre), subgenres: [], moods: split(mood),
    characteristics: split(sound), instrumentation: split(instrument),
  } };
}

type Example = [description: string, related: boolean, left: Profile, right: Profile];

export const calibration: Example[] = [
  ["same style and feel", true, profile("soul", "warm"), profile("soul", "warm")],
  ["identical electronic texture and mood", true, profile("", "dreamy", "layered"), profile("", "dreamy", "layered")],
  ["specific style and instrument", true, profile("bluegrass", "", "", "banjo"), profile("bluegrass", "", "", "banjo")],
  ["shared atmosphere and arrangement", true, profile("ambient|drone", "still", "sustained"), profile("ambient|electronic", "still", "sustained")],
  ["matching groove despite genre variation", true, profile("disco|funk", "joyful", "syncopated"), profile("funk", "energetic", "syncopated")],
  ["style and period with partial mood overlap", true, profile("jazz|bebop", "restless", "", "", "1951"), profile("bebop", "restless|bright", "", "", "1958")],
  ["matching rhythm and percussion from one decade", true, profile("", "", "polyrhythmic", "congas", "1970"), profile("", "", "polyrhythmic", "congas", "1979")],
  ["same synth style with spelling variants", true, profile("synth pop", "", "", "synth"), profile("synth-pop", "", "", "synthesizer")],
  ["one broad style alone", false, profile("rock"), profile("rock")],
  ["one style and metadata only", false, profile("pop", "", "", "", "1980", "A"), profile("pop", "", "", "", "1981", "A")],
  ["different styles with generic production and instrument", false, profile("pop", "bright", "layered", "guitar"), profile("metal", "angry", "layered", "guitar")],
  ["shared instrument and loose mood overlap", false, profile("folk", "calm|warm", "", "piano"), profile("jazz", "calm|sad", "", "piano")],
  ["incidental broad style, mood and instrument", false, profile("rock|punk", "raw|fast", "", "bass"), profile("rock|blues", "raw|slow", "", "bass")],
  ["period with weak tag overlap", false, profile("electronic|dub", "dark|slow", "", "", "2000"), profile("electronic|techno", "dark|driving", "", "", "2003")],
  ["no metadata or tags", false, profile(), profile()],
  ["same credit without musical overlap", false, profile("folk", "", "", "", "1989", "B"), profile("techno", "", "", "", "1988", "B")],
];

export const validation: Example[] = [
  ["rhythm and blues spelling variants", true, profile("R&B", "tender"), profile("rhythm and blues", "tender")],
  ["sparse instrumental match plus credit", true, profile("", "", "fingerpicked", "lute", "", "C"), profile("", "", "fingerpicked", "lute", "", "C")],
  ["different years, shared sound", true, profile("dub", "", "echo", "", "1975"), profile("dub", "", "echo", "", "2010")],
  ["mood alone", false, profile("gospel", "uplifting"), profile("house", "uplifting")],
  ["instrument and year alone", false, profile("", "", "", "bass", "1971"), profile("", "", "", "bass", "1972")],
  ["general tags incidental to distinct styles", false, profile("house|dance", "bright|upbeat"), profile("salsa|dance", "upbeat|warm")],
];
