import Link from "next/link";
import { sourceUrl } from "@/lib/info-pages";

export const metadata = { title: "Contact & support" };

export default function Contact() {
  return (
    <>
      <h1>Contact &amp; support</h1>
      <p>I’m John Raptis, the person behind deeg. I’m based in Greece.</p>
      <h2>Got a question about a scan?</h2>
      <p>
        If deeg picked the wrong record, try the back cover or search by artist
        and title. If a scan is missing from your Library, look in History.
        Confirmed scans go there automatically. Choose Want or Have to add
        one to your Library.
      </p>
      <h2>Found a bug or a shop that’s moved?</h2>
      <p>
        For public feedback, visit <a href={sourceUrl}>deeg on GitHub</a>.
        For a bug, include your browser, what you tried and what happened.
        For a shop correction, include the branch, city and a public link
        showing the change.
      </p>
      <h2>Account, privacy or copyright concerns</h2>
      <p>
        A private contact address is coming soon. Please keep account details,
        personal photos and rights requests off GitHub. Never share your
        password or API key.
      </p>
      <p>
        The <Link href="/privacy">Privacy Policy</Link> explains what you can
        remove yourself and what happens to saved photos.
      </p>
    </>
  );
}
