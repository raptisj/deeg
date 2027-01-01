import Link from "next/link";

export const metadata = { title: "About deeg" };

export default function About() {
  return (
    <>
      <h1>About deeg</h1>
      <p className="text-xl leading-8">
        I’m John Raptis. I built deeg to make digging through records a little
        more enjoyable.
      </p>
      <p>
        You’re halfway through a crate when a sleeve catches your eye. You’ve
        never heard of the artist. Do you take a chance on it? Put it back?
        Try to remember the name on the way home?
      </p>
      <p>
        I want you to be the one deciding what deserves a listen. An algorithm
        can’t tell you why you stopped at that particular cover.
      </p>
      <h2>Start with the sleeve</h2>
      <p>
        Take a photo of a record or CD. Your chosen AI provider suggests an
        artist and title, and deeg checks them against MusicBrainz. The sound
        description is an educated guess based on album information. You can
        change it when you’ve heard the record yourself.
      </p>
      <p>
        Save the album for later or keep flipping. If you forget the name,
        you can look back through that day’s scans. Related discoveries come
        from your own history and library, and you can see what connects them.
      </p>
      <h2>Credits</h2>
      <p>
        Thanks to the people who contribute to{" "}
        <a href="https://musicbrainz.org/">MusicBrainz</a> for album details,
        genres and credits, and to the{" "}
        <a href="https://coverartarchive.org/">Cover Art Archive</a> for
        artwork where enabled. OpenAI and Google Gemini provide the AI options.
      </p>
      <p>Metadata and artwork have their own rights and licences.</p>
      <p><Link href="/contact">Get help with a scan</Link></p>
    </>
  );
}
