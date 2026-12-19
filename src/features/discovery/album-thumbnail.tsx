"use client";

import { Disc3 } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

export function AlbumThumbnail({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <Disc3 aria-hidden className="size-10 shrink-0 rounded-full bg-accent p-2" />;
  }
  return (
    <Image
      unoptimized
      src={url}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-12 shrink-0 rounded-lg object-cover"
    />
  );
}
