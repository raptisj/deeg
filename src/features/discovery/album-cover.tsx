"use client";

import { Info } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

export function AlbumCover({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="aspect-square overflow-hidden rounded-xl md:rounded-2xl md:bg-accent/25 md:p-4">
      {url && !failed ? (
        <a href="https://coverartarchive.org/" target="_blank" rel="noopener noreferrer"
          className="relative block rounded-lg focus-visible:outline-offset-[-4px]" title="Cover Art Archive">
          <Image unoptimized loading="eager" src={url} alt={title + " album cover"} width={500} height={500}
            referrerPolicy="no-referrer" onError={() => setFailed(true)}
            className="aspect-square w-full rounded-lg object-contain" />
          <span className="absolute right-2 bottom-2 rounded-full bg-black/65 p-1.5 text-white">
            <Info aria-hidden size={16} /><span className="sr-only">Cover Art Archive</span>
          </span>
        </a>
      ) : (
        <div aria-hidden className="grid size-full place-items-center bg-accent/10 md:bg-transparent">
          <div className="vinyl size-[86%] rounded-full shadow-lg" />
        </div>
      )}
    </div>
  );
}
