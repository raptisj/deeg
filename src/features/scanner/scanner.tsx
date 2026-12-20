"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { ApiError, jsonBody, request, UnexpectedResponse } from "@/lib/api";
import { invalidateLibrary } from "@/lib/queries";
import { albumArtworkResponse } from "@/lib/discovery";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import Link from "next/link";
import Image from "next/image";
import { Camera, ImagePlus } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { isHostedLimit, PersonalKeyLink } from "../settings/hosted-usage";
import { PhotoPicker, ScanOptions } from "./scan-options";
import { choices, scanView, type ScanChoice, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { clearPhoto, lifetime, restorePhoto, savePhoto, type Photo } from "./draft";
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

function requestMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof UnexpectedResponse) {
    if (error.status === 504 || error.status === 408)
      return "The request timed out. Try again.";
    if (error.status >= 500)
      return "Deeg is temporarily unavailable. Try again later.";
    return "Deeg returned an unexpected response. Try again.";
  }
  if (!navigator.onLine) return "You’re offline. Reconnect and try again.";
  return "Couldn’t reach Deeg. Check your connection or try again later.";
}

export function Scanner({ owner, sleeve, children, limits }: Props) {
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
  const [query, setQuery] = useState("");
  const searchResults = useQuery({
    queryKey: ["album-search", query],
    enabled: !!query,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) =>
      request(
        "/api/albums/search?" + new URLSearchParams({ q: query }),
        choices,
        { signal },
      ),
  });
  const [savedUntil, setSavedUntil] = useState<number | null>(null);
  const maxBytes = limits?.bytes;
  const [photoUrl, setPreview] = useState("");
  const preview = restored ? "" : photoUrl;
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
        setPreview(URL.createObjectURL(stored.blob));
        setSavedUntil(stored.expires);
        setScan(stored.scan ?? null);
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
    if (!photoUrl || !current) return;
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
  }, [photoUrl]);

  function releasePhoto() {
    setRestored(null);
    const key = photo.current?.key;
    photo.current = null;
    setSavedUntil(null);
    setPreview("");
    if (key) void clearPhoto(key);
  }

  async function remember(current: Photo, initial = false) {
    photo.current = current;
    setCoverShop(current.shop);
    const saved = await savePhoto(current, initial);
    if (photo.current === current) setSavedUntil(saved ? current.expires : null);
  }

  function reset() {
    controller.current?.abort();
    mutation.reset();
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
        const blob = await compress(file, limits.edge, limits.bytes);
        if (signal.aborted) return;
        await remember({ owner, shop, blob, key: crypto.randomUUID(), expires: Date.now() + lifetime }, true);
        if (!signal.aborted) setPreview(URL.createObjectURL(blob));
      } catch {
        if (!signal.aborted)
          setNotice(
            "Couldn’t prepare this image. Try a smaller JPEG, PNG or WebP.",
          );
      }
    });
  }

  type Write = {
    action: "scan" | "confirm" | "retry";
    selected?: Candidate;
    choice?: ScanChoice;
    signal: AbortSignal;
  };
  const mutation = useMutation({
    mutationFn: async ({ action, selected, choice, signal }: Write) => {
      const path = action === "scan" ? "" : `/${attempt?.id}/${action}`;
      const options: RequestInit = { method: "POST", signal };
      if (action === "confirm") {
        Object.assign(
          options,
          jsonBody({
            musicbrainzId: selected?.musicbrainzId,
            query: searchResults.data ? query : undefined,
          }),
        );
      } else {
        const headers = new Headers();
        if (action === "scan" && choice) {
          headers.set("X-Scan-Provider", choice.provider);
          headers.set("X-Expected-Billing-Mode", choice.expectedBillingMode);
        }
        if (action === "scan" || attempt?.retry === "image") {
          // Keep the file out of mutation variables.
          if (!photo.current)
            throw new ApiError("INVALID_IMAGE", "Select the cover again.");
          const form = new FormData();
          form.append("image", photo.current.blob, "cover.jpg");
          if (action === "scan" && photo.current.shop) form.append("shopId", photo.current.shop.id);
          options.body = form;
          headers.set("Idempotency-Key", photo.current.key);
        }
        if (action === "retry" && attempt)
          headers.set("Idempotency-Key", attempt.revision);
        options.headers = headers;
      }
      // A failed operation may still return a validated, recoverable scan.
      try {
        return await request("/api/scans" + path, scanView, options, true);
      } catch (error) {
        if (signal.aborted || !(error instanceof UnexpectedResponse) ||
            (error.status !== 408 && error.status !== 504)) throw error;
        // A gateway can replace the response after recognition has already finished.
        // Check the existing attempt once, without resending the photo or starting AI.
        const target = action === "scan" ? { key: photo.current?.key } : { id: attempt?.id };
        setProgress("Checking saved scan…");
        const saved = await request("/api/scans/recover", scanView, {
          method: "POST", ...jsonBody({ status: error.status, target }), signal,
        }).catch(() => null);
        if (!saved || saved.revision === attempt?.revision) throw error;
        return saved;
      }
    },
  });

  async function submit(
    action: Write["action"] | "check",
    selected?: Candidate,
    choice?: ScanChoice,
  ) {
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
          await remember({ ...current, choice });
          if (signal.aborted) return;
        }
        const result =
          action === "check"
            ? await client.fetchQuery({
                queryKey: ["scan", attempt?.id],
                queryFn: () =>
                  request("/api/scans/" + attempt?.id, scanView, { signal }, true),
              })
            : await mutation.mutateAsync({ action, selected, choice: current?.choice ?? choice, signal });
        if (signal.aborted) return;
        setScan(result);
        if (result.status === "completed") {
          toast("Scan added to History.");
          void invalidateLibrary(client, "scans");
        }
        setQuery("");
        const keepPhoto =
          result.status === "identifying" ||
          (result.retry === "image" && !isHostedLimit(result.error?.code));
        if (!keepPhoto) releasePhoto();
        else if (photo.current) await remember({ ...photo.current, scan: result });
      },
    );
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("q")).trim();
    if (!term) return;
    setNotice("");
    if (term === query) void searchResults.refetch();
    else setQuery(term);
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
    return `${issue} Your suggested matches are saved. Retry MusicBrainz without another AI call.`;
  }
  const waiting =
    scan?.status === "identifying" || scan?.status === "verifying";
  const results = searchResults.data?.candidates ?? scan?.candidates ?? [];
  const resultArtwork = searchResults.data ? searchResults.data.candidateArtwork : scan?.candidateArtwork;
  const showSuggestions = !query && results.length > 0;
  const issue = scan?.coverIssue;
  const retake = !!issue && !query;
  const searchForm = (
    <form onSubmit={search} className="flex flex-wrap gap-2">
      <Input
        name="q"
        defaultValue={query}
        required
        maxLength={200}
        aria-label="Search by artist or album"
        placeholder="Artist or album"
        className="min-w-0 flex-auto rounded-xl bg-card p-3"
      />
      <Button className={primary}>Search</Button>
    </form>
  );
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
  const controls = (
    <div className="mt-6 max-w-lg space-y-4">
      {limits && !preview && (!scan || retake) && <ShopControl />}
      {!limits ? (
        <p>Cover scanning is unavailable until image limits are configured.</p>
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
        <ScanOptions
          retry={!!notice}
          busy={busy}
          onScan={(choice) => submit("scan", undefined, choice)}
        />
      )}
      <p role="status" aria-live="polite">
        {searchResults.isFetching
          ? "Searching MusicBrainz…"
          : progress || notice || searchErrorMessage() || scanErrorMessage()}
      </p>
      {preview && !busy && !expiry && (
        <p className="text-sm">
          Couldn’t save this photo on your device. Keep this page open to retry.
        </p>
      )}
      {hostedLimit && <PersonalKeyLink />}
      {needsSettings && (
        <Link className="block underline" href="/settings">
          Check AI settings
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
        <fieldset className="min-w-0 space-y-3" disabled={busy}>
          {scan.retry && !hostedLimit && (
            <Button
              type="button"
              className={primary}
              onClick={() => submit("retry")}
            >
              {scan.retry === "metadata"
                ? "Retry MusicBrainz"
                : "Retry recognition (may incur charges)"}
            </Button>
          )}
          {!showSuggestions && searchForm}
          {query && (
            <Button variant="link" size="auto" onClick={() => setQuery("")}>
              {issue ? "Back to scan" : "Back to scan matches"}
            </Button>
          )}
          {results.length ? (
            <p>Choose the matching album to verify and save it.</p>
          ) : query && searchResults.isSuccess ? (
            <p>No matches. Try another artist or album.</p>
          ) : !issue && !query && !scan.error ? (
            <p>No confirmed match. Try scanning the back cover if it shows the artist, album title or tracklist. You can also search by artist or album.</p>
          ) : null}
          {results.map((item) => {
            const url = resultArtwork?.[item.musicbrainzId] ?? null;
            return (
              <Button
                variant="plain"
                size="auto"
                key={item.musicbrainzId}
                className="flex w-full items-center gap-3 rounded-lg bg-card p-3 text-left hover:underline"
                onClick={() => submit("confirm", item)}
              >
                <span className="grid size-12 shrink-0 place-items-center">
                  <AlbumThumbnail key={url} url={url} />
                </span>
                <span className="min-w-0 wrap-anywhere">
                  <strong>{item.title}</strong> · {item.artist}{" "}
                  {item.firstReleaseDate?.slice(0, 4)}
                </span>
              </Button>
            );
          })}
          {showSuggestions && (
            <Collapsible className="space-y-3">
              <CollapsibleTrigger>
                None of these? Search manually.
              </CollapsibleTrigger>
              <CollapsibleContent
                forceMount
                className="data-[state=closed]:hidden"
              >
                {searchForm}
              </CollapsibleContent>
            </Collapsible>
          )}
        </fieldset>
      )}
      {(preview || scan || busy) && (
        <Button
          variant="link"
          size="auto"
          type="button"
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
            <Image
              unoptimized
              src={photoUrl}
              alt="Saved cover"
              width={64}
              height={64}
              className="size-16 rounded-lg bg-muted object-contain"
            />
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
                <ScanOptions busy={busy} retry={false} onScan={choice => submit("scan", undefined, choice)} />
              ) : (
                <Button onClick={() => submit(attempt?.status === "identifying" ? "check" : attempt ? "retry" : "scan")}>
                  {attempt?.status === "identifying" ? "Check scan status" : "Try again"}
                </Button>
              )}
              <Button variant="link" onClick={reset}>Discard</Button>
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
    </>
  );
}
