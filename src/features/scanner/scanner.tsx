"use client";

import Link from "next/link";
import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { choices, problem, scanView, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { compress } from "./compress";

const primary = "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50";
type Props = { limits: { edge: number; bytes: number } | null };
type Photo = { blob: Blob; key: string };

export function Scanner({ limits }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const photo = useRef<Photo | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [scan, setScan] = useState<ScanView | null>(null);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState<{ query: string; results: Candidate[] } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function discard() {
      controller.current?.abort();
      photo.current = null;
    }
    function onReturn(event: PageTransitionEvent) {
      if (event.persisted) {
        setReady(false);
        setProgress("");
        setScan(null);
        setManual(null);
        setNotice("");
      }
    }
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("pagehide", discard);
    return () => {
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("pagehide", discard);
      discard();
    };
  }, []);

  function reset() {
    controller.current?.abort();
    photo.current = null;
    setReady(false);
    setScan(null);
    setManual(null);
    setNotice("");
    setProgress("");
  }

  async function run(label: string, operation: (signal: AbortSignal) => Promise<void>) {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setProgress(label);
    setNotice("");
    try {
      await operation(active.signal);
    } catch {
      if (!active.signal.aborted) setNotice("Connection interrupted. Check your connection and try again.");
    } finally {
      if (!active.signal.aborted) setProgress("");
    }
  }

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !limits) return;
    reset();
    await run("Preparing cover…", async (signal) => {
      try {
        const blob = await compress(file, limits.edge, limits.bytes);
        if (signal.aborted) return;
        photo.current = { blob, key: crypto.randomUUID() };
        setReady(true);
      } catch {
        if (!signal.aborted) setNotice("Couldn’t prepare this image. Try a smaller JPEG, PNG or WebP.");
      }
    });
  }

  async function submit(action: "scan" | "confirm" | "retry" | "check", selected?: Candidate) {
    await run(action === "confirm" ? "Verifying with MusicBrainz…" : "Checking cover…", async (signal) => {
      const headers = new Headers();
      let body: BodyInit | undefined;
      if (action === "confirm") {
        headers.set("Content-Type", "application/json");
        body = JSON.stringify({ musicbrainzId: selected?.musicbrainzId, query: manual?.query });
      }
      if (action === "scan" || (action === "retry" && scan?.retry === "image")) {
        if (!photo.current) return setNotice("Select the cover again.");
        headers.set("Idempotency-Key", photo.current.key);
        body = new FormData();
        body.append("image", photo.current.blob, "cover.jpg");
      }
      if (action === "retry" && scan) headers.set("Idempotency-Key", scan.revision);
      const path = action === "scan" ? "" : "/" + scan?.id + (action === "check" ? "" : "/" + action);
      const response = await fetch("/api/scans" + path, {
        method: action === "check" ? "GET" : "POST", headers, body, signal,
      });
      const json = await response.json();
      if (signal.aborted) return;
      const result = scanView.safeParse(json).data;
      if (!result) return setNotice(problem.safeParse(json?.error).data?.message ?? "Couldn’t process this scan.");
      setScan(result);
      if (result.status === "completed") window.dispatchEvent(new Event("scan-saved"));
      setManual(null);
      if (result.verified || result.status === "needs_confirmation" || result.retry === "metadata") {
        photo.current = null;
        setReady(false);
      }
    });
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q")).trim();
    if (!query) return;
    await run("Searching MusicBrainz…", async (signal) => {
      const response = await fetch("/api/albums/search?" + new URLSearchParams({ q: query }), { signal });
      const json = await response.json();
      if (signal.aborted) return;
      const results = choices.safeParse(json).data;
      if (!results) return setNotice(problem.safeParse(json?.error).data?.message ?? "Search failed.");
      setManual({ query, results: results.candidates });
    });
  }

  const busy = !!progress;
  const waiting = scan?.status === "identifying" || scan?.status === "verifying";
  const results = manual?.results ?? scan?.candidates ?? [];
  const needsSettings = ["AI_KEY_REQUIRED", "AI_NOT_CONFIGURED", "AI_INVALID_KEY"].includes(scan?.error?.code ?? "");
  return (
    <div className="mt-6 max-w-lg space-y-4">
      {!limits ? <p>Cover scanning is unavailable until image limits are configured.</p> :
        !scan && !ready && (
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
            <input ref={camera} hidden type="file" capture="environment" accept="image/*" aria-label="Camera image" onChange={select} />
            <input ref={gallery} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Gallery image" onChange={select} />
            <button type="button" className={primary} disabled={busy} onClick={() => camera.current?.click()}><Camera aria-hidden size={19} />Take photo</button>
            <button type="button" className="inline-flex items-center gap-2 rounded-full border border-current px-5 py-3 font-semibold"
              disabled={busy} onClick={() => gallery.current?.click()}><ImagePlus aria-hidden size={19} />Choose image</button>
          </div>
        )}
      {ready && !scan && (
        <>
          <p>Scanning sends this cover to your selected AI provider. Deeg keeps no photo. Provider retention policies and usage charges may apply.</p>
          <button className={primary} disabled={busy} onClick={() => submit("scan")}>Scan cover</button>
        </>
      )}
      <p role="status" aria-live="polite">{progress || notice || scan?.error?.message}</p>
      {needsSettings && <a className="block underline" href="/settings">Check AI settings</a>}
      {waiting && <button className={primary} disabled={busy} onClick={() => submit("check")}>Check scan status</button>}
      {scan?.verified && (
        <div role="status" className="rounded-xl bg-card p-4 text-left">
          <h3 className="font-bold">Scan saved</h3>
          <p className="break-words">{scan.verified.title} · {scan.verified.artist}</p>
          <p className="text-sm">Verified with MusicBrainz</p>
          {scan.albumId && <Link className="mt-3 inline-block font-semibold underline" href={`/albums/${scan.albumId}`}>View album</Link>}
        </div>
      )}
      {scan && !waiting && !scan.verified && (
        <fieldset className="min-w-0 space-y-3" disabled={busy}>
          {scan.retry && (
            <button type="button" className={primary} onClick={() => submit("retry")}>
              {scan.retry === "metadata" ? "Retry MusicBrainz" : "Retry recognition (may incur charges)"}
            </button>
          )}
          <form onSubmit={search} className="flex flex-wrap gap-2">
            <input name="q" required maxLength={200} aria-label="Search by artist or album" placeholder="Artist or album"
              className="min-w-0 flex-auto rounded-xl bg-card p-3" />
            <button className={primary}>Search</button>
          </form>
          {manual && <button className="underline" onClick={() => setManual(null)}>Back to scan matches</button>}
          {results.length ? <p>Choose the matching album to verify and save it.</p> :
            <p>No confirmed match. Try searching by artist and title.</p>}
          {results.map((item) => (
            <button key={item.musicbrainzId} className="block w-full rounded-lg bg-card p-3 text-left break-words hover:underline"
              onClick={() => submit("confirm", item)}>
              <strong>{item.title}</strong> · {item.artist} {item.firstReleaseDate?.slice(0, 4)}
            </button>
          ))}
        </fieldset>
      )}
      {(ready || scan || busy) && (
        <button type="button" className="block py-2 underline" onClick={reset}>
          {scan?.verified ? "Scan another cover" : "Discard cover"}
        </button>
      )}
    </div>
  );
}
