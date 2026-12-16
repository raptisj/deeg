"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ArrowLeft, AudioLines, Bookmark } from "lucide-react";
import styles from "./preview.module.css";

const albums = [
  {
    title: "Saxophone Colossus",
    artist: "Sonny Rollins",
    year: 1957,
    // https://sonnyrollins.com/saxophone-colossus/
    cover: "https://images.squarespace-cdn.com/content/v1/606771b0c6d21121de64f008/1618012511167-3F917UMS3VKQQADQEYQD/saxophone_colossus.jpg",
    sound: "A big tenor sax tone, quick drum breaks and a playful calypso swing.",
    tags: ["Hard bop", "Playful"],
  },
  {
    title: "Music Has the Right to Children",
    artist: "Boards of Canada",
    year: 1998,
    // https://boardsofcanada.bandcamp.com/album/music-has-the-right-to-children
    cover: "https://f4.bcbits.com/img/a3351001335_10.jpg",
    sound: "Hazy synths and fragments of voices drift over off-kilter beats.",
    tags: ["Electronic", "Nostalgic"],
  },
  {
    title: "Goldberg Variations",
    artist: "Glenn Gould",
    year: 1956,
    // https://glenngould.com/music/bach-goldberg-variations-bwv-988-1955-mono-recording/
    cover: "https://glenngould.com/wp-content/uploads/2018/06/270955481-768x768.jpg",
    sound: "Crisp, nimble piano brings out the interweaving melodies in Bach’s variations.",
    tags: ["Baroque", "Piano"],
  },
];

export function AlbumPreview() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setIndex(current => (current + 1) % albums.length), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const current = albums[index];
  return (
    <section aria-label="Featured albums">
      <div role="img" aria-label={`Example album discovery for ${current.title} by ${current.artist}, ${current.year}. ${current.sound}`}
        className={styles.preview}>
        <div className={styles.record} />
        <div className="isolate">
          {albums.map(({ title, artist, year, cover, sound, tags }, i) => {
            const image = (
              <Image src={cover} alt="" width={768} height={768} referrerPolicy="no-referrer"
                unoptimized loading="eager" className="aspect-square w-full object-cover" />
            );
            return (
              <div key={title} className={styles.slide} aria-hidden={i !== index}>
                <div className={styles.sleeve}>{image}</div>
                <div className={styles.phone}>
                  <div className="flex items-center justify-between font-semibold">
                    <ArrowLeft size="1.4em" />Discover<Bookmark size="1.4em" />
                  </div>
                  {image}
                  <p className="text-[1.65em] leading-none font-bold tracking-tighter">{title}</p>
                  <p className="text-[1.1em] text-muted-foreground">{artist} · {year}</p>
                  <div className="mt-[1em] border-t pt-[1em]">
                    <p className="flex items-center gap-[.4em] text-[1.15em] font-bold">
                      <AudioLines className="text-accent" size="1.3em" />About the sound
                    </p>
                    <p className="mt-[.5em] leading-snug">{sound}</p>
                    <div className="mt-[.9em] flex gap-[.5em]">
                      {tags.map(tag => (
                        <span key={tag} className="rounded-full bg-black/6 px-[.8em] py-[.35em] text-[.85em] font-medium">{tag}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
