import { ArrowUpRight } from "lucide-react";
import type { listeningLinks } from "@/server/metadata/links";

const platforms = {
  spotify: {
    name: "Spotify",
    logo: (
      <>
        <circle cx="12" cy="12" r="12" fill="#1ed760" />
        <g fill="none" stroke="#111" strokeLinecap="round">
          <path d="M5 8.4c4.4-1.4 10.1-1 14 1.2" strokeWidth="2.1" />
          <path d="M5.9 12c4.1-1.2 8.6-.7 12 1.3" strokeWidth="1.8" />
          <path d="M6.6 15.4c3.4-.9 7.1-.6 10 1.1" strokeWidth="1.5" />
        </g>
      </>
    ),
  },
  youtube: {
    name: "YouTube",
    logo: (
      <>
        <path
          fill="#f03"
          d="M12 3.5c2.6 0 7.3.1 9 .6a3 3 0 0 1 2.3 2.2c.9 3.6.9 7.8 0 11.4a3 3 0 0 1-2.3 2.2c-3.5.8-14.5.8-18 0a3 3 0 0 1-2.3-2.2c-.9-3.6-.9-7.8 0-11.4A3 3 0 0 1 3 4.1c1.7-.5 6.4-.6 9-.6Z"
        />
        <path fill="white" d="M9.6 8.4v7.2L16 12Z" />
      </>
    ),
  },
  bandcamp: {
    name: "Bandcamp",
    logo: <path fill="#1da0c3" d="M0 19 7.5 5H24l-7.5 14Z" />,
  },
};

export function StreamLinks({ links }: { links: ReturnType<typeof listeningLinks> }) {
  return (
    <section
      aria-labelledby="stream-heading"
      className="border-t pt-6 md:border-0 md:pt-0"
    >
      <h2 id="stream-heading" className="text-xl font-bold">
        Find a stream
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">
        Search by artist and title.
      </p>
      {links.map(({ platform, url }) => (
        <a
          key={platform}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 border-b py-3 font-semibold hover:underline"
        >
          <svg aria-hidden className="size-6 shrink-0" viewBox="0 0 24 24">
            {platforms[platform].logo}
          </svg>
          Search {platforms[platform].name}
          <ArrowUpRight aria-hidden className="ml-auto" size={18} />
        </a>
      ))}
    </section>
  );
}
