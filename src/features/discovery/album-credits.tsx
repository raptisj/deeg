"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { creditView, type CreditView, type Projection } from "@/lib/credits";
import { jsonBody, request } from "@/lib/api";

function describe(credits: Projection["credits"]) {
  return [...new Set(credits.map(c => c.name + " · " + (c.instrument ?? c.role)))].join(", ");
}

export function AlbumCredits({ albumId, initial }: { albumId: string; initial: CreditView }) {
  const started = useRef(false);
  const client = useQueryClient();
  const { mutate, data, isError } = useMutation({
    mutationFn: () => request("/api/albums/" + albumId + "/credits", creditView,
      { method: "POST", ...jsonBody({}) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["related"] }),
  });
  useEffect(() => {
    if (!initial.refresh) return;
    function load() {
      if (started.current || document.visibilityState !== "visible") return;
      started.current = true;
      mutate();
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, [initial.refresh, mutate]);

  const { details, stale } = data ?? initial;
  if (!details) return null;
  return (
    <section className="mt-8 border-t pt-5 wrap-anywhere" aria-labelledby="credits-heading">
      <h2 className="text-xl font-bold" id="credits-heading">Album credits</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        <a className="underline" href={"https://musicbrainz.org/release/" + details.releaseId}
          target="_blank" rel="noopener noreferrer">
          MusicBrainz reference release · {details.date}
        </a>
        {" "}· Credits may vary by edition.
        {(stale || isError) && " Showing previously saved credits."}
      </p>
      {details.credits.length > 0 && <p className="mt-3">{describe(details.credits)}</p>}
      <details className="mt-3">
        <summary className="cursor-pointer font-semibold">Tracklist and credits ({details.tracks.length})</summary>
        <ol className="mt-2 divide-y">
          {details.tracks.map(t => (
            <li className="py-2" key={t.disc + "-" + t.position}>
              <span className="font-medium">{t.disc}.{t.position} · {t.title}</span>
              {t.credits.length > 0 && <p className="text-sm">{describe(t.credits)}</p>}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
