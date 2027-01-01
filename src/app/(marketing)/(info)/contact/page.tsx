import Link from "next/link";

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
      <h2>Contacting me</h2>
      <p>
        I’ll post a private contact address here for bug reports, shop
        corrections and questions about your account, privacy or copyright.
        Never share your password or API key.
      </p>
      <p>
        The <Link href="/privacy">Privacy Policy</Link> explains what you can
        remove yourself and what happens to saved photos.
      </p>
    </>
  );
}
