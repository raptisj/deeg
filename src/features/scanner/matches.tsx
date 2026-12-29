import { ChevronRight, LoaderCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { albumDetails, retryCandidate, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { Button } from "@/components/ui/button";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import { AlbumDetailsForm } from "../discovery/album-details-form";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { Write } from "./submission";

export function Matches({ scan, busy, pendingId, hostedLimit, submit, earlierSuggestion, anotherSide }: {
  scan: ScanView;
  busy: boolean;
  pendingId?: string;
  hostedLimit: boolean;
  submit: (action: "retry" | "confirm", selected?: Write["selected"]) => void;
  earlierSuggestion?: boolean;
  anotherSide?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  if (scan.status === "failed" && scan.retry !== "metadata") {
    return (
      <>
        {earlierSuggestion && scan.suggestion && (
          <p className="wrap-anywhere"><span className="block text-sm">From an earlier scan</span>
            {scan.suggestion.title} · {scan.suggestion.artist}</p>
        )}
        {scan.retry === "image" && !hostedLimit && (
          <Button disabled={busy} variant="link" size="sm" onClick={() => submit("retry")}>
            Retry recognition (may incur charges)
          </Button>
        )}
      </>
    );
  }
  const selected = retryCandidate(scan);
  const initial = selected ? { artist: selected.artist, title: selected.title,
    year: selected.firstReleaseDate ? Number(selected.firstReleaseDate.slice(0, 4)) : null } : scan.suggestion;
  const details = initial && albumDetails.safeParse({ ...initial, year: initial.year ?? null }).data;
  const results = scan.candidates.filter(item => item.musicbrainzId !== selected?.musicbrainzId);
  const alternatives = scan.alternatives ?? [];
  const sameCredit = details && results.some(item => item.artist === details.artist && item.title === details.title &&
    (!details.year || item.firstReleaseDate?.slice(0, 4) === String(details.year)));

  function card(item: Candidate) {
    const pending = item.musicbrainzId === pendingId;
    const url = scan.candidateArtwork?.[item.musicbrainzId] ?? null;
    return (
      <Button variant="plain" size="auto" key={item.musicbrainzId} aria-busy={pending}
        className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-foreground/30 bg-background p-3 text-left enabled:hover:border-foreground"
        onClick={() => submit("confirm", item)}>
        <span className="grid size-12 shrink-0 place-items-center"><AlbumThumbnail key={url} url={url} /></span>
        <span className="min-w-0 flex-1 wrap-anywhere">
          <strong className="block">{item.title}</strong>
          <span className="text-sm">{item.artist}{item.firstReleaseDate && " · " + item.firstReleaseDate.slice(0, 4)}</span>
        </span>
        {pending ? <><LoaderCircle aria-hidden className="size-5 animate-spin" />Saving…</> :
          <ChevronRight aria-hidden className="size-5 shrink-0" />}
      </Button>
    );
  }
  return (
    <fieldset className="min-w-0 space-y-3" disabled={busy}>
      {editing || (!details && !results.length) ? (
        <AlbumDetailsForm initial={initial} save={value => submit("confirm", value)}
          label="Confirm album" cancel={details || results.length ? () => setEditing(false) : undefined} />
      ) : (
        <>
          <p className="font-semibold">{results.length > 1 ? "Which album is it?" : "Is this your record?"}</p>
          {results.map(card)}
          {details && !sameCredit && (
            <div className="space-y-2 rounded-xl bg-card p-4 text-left text-card-foreground">
              <p className="text-sm text-muted-foreground">{earlierSuggestion ? "From an earlier scan" : "Suggestion"} · Unverified</p>
              <p className="wrap-anywhere"><strong className="block">{details.title}</strong>{details.artist}
                {details.year && " · " + details.year}</p>
              <Button className="w-full" onClick={() => submit("confirm", details)}>
                {pendingId === "provisional" ? "Saving…" : "Confirm album"}
              </Button>
            </div>
          )}
          <Button variant="link" size="auto" onClick={() => setEditing(true)}>
            {details ? "Edit details" : "Enter details"}
          </Button>
        </>
      )}
      {!editing && alternatives.length > 0 && (
        <Collapsible className="space-y-3">
          <CollapsibleTrigger>Show less likely matches ({alternatives.length})</CollapsibleTrigger>
          <CollapsibleContent className="space-y-3">{alternatives.map(card)}</CollapsibleContent>
        </Collapsible>
      )}
      {!editing && anotherSide}
    </fieldset>
  );
}
