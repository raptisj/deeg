import Link from "next/link";

export const metadata = { title: "Privacy Policy" };

export default function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p><time dateTime="2026-12-22">Draft · 22 December 2026</time></p>
      <p>
        I’m John Raptis, based in Greece. I run deeg and act as the data
        controller for the service. Your scans, shop visits, library and
        edits are private to your account. Other listeners and record shops
        can’t browse them.
      </p>
      <h2>What happens to a photo?</h2>
      <p>
        Choosing a cover lets you preview it on your device. When you start
        a scan, deeg strips image metadata and sends the picture to your
        selected AI provider, OpenAI or Google Gemini. Anything visible
        in the picture goes with it.
      </p>
      <p>
        The deeg server doesn’t keep the photo. The AI provider’s handling
        and retention of the image depend on the service and account used.
        MusicBrainz receives search text and release identifiers. Your
        photos and shop selections stay out of those lookups.
      </p>
      <h2>Cookies and storage on your device</h2>
      <p>
        Cookies keep you signed in. Your browser remembers your place in
        lists and keeps your selected shop for up to two hours after you
        choose a shop or start a cover. You can clear the shop at any time.
      </p>
      <p>
        Your browser can hold one unfinished scan and up to 20 covers saved
        for later. They expire 24 hours after selection. If Home is closed,
        expired copies are cleared the next time it checks them. Signing
        out clears local covers. Reconnecting never starts an upload.
      </p>
      <h2>Your account and discoveries</h2>
      <p>
        To provide your account and sync your discoveries, deeg stores your
        name, email, verification status and sign-in records. These can
        include a password hash or, for Google sign-in, a profile image,
        account identifier and tokens. Where email delivery is enabled,
        Resend processes your email address to deliver account messages.
      </p>
      <p>
        deeg saves scan results and times, optional shop associations,
        library choices, AI preferences, sound descriptions and your edits.
        It uses these to group visits and show connections between albums.
        Opening an album in History or Library can automatically send album details to
        your AI provider for a missing description. Your shop choices and
        personal edits stay out of those requests.
      </p>
      <p>
        If you add a personal API key, deeg stores it encrypted and uses
        it to make requests to that provider. You can remove it in Settings.
      </p>
      <h2>Why these records are kept</h2>
      <p>
        Providing the service you request is the contractual basis for
        processing account and discovery data. For my legitimate interests
        in keeping accounts safe, preventing abuse and controlling costs,
        deeg also records session details such as IP address and browser,
        request outcomes and AI usage.
      </p>
      <p>
        Your history and library stay available across visits until you
        remove entries. Deleting a scan leaves your library intact, and
        removing an album from your library leaves its scans intact. Usage
        records remain after a scan is deleted. They currently prevent
        full account deletion.
      </p>
      <h2>Optional product analytics</h2>
      <p>
        If enabled, deeg sends LogSnag a pseudonymous account ID and events
        about registration, AI settings, scans, library changes and clicks on
        related albums. These can include the provider, billing mode, error
        category, Want or Have status and whether a shop was selected. They
        exclude email addresses, photos, API keys, searches, album details,
        personal edits and shop names or identifiers.
      </p>
      <h2>Other services and international transfers</h2>
      <p>
        When artwork is enabled, your browser requests covers directly
        from external hosts. They can see your IP address and which cover
        you requested. Following links to maps, shops or listening services
        also takes you to sites with their own privacy policies.
      </p>
      <p>
        Some providers may process data outside the European Economic Area.
        The final hosting setup, provider list, transfer safeguards,
        analytics choices and retention periods for account records, usage,
        logs and backups are still under review.
      </p>
      <h2>Your rights</h2>
      <p>
        You can request access, a copy, correction or erasure of your data.
        Where applicable, you can also request portability, restrict
        processing, object to processing based on legitimate interests or
        withdraw consent. You can lodge a complaint with your local data
        protection authority or the{" "}
        <a href="https://www.dpa.gr/en">Hellenic Data Protection Authority</a>.
      </p>
      <p>
        See <Link href="/contact">Contact &amp; support</Link> for the status
        of private requests. Please don’t post personal details publicly.
      </p>
    </>
  );
}
