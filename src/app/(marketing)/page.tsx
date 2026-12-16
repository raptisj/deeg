import { ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, Bookmark, Disc3, ScanLine } from "lucide-react";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import styles from "./preview.module.css";

export const metadata = {
  title: "See a record. Know its sound.",
  description: "Snap a photo of a vinyl or CD cover. Identify the album, discover what it sounds like and save it for later.",
};

const steps = [
  { icon: ScanLine, title: "Scan", text: "Photograph a vinyl or CD cover." },
  { icon: AudioLines, title: "Discover", text: "Explore the genre and mood." },
  { icon: Bookmark, title: "Save", text: "Bookmark albums for later." },
];

function AlbumPreview() {
  const cover = <Image src="/sun-drift.webp" alt="" width={900} height={900} unoptimized loading="eager" />;
  return (
    <div role="img" aria-label="Example album discovery for Sun Drift by Koa West, with a description of its sound"
      className={styles.preview}>
      <div className={styles.record} />
      <div className={styles.sleeve}>{cover}</div>
      <div className={styles.phone}>
        <div className="flex items-center justify-between font-semibold">
          <ArrowLeft size="1.4em" />Discover<Bookmark size="1.4em" />
        </div>
        {cover}
        <p className="text-[2em] leading-tight font-bold tracking-tighter">Sun Drift</p>
        <p className="text-[1.1em] text-muted-foreground">Koa West · 1976</p>
        <div className="mt-[1em] border-t pt-[1em]">
          <p className="flex items-center gap-[.4em] text-[1.15em] font-bold">
            <AudioLines className="text-accent" size="1.3em" />About the sound
          </p>
          <p className="mt-[.5em] leading-snug">Warm electric piano and mellow horns drift over a laid-back funk groove.</p>
          <div className="mt-[.9em] flex gap-[.5em]">
            {["Jazz fusion", "Mellow"].map(tag => (
              <span key={tag} className="rounded-full bg-black/6 px-[.8em] py-[.35em] text-[.85em] font-medium">{tag}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function Home() {
  const signedIn = !!(await getAppSession(await headers()));
  const destination = signedIn ? "/discover" : "/sign-in";

  return (
    <div className="mx-auto max-w-[1280px] px-[6%] xl:px-16">
      <header className="flex items-center justify-between py-5 md:py-8">
        <div className="flex items-center gap-2 text-3xl font-black tracking-tighter">
          <Disc3 aria-hidden className="size-8 fill-accent" />deeg
        </div>
        <Link href={destination} className="rounded-full border border-black/25 px-6 py-2.5 text-sm font-semibold hover:bg-black/5">
          {signedIn ? "Discover" : "Sign in"}
        </Link>
      </header>
      <main>
        <section className="grid items-center gap-9 pt-7 pb-12 text-center md:grid-cols-[53fr_47fr] md:gap-0 md:pt-8 md:pb-20 md:text-left">
          <div>
            <h1 className="text-[min(11.4vw,4.6rem)] leading-[1.03] font-bold tracking-[-.04em] md:text-[min(6.15vw,5.15rem)]">
              See a record.<br />Know its sound<span className="text-accent">.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-[35ch] text-[1.05rem] leading-relaxed text-balance text-neutral-600 md:mx-0 md:mt-7 lg:text-xl">
              Snap a photo of a vinyl or CD cover. Discover what it sounds like and save it for later.
            </p>
            <Link href={destination} className="group mt-7 inline-flex items-center gap-5 rounded-full bg-accent px-7 py-4 text-lg font-bold hover:bg-[#ff805e] md:mt-9">
              {signedIn ? "Open deeg" : "Try deeg"}
              <ArrowRight aria-hidden size={22}
                className="transition-transform duration-250 ease-out group-hover:translate-x-1.5 group-focus-visible:translate-x-1.5 motion-reduce:duration-150 motion-reduce:group-hover:translate-x-1 motion-reduce:group-focus-visible:translate-x-1" />
            </Link>
          </div>
          <AlbumPreview />
        </section>
        <ol aria-label="How it works" className="grid gap-7 border-y py-9 md:grid-cols-3 md:py-11">
          {steps.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-4">
              <Icon aria-hidden className="mt-1 size-7 shrink-0" strokeWidth={1.7} />
              <div>
                <h2 className="text-xl font-bold tracking-tight">{title}</h2>
                <p className="mt-1 text-[.95rem] text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </main>
      <footer className="flex items-center justify-between py-7 text-sm text-muted-foreground">
        <span className="text-xl font-black tracking-tighter">deeg</span>
        <a className="flex items-center gap-1 py-3 hover:underline" href="https://github.com/raptisj/deeg">
          GitHub <ArrowUpRight aria-hidden size={16} />
        </a>
      </footer>
    </div>
  );
}
