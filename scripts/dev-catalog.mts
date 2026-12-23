// Public MusicBrainz release groups, in visit order. Keep the seed offline.
// The optional listening notes are original examples, not provider responses.
import { candidate } from "../src/lib/metadata.ts";
import { generatedInsights } from "../src/lib/insights.ts";

function record(id: string, artist: string, title: string, year: string,
  sound?: [genre: string, mood: string, instrument: string, feature: string, summary: string]) {
  const album = candidate.parse({ musicbrainzId: id, artist, title, firstReleaseDate: year });
  if (!sound) return { album, note: null };
  const [genre, mood, instrument, feature, summary] = sound;
  return { album, note: generatedInsights.parse({
    summary, context: "Sample interpretation for development.", genres: [genre],
    subgenres: [], moods: [mood], instrumentation: [instrument], characteristics: [feature],
  }) };
}

export const records = [
  record("6f9f6899-c0d3-311d-ae87-a10ae6bc53a9", "Massive Attack", "Mezzanine", "1998",
    ["trip hop", "Ominous", "Bass guitar", "Breakbeats", "The bass hangs in the room long after the drums cut out. A guitar gradually takes over the space left by the voice."]),
  record("48140466-cff6-3222-bd55-63c27e43190d", "Portishead", "Dummy", "1994",
    ["trip hop", "Melancholic", "Turntables", "Breakbeats", "Dusty drum loops and scratched strings circle a voice that sounds inches from the microphone."]),
  record("9fd2415f-182f-39c1-aa02-5acb36f99bef", "Tricky", "Maxinquaye", "1995",
    ["trip hop", "Ominous", "Sampler", "Breakbeats", "Whispered lines overlap a clear high vocal. The beat keeps slipping behind the bass."]),
  record("4b2186f5-ff00-3227-ae11-783ba93e1089", "DJ Shadow", "Endtroducing.....", "1996",
    ["instrumental hip hop", "Reflective", "Sampler", "Breakbeats", "A tiny piano phrase becomes the spine of a much larger collage as the drums gather force."]),
  record("17d74d52-c92b-3b8d-9f87-218ab2d1c4a0", "Boards of Canada", "Music Has the Right to Children", "1998",
    ["idm", "Nostalgic", "Synthesizer", "Breakbeats", "Softly detuned chords and fragments of speech drift above crisp, unhurried drums."]),
  record("e75c0549-ad55-39e3-8025-c72c5d4a3c5d", "Radiohead", "Kid A", "2000",
    ["art rock", "Unsettling", "Synthesizer", "Repetitive motifs", "A repeating keyboard figure anchors the opening before the voice starts to splinter into the arrangement."]),
  record("6842c81d-ea77-3dfd-abf7-4323add3f4d4", "Aphex Twin", "Selected Ambient Works 85–92", "1992",
    ["ambient techno", "Reflective", "Synthesizer", "Steady pulse", "A soft haze follows each synth note while the kick traces a remarkably clear path underneath."]),
  record("fddedc4f-7a2e-3d7d-9ec5-1705c416f3f4", "Burial", "Untrue", "2007",
    ["dubstep", "Lonely", "Sampler", "Syncopated", "Clipped voices flicker between uneven drum hits and a constant wash of surface noise."]),
  record("8b6f133a-2fdf-3cc2-b84d-1c889adc0939", "Massive Attack", "Blue Lines", "1991",
    ["trip hop", "Mellow", "Bass guitar", "Groovy", "A rolling bass line leaves just enough room for each new voice to shift the rhythm."]),
  record("163339ab-813b-3d29-bba8-e1d5acf63cab", "Portishead", "Third", "2008",
    ["experimental rock", "Unsettling", "Synthesizer", "Mechanical rhythm", "The percussion rattles like a loose motor, throwing the long vocal phrases into sharp relief."]),
  record("033ad45d-fdf5-3a94-ba34-d50e3716cf95", "Morcheeba", "Big Calm", "1998",
    ["trip hop", "Mellow", "Guitar", "Groovy", "Light guitar fills answer the vocal over a lazy, elastic beat."]),
  record("810272e0-aef1-3d85-b2d3-e512e87fc38c", "Björk", "Homogenic", "1997",
    ["art pop", "Intense", "Violin", "Syncopated", "Sweeping strings stretch across fractured electronic drums as the vocal climbs."]),
  record("6e335887-60ba-38f0-95af-fae7774336bf", "Radiohead", "In Rainbows", "2007",
    ["art rock", "Intimate", "Electric guitar", "Syncopated", "The guitars pick out interlocking patterns, then pull back to leave a single exposed melody."]),
  record("b0bf2b77-b8cf-32f6-8893-9741d757b400", "Air", "Moon Safari", "1998",
    ["downtempo", "Warm", "Synthesizer", "Groovy", "Round bass tones and bright little keyboard flourishes give the slow grooves a gentle lift."]),
  record("7cda193a-7284-309a-bc05-df04de833030", "Zero 7", "Simple Things", "2001",
    ["downtempo", "Warm", "Electric piano", "Slow tempo", "Quiet electric piano chords hang behind the singers, with little bursts of percussion at the edges."]),
  record("f382cd44-9195-46ce-9362-dadbe16cefe9", "Bonobo", "Black Sands", "2010",
    ["downtempo", "Reflective", "Sampler", "Syncopated", "Plucked strings and small shuffling accents gradually build into a full, swaying rhythm."]),
  record("cf688036-4ffa-36f5-ab81-9c7efecf63cd", "Four Tet", "Rounds", "2003",
    ["folktronica", "Playful", "Sampler", "Repetitive motifs", "Tiny loops of acoustic sound click together like a rhythm section, then scatter again."]),
  record("8183834a-6c8a-39ef-a7bc-a82f79b929e9", "Boards of Canada", "Geogaddi", "2002",
    ["idm", "Unsettling", "Synthesizer", "Repetitive motifs", "A familiar tune wavers out of pitch as layers of backwards sound creep into the spaces between beats."]),
  record("48117b90-a16e-34ca-a514-19c702df1158", "Daft Punk", "Discovery", "2001",
    ["french house", "Euphoric", "Sampler", "Four-on-the-floor", "Filtered samples open up into bright choruses, carried by a relentless kick drum."]),
  record("8a2bb862-5164-32d5-9b37-f9371f5a3056", "Kraftwerk", "Computerwelt", "1981",
    ["synth-pop", "Playful", "Synthesizer", "Mechanical rhythm", "Short electronic phrases trade places with clipped vocals in a precisely spaced pattern."]),
  record("23355caf-a543-4b5f-80fe-449101868fc1", "The xx", "xx", "2009"),
  record("e2c51226-996b-4f7c-9bdf-d52d63c46a26", "James Blake", "James Blake", "2011"),
  record("8e8a594f-2175-38c7-a871-abb68ec363e7", "Miles Davis", "Kind of Blue", "1959"),
];

export const branches = [
  { slug: "demo-side-b", name: "Side B (demo)", neighbourhood: "Exarchia", address: "12 Demo Lane" },
  { slug: "demo-needle", name: "Needle & Thread (demo)", neighbourhood: "Koukaki", address: "4 Demo Square" },
  { slug: "demo-hertz", name: "33 Hertz (demo)", neighbourhood: "Psyrri", address: "27 Demo Street" },
  { slug: "demo-orbit", name: "Small Orbit (demo)", neighbourhood: "Pangrati", address: "8 Demo Arcade" },
];

// Oldest first. Indices refer to the catalog above. Include a repeat within a visit.
export const visits = [
  { shop: 0, picks: [0, 1, 2, 3, 4, 5, 6, 7] },
  { shop: 1, picks: [8, 9, 10, 11, 12, 13, 14, 15] },
  { shop: 2, picks: [16, 17, 18, 19, 20, 21, 22, 6] },
  { shop: null, picks: [3, 10, 21, 5, 22, 11, 15, 16] },
  { shop: 3, picks: [2, 13, 14, 4, 17, 8, 7, 18] },
  { shop: 0, picks: [5, 0, 20, 9, 12, 1, 2, 0] },
];
