"use client";

import Image from "next/image";
import { useState } from "react";

export function AlbumCover({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="mx-auto mb-5 w-full max-w-64 md:absolute md:top-1/2 md:right-10 md:mb-0 md:w-52 md:-translate-y-1/2">
      {url && !failed ? (
        <a href="https://coverartarchive.org/" target="_blank" rel="noopener noreferrer"
          className="block text-center text-xs underline">
          <Image unoptimized src={url} alt={title + " album cover"} width={500} height={500}
            referrerPolicy="no-referrer" onError={() => setFailed(true)}
            className="mb-2 aspect-square w-full rounded-lg object-contain shadow-lg" />
          Cover Art Archive
        </a>
      ) : (
        <div aria-hidden className="vinyl aspect-square rounded-full shadow-lg" />
      )}
    </div>
  );
}
