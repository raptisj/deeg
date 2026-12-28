"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { ApiError, request } from "@/lib/api";
import { useScanCompleted } from "@/components/dashboard-queries";
import { albumArtworkResponse } from "@/lib/discovery";
import { formatLibraryTime, useLibraryClock } from "../discovery/library-time";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import Link from "next/link";
import Image from "next/image";
import { Camera, ImagePlus } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { isHostedLimit, PersonalKeyLink } from "../settings/hosted-usage";
import { CatalogueSearch } from "../discovery/catalogue-search";
import { PhotoPicker, ScanOptions } from "./scan-options";
import { Matches, useMatches } from "./matches";
import { writeScan, requestMessage, type Write } from "./submission";
import { scanView, type ScanChoice, type ScanFeedback, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { SavedCovers, useSavedCovers } from "./saved-covers";
import { isQueued, movePhoto, clearPhoto, lifetime, restorePhoto, savePhoto, type Photo } from "./draft";
import { useActiveShop } from "../shops/active-shop";
import { ShopControl, ShopPicker } from "../shops/picker";
import { compress } from "./compress";

const primary = "inline-flex items-center justify-center gap-2";
type Props = {
  sleeve: React.ReactNode;
  owner: string;
  children: React.ReactNode;
  limits: { edge: number; bytes: number } | null;
};

function ScanHint({ feedback }: { feedback: ScanFeedback }) {
  const now = useLibraryClock();
  switch (feedback.kind) {
    case "have":
      return <p className="text-sm font-semibold text-green-800 dark:text-green-300">You already have this album</p>;
    case "want":
      return <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">On your wantlist</p>;
    case "sameDig":
      return <p className="text-sm text-muted-foreground">Scanned {formatLibraryTime(new Date(feedback.scannedAt), now)} in this dig</p>;
    case "previousDig":
      return (
        <p className="text-sm wrap-anywhere text-muted-foreground">
          Last scanned{feedback.shop && " at " + feedback.shop} · {new Date(feedback.scannedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
        </p>
      );
  }
}

export function Scanner({ owner, sleeve, children, limits }: Props) {
  const queue = useSavedCovers(owner, limits);
  const [submitted, setSubmitted] = useState(false);
  const { beginCover } = useActiveShop();
  const [coverShop, setCoverShop] = useState<Photo["shop"]>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const photo = useRef<Photo | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [attempt, setScan] = useState<ScanView | null>(null);
  const [restored, setRestored] = useState<"new" | "retry" | null>(null);
  const scan = restored ? null : attempt;
  const artworkAlbumId = scan?.verified ? scan.albumId : null;
  const artwork = useQuery({
    queryKey: ["scan-album-artwork", owner, artworkAlbumId],
    enabled: !!artworkAlbumId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      request(`/api/albums/${artworkAlbumId}/artwork`, albumArtworkResponse, { signal }),
  });
  const artworkUrl = artwork.data?.artworkUrl ?? null;
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const toast = useToast();
  const client = useQueryClient();
  const scanCompleted = useScanCompleted();
  const matches = useMatches();
  const { query, setQuery, searchResults } = matches;
  const [savedUntil, setSavedUntil] = useState<number | null>(null);
  const maxBytes = limits?.bytes;
  const [photoUrl, setPreview] = useState("");
  const preview = restored || scan?.retry === "metadata" || scan?.status === "verifying" ? "" : photoUrl;
  useEffect(() => {
    if (!photoUrl) return;
    const release = () => URL.revokeObjectURL(photoUrl);
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [photoUrl]);

  useEffect(() => {
    let active = true;
    if (maxBytes) {
      void restorePhoto(owner, maxBytes).then(stored => {
        if (!active || !stored || controller.current || photo.current) return;
        photo.current = stored;
        setCoverShop(stored.shop);
        if (stored.blob) setPreview(URL.createObjectURL(stored.blob));
        setSavedUntil(stored.expires);
        setScan(stored.scan ?? null);
        setSubmitted(!!stored.choice || !!stored.scan);
        setRestored(stored.choice || stored.scan ? "retry" : "new");
      }).catch(() => {
        // Storage may be disabled. Selection still works in memory.
      });
    }
    function discard() {
      active = false;
      controller.current?.abort();
      photo.current = null;
    }
    function onReturn(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("deeg-sign-out") : null;
    if (channel) channel.onmessage = () => {
      discard();
      window.location.replace("/sign-in");
    };
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("pagehide", discard);
    return () => {
      channel?.close();
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("pagehide", discard);
      discard();
    };
  }, [owner, maxBytes]);

  useEffect(() => {
    const current = photo.current;
    if (!current) return;
    function expire() {
      if (!current || photo.current?.key !== current.key || Date.now() < current.expires) return;
      controller.current?.abort();
      setProgress("");
      setQuery("");
      void clearPhoto(current.key);
      photo.current = null;
      setPreview("");
      setSavedUntil(null);
      setRestored(null);
      setScan(null);
      setNotice("The saved cover expired. Choose a photo to scan.");
    }
    const timer = window.setTimeout(expire, Math.max(0, current.expires - Date.now()));
    document.addEventListener("visibilitychange", expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [photoUrl, savedUntil, setQuery]);

  function releasePhoto(moved = false) {
    setRestored(null);
    const key = photo.current?.key;
    photo.current = null;
    setSavedUntil(null);
    setPreview("");
    if (key && !moved) void clearPhoto(key);
  }

  async function remember(current: Photo, initial = false) {
    photo.current = current;
    setCoverShop(current.shop);
    const saved = await savePhoto(current, initial);
    if (photo.current === current) setSavedUntil(saved ? current.expires : null);
    return saved;
  }

  function reset() {
    controller.current?.abort();
    mutation.reset();
    setSubmitted(false);
    releasePhoto();
    setScan(null);
    setQuery("");
    setNotice("");
    setProgress("");
  }

  async function run(
    label: string,
    operation: (signal: AbortSignal) => Promise<void>,
  ) {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setProgress(label);
    setNotice("");
    try {
      await operation(active.signal);
    } catch (error) {
      if (!active.signal.aborted) setNotice(requestMessage(error));
    } finally {
      if (!active.signal.aborted) setProgress("");
    }
  }

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !limits) return;
    reset();
    const shop = beginCover();
    await run("Preparing cover…", async (signal) => {
      try {
        const capturedAt = Date.now();
        const blob = await compress(file, limits.edge, limits.bytes);
        if (signal.aborted) return;
        await remember({ owner, shop, blob, key: crypto.randomUUID(), capturedAt, expires: capturedAt + lifetime }, true);
        if (!signal.aborted) setPreview(URL.createObjectURL(blob));
      } catch {
        if (!signal.aborted)
          setNotice(
            "Couldn’t prepare this image. Try a smaller JPEG, PNG or WebP.",
          );
      }
    });
  }

  const mutation = useMutation({
    mutationFn: (write: Write) => writeScan(write, owner, photo.current, attempt,
      matches.displayed?.query, () => setProgress("Checking saved scan…")),
  });

  async function submit(
    action: Write["action"] | "check",
    selected?: Candidate,
    choice?: ScanChoice,
  ) {
    queue.pause("Paused for your individual scan.");
    setSubmitted(true);
    setRestored(null);
    await run(
      action === "confirm" || (action === "retry" && attempt?.retry === "metadata")
        ? "Checking MusicBrainz…" : "Checking cover…",
      async (signal) => {
        const current = photo.current;
        if (current && current.expires <= Date.now()) {
          releasePhoto();
          setScan(null);
          setNotice("The saved cover expired. Choose a photo to scan.");
          return;
        }
        if (action === "scan" && current && !current.choice) {
          const saved = await remember({ ...current, choice });
          if (signal.aborted) return;
          if (saved === false && savedUntil && await isQueued(current)) {
            if (signal.aborted) return;
            releasePhoto();
            setNotice("This cover was saved for later in another tab. Choose Review to scan it.");
            return;
          }
        }
        if (signal.aborted) return;
        const result =
          action === "check"
            ? await client.fetchQuery({
                queryKey: ["scan", attempt?.id],
                queryFn: () =>
                  request("/api/scans/" + attempt?.id, scanView, { signal, headers: { "X-Expected-Account": owner } }, true),
              })
            : await mutation.mutateAsync({ action, selected, choice: current?.choice ?? choice, signal });
        if (signal.aborted) return;
        setScan(result);
        if (result.status === "completed") {
          toast("Scan added to History.");
          scanCompleted();
        }
        setQuery("");
        const keepPhoto =
          result.status === "identifying" ||
          (result.retry === "image" && !isHostedLimit(result.error?.code));
        const keepLookup = result.retry === "metadata" || result.status === "verifying" ||
          (result.status === "needs_confirmation" && result.candidates.length > 0);
        if (!keepPhoto && !keepLookup) releasePhoto();
        else if (photo.current) {
          const blob = keepPhoto || result.retry === "metadata" ? photo.current.blob : undefined;
          if (!blob) setPreview("");
          await remember({ ...photo.current, blob, scan: result });
        }
      },
    );
  }

  const busy = !!progress || searchResults.isFetching;

  function searchErrorMessage() {
    if (searchResults.isError) return requestMessage(searchResults.error);
    return "";
  }

  function scanErrorMessage() {
    if (scan?.retry !== "metadata" || !scan.error) return scan?.error?.message;
    const code = scan.error.code;
    if (!["METADATA_UNAVAILABLE", "METADATA_TIMEOUT", "TIMEOUT"].includes(code)) return scan.error.message;
    const issue = code === "METADATA_UNAVAILABLE" ? "MusicBrainz is temporarily unavailable." : "The album lookup timed out.";
    if (!savedUntil) return `${issue} Keep this page open to retry without scanning again.`;
    return `${issue} Your suggested matches are saved. You can retry without scanning again.`;
  }
  const waiting =
    scan?.status === "identifying" || scan?.status === "verifying";
  const issue = scan?.coverIssue;
  const retake = !!issue && !query;
  const hostedLimit =
    isHostedLimit(scan?.error?.code) ||
    (mutation.error instanceof ApiError && isHostedLimit(mutation.error.code));
  const needsSettings = [
    "AI_KEY_REQUIRED",
    "AI_NOT_CONFIGURED",
    "AI_INVALID_KEY",
    "AI_SETTINGS_CHANGED",
  ].includes(scan?.error?.code ?? "");
  const expiry = savedUntil && new Date(savedUntil).toLocaleString(undefined, {
    dateStyle: "short", timeStyle: "short",
  });
  const attribution = coverShop ? coverShop.name + " · " + coverShop.neighbourhood : "No shop";
  async function saveLater() {
    const current = photo.current;
    if (!current || current.choice || current.scan || submitted) return;
    await run("Saving cover…", async signal => {
      const result = await movePhoto(current, !savedUntil).catch(() => "failed");
      if (signal.aborted) return;
      if (result !== "saved") {
        setNotice(result === "full"
          ? "Saved covers are full (20 covers or 25 MB). Remove a cover to make space."
          : "Couldn’t save this cover. Keep Home open or take a photo with your phone’s camera to import later.");
        return;
      }
      releasePhoto(true);
      setNotice("");
      toast("Saved on this device for up to 24 hours.");
      await queue.changed();
    });
  }

  const saveButton = !submitted && (
    <Button variant={queue.online ? "outline" : "default"}
      className="border-current"
      disabled={busy} onClick={saveLater}>Save for later</Button>
  );
  const controls = (
    <div className="mt-6 max-w-lg space-y-4">
      {!queue.online && <p role="status">You’re offline. Take photos now and scan them when you’re back online.</p>}
      {limits && !preview && (!scan || retake) && <ShopControl />}
      {!limits ? (
        <>
          <p>Cover scanning is unavailable until image limits are configured.</p>
          <CatalogueSearch owner={owner} online={queue.online} />
        </>
      ) : (
        (!scan || retake) &&
        !preview && (
          <PhotoPicker>
            {issue && (
              <p className="w-full" role="status">
                {issue === "not_a_cover"
                  ? "This doesn’t look like an album cover. Photograph the front of a record or CD."
                  : issue === "unclear"
                    ? "We couldn’t see the cover clearly. Fit the whole cover in the frame and avoid glare, or search by artist or album."
                    : "We couldn’t identify this album. Try another photo or search by artist or album."}
              </p>
            )}
            <Input
              ref={camera}
              hidden
              type="file"
              capture="environment"
              accept="image/*"
              aria-label="Camera image"
              onChange={select}
            />
            <Input
              ref={gallery}
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Gallery image"
              onChange={select}
            />
            <Button
              type="button"
              className={primary}
              disabled={busy}
              onClick={() => camera.current?.click()}
            >
              <Camera aria-hidden size={19} />
              {retake ? "Retake photo" : "Take photo"}
            </Button>
            <Button
              variant="outline"
              type="button"
              className="inline-flex items-center gap-2 border-current disabled:opacity-50"
              disabled={busy}
              onClick={() => gallery.current?.click()}
            >
              <ImagePlus aria-hidden size={19} />
              Choose image
            </Button>
            {!retake && <CatalogueSearch owner={owner} online={queue.online} />}
          </PhotoPicker>
        )
      )}
      {preview && (
        <Image
          unoptimized
          src={preview}
          alt="Selected cover"
          width={112}
          height={112}
          className="mx-auto size-28 rounded-lg bg-card object-contain shadow-md md:mx-0"
        />
      )}
      {preview && <p className="text-sm font-semibold">{attribution}</p>}
      {preview && mutation.error instanceof ApiError && mutation.error.code === "INVALID_SHOP" && (
        <ShopPicker mode="cover" label="Change cover shop" current={coverShop} disabled={busy}
          onSelect={shop => {
            if (photo.current) void remember({ ...photo.current, shop });
            mutation.reset();
            setNotice("");
          }} />
      )}
      {preview && !scan && (
        <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
          {queue.online && (
            <ScanOptions
              retry={submitted && !!notice}
              busy={busy}
              onScan={(choice) => submit("scan", undefined, choice)}
            />
          )}
          {saveButton}
        </div>
      )}
      <p role="status" aria-live="polite">
        {searchResults.isFetching
          ? "Searching MusicBrainz…"
          : progress || notice || searchErrorMessage() || scanErrorMessage()}
      </p>
      {preview && !busy && !expiry && (
        <p className="text-sm">
          Couldn’t save this photo on your device. Keep this page open to retry.
          {!queue.online && " Use your phone’s camera to take a photo for gallery import later."}
        </p>
      )}
      {hostedLimit && <PersonalKeyLink />}
      {needsSettings && (
        <Link className="block underline" href="/settings">
          Check scan settings
        </Link>
      )}
      {waiting && (
        <Button
          className={primary}
          disabled={busy}
          onClick={() => submit("check")}
        >
          Check scan status
        </Button>
      )}
      {scan?.verified && (
        <div role="status" className="rounded-xl bg-card p-4 text-left">
          <div className="flex items-center gap-3">
            <div className="grid size-12 shrink-0 place-items-center">
              <AlbumThumbnail key={artworkUrl} url={artworkUrl} />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold">Scan saved</h3>
              <p className="wrap-anywhere">
                {scan.verified.title} · {scan.verified.artist}
              </p>
              <p className="text-sm">Verified with MusicBrainz</p>
              {scan.feedback && <ScanHint feedback={scan.feedback} />}
            </div>
          </div>
          {scan.albumId && (
            <Link
              className="mt-3 inline-block font-semibold underline"
              href={`/albums/${scan.albumId}`}
            >
              View album
            </Link>
          )}
        </div>
      )}
      {scan && !waiting && !scan.verified && issue !== "not_a_cover" && (
        <Matches scan={scan} matches={matches} busy={busy} hostedLimit={hostedLimit}
          pendingId={mutation.isPending ? mutation.variables.selected?.musicbrainzId : undefined}
          submit={submit} clearNotice={() => setNotice("")} />
      )}
      {(preview || scan || busy) && (
        <Button
          variant="link"
          size="auto"
          type="button"
          disabled={progress === "Saving cover…"}
          className="block py-2"
          onClick={reset}
        >
          {scan?.verified ? "Scan another cover" : "Discard cover"}
        </Button>
      )}
    </div>
  );

  return (
    <>
      {restored && (
        <Card role="region" aria-label="Unfinished scan" className="mb-6 py-4">
          <CardContent className="flex flex-wrap items-center gap-4 px-4 sm:px-6">
            {photoUrl && <Image
              unoptimized
              src={photoUrl}
              alt="Saved cover"
              width={64}
              height={64}
              className="size-16 rounded-lg bg-muted object-contain"
            />}
            <div className="min-w-36 flex-1">
              <h2 className="text-base font-bold">Unfinished scan</h2>
              <p className="text-sm font-semibold">{attribution}</p>
              <p className="text-sm text-muted-foreground">Saved on this device until {expiry}.</p>
              {attempt?.retry === "image" && (
                <p className="text-sm">Retrying recognition may incur charges.</p>
              )}
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {restored === "new" ? (
                <>
                  {queue.online && <ScanOptions busy={busy} retry={false} onScan={choice => submit("scan", undefined, choice)} />}
                  {saveButton}
                </>
              ) : (
                <Button onClick={() => submit(attempt && !attempt.retry ? "check" : attempt ? "retry" : "scan")}>
                  {attempt && !attempt.retry ? "Check scan status" : "Try again"}
                </Button>
              )}
              <Button variant="link" disabled={progress === "Saving cover…"} onClick={reset}>Discard</Button>
            </div>
          </CardContent>
        </Card>
      )}
      <Card className="overflow-hidden border-0 bg-accent py-5 md:py-12">
        <CardContent className="flex flex-col items-center justify-between gap-3 text-center md:flex-row md:gap-6 md:px-14 md:text-left">
          <div className="min-w-0 w-full">
            {!preview && children}
            {controls}
          </div>
          {sleeve}
        </CardContent>
      </Card>
      <SavedCovers queue={queue} busy={busy} />
    </>
  );
}
