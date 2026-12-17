"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { ApiError, jsonBody, request } from "@/lib/api";
import { invalidateLibrary } from "@/lib/queries";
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
import { ScanOptions, providerNames } from "./scan-options";
import { choices, scanView, type ScanChoice, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { compress } from "./compress";

const primary = "inline-flex items-center justify-center gap-2";
type Props = { children: React.ReactNode; limits: { edge: number; bytes: number } | null };
type Photo = { blob: Blob; key: string };

export function Scanner({ children, limits }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const photo = useRef<Photo | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [scan, setScan] = useState<ScanView | null>(null);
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
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!preview) return;
    const release = () => URL.revokeObjectURL(preview);
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [preview]);

  useEffect(() => {
    function discard() {
      controller.current?.abort();
      photo.current = null;
    }
    function onReturn(event: PageTransitionEvent) {
      if (event.persisted) {
        setPreview("");
        setProgress("");
        setScan(null);
        setQuery("");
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
    mutation.reset();
    photo.current = null;
    setPreview("");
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
      if (!active.signal.aborted)
        setNotice(
          error instanceof ApiError
            ? error.message
            : "Connection interrupted. Check your connection and try again.",
        );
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
        setPreview(URL.createObjectURL(blob));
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
    onError: (_, { signal }) => {
      if (!signal.aborted) toast("Couldn’t complete scan.", "error");
    },
    mutationFn: ({ action, selected, choice, signal }: Write) => {
      const path = action === "scan" ? "" : `/${scan?.id}/${action}`;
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
        if (action === "scan" || scan?.retry === "image") {
          // The file stays in a transient ref, never in the mutation variables.
          if (!photo.current)
            throw new ApiError("INVALID_IMAGE", "Select the cover again.");
          const form = new FormData();
          form.append("image", photo.current.blob, "cover.jpg");
          options.body = form;
          headers.set("Idempotency-Key", photo.current.key);
        }
        if (action === "retry" && scan)
          headers.set("Idempotency-Key", scan.revision);
        options.headers = headers;
      }
      // A failed operation may still return a validated, recoverable scan.
      return request("/api/scans" + path, scanView, options, true);
    },
  });

  async function submit(
    action: Write["action"] | "check",
    selected?: Candidate,
    choice?: ScanChoice,
  ) {
    await run(
      action === "confirm" ? "Verifying with MusicBrainz…" : "Checking cover…",
      async (signal) => {
        const result =
          action === "check"
            ? await client.fetchQuery({
                queryKey: ["scan", scan?.id],
                queryFn: () =>
                  request("/api/scans/" + scan?.id, scanView, { signal }, true),
              })
            : await mutation.mutateAsync({ action, selected, choice, signal });
        if (signal.aborted) return;
        setScan(result);
        setPreview("");
        if (result.status === "completed") {
          toast("Scan added to History.");
          void invalidateLibrary(client, "scans");
        } else if (result.status === "failed") {
          toast("Couldn’t complete scan.", "error");
        }
        setQuery("");
        if (
          result.verified ||
          result.status === "needs_confirmation" ||
          result.retry === "metadata"
        ) {
          photo.current = null;
        }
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
    if (searchResults.error instanceof ApiError)
      return searchResults.error.message;
    if (searchResults.isError) return "Search failed.";
    return "";
  }

  const waiting =
    scan?.status === "identifying" || scan?.status === "verifying";
  const results = searchResults.data?.candidates ?? scan?.candidates ?? [];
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
  const controls = (
    <div className="mt-6 max-w-lg space-y-4">
      {!limits ? (
        <p>Cover scanning is unavailable until image limits are configured.</p>
      ) : (
        (!scan || retake) &&
        !preview && (
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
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
              className="inline-flex items-center gap-2 border-current"
              disabled={busy}
              onClick={() => gallery.current?.click()}
            >
              <ImagePlus aria-hidden size={19} />
              Choose image
            </Button>
          </div>
        )
      )}
      {preview && !scan && (
        <>
          <Image
            unoptimized
            src={preview}
            alt="Selected cover"
            width={112}
            height={112}
            className="mx-auto size-28 rounded-lg bg-card object-contain shadow-md md:mx-0"
          />
          <ScanOptions
            busy={busy}
            onScan={(choice) => submit("scan", undefined, choice)}
          />
        </>
      )}
      {scan?.recognitionProvider && (
        <p className="text-sm font-medium">
          Cover analysis by {providerNames[scan.recognitionProvider]}
        </p>
      )}
      <p role="status" aria-live="polite">
        {searchResults.isFetching
          ? "Searching MusicBrainz…"
          : progress || notice || searchErrorMessage() || scan?.error?.message}
      </p>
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
          <h3 className="font-bold">Scan saved</h3>
          <p className="break-words">
            {scan.verified.title} · {scan.verified.artist}
          </p>
          <p className="text-sm">Verified with MusicBrainz</p>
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
          ) : !issue && !query ? (
            <p>No confirmed match. Try searching by artist or album.</p>
          ) : null}
          {results.map((item) => (
            <Button
              variant="plain"
              size="auto"
              key={item.musicbrainzId}
              className="block w-full rounded-lg bg-card p-3 text-left break-words hover:underline"
              onClick={() => submit("confirm", item)}
            >
              <strong>{item.title}</strong> · {item.artist}{" "}
              {item.firstReleaseDate?.slice(0, 4)}
            </Button>
          ))}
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
      {!preview && children}
      {controls}
    </>
  );
}
