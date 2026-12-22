import Link from "next/link";

export const metadata = { title: "Terms of Use" };

export default function Terms() {
  return (
    <>
      <h1>Terms of Use</h1>
      <p><time dateTime="2026-12-22">Draft · 22 December 2026</time></p>
      <p>
        If you love discovering music, you’re welcome here. I’m John Raptis,
        based in Greece. These terms cover your personal use of the deeg
        service I run.
      </p>
      <h2>Your account</h2>
      <p>
        Use an email address you control. Keep your sign-in details and any
        personal API keys private. Sign out on shared devices. The{" "}
        <Link href="/privacy">Privacy Policy</Link> explains what deeg saves
        and how your information is used.
      </p>
      <h2>What it costs</h2>
      <p>
        deeg is free to use. Check Settings for your daily scan allowance.
        I may offer paid features or plans later. You’ll see the price and
        terms before you choose to pay. Having an account won’t sign you up
        for a paid plan.
      </p>
      <p>
        If you use your own API key, your provider may charge you directly.
        Scanning a cover and opening a scanned album that needs a new sound
        description can both trigger a request. If your key fails, deeg
        stops and won’t switch to hosted billing.
      </p>
      <h2>Dig fairly</h2>
      <p>
        Use the scanner for album covers you have permission to photograph
        and submit. Respect shop rules and keep other people out of the
        frame. You keep any rights you have in your photos and edits. You
        allow deeg to process them to provide the features you use.
      </p>
      <p>
        Don’t bypass usage limits, overload the service or try to access
        anyone else’s account. I may restrict or suspend access to stop
        abuse or protect other listeners.
      </p>
      <h2>Before you buy a record</h2>
      <p>
        Matches can be wrong, credits can differ between editions and AI
        descriptions can miss the mark. Check the sleeve for the exact
        release. A shop in your history records where you found an album.
        It doesn’t tell you what’s in stock today.
      </p>
      <p>
        Music, artwork and third-party data belong to their respective
        rights holders. External sites and AI services you use directly
        have their own terms.
      </p>
      <h2>Changes and your rights</h2>
      <p>
        Features and limits may change, and the service can be unavailable.
        Keep a separate copy of anything you can’t afford to lose. I’ll
        publish revisions here with a new date. Nothing in these terms
        limits liability or consumer rights that the law protects.
      </p>
      <p><Link href="/contact">Contact &amp; support</Link></p>
    </>
  );
}
