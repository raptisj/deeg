import { ChevronRight, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { rankCoverMatches, titleMatches } from "@/lib/cover-search";
import { request } from "@/lib/api";
import { choices, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { Button, LoadingButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export function useMatches(title?: string) {
  const [query, changeQuery] = useState("");
  const searchResults = useQuery({
    queryKey: ["album-search", query, !!query && query === title],
    enabled: !!query,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) =>
      request(
        "/api/albums/search?" + new URLSearchParams({ q: query }),
        choices,
        { signal, headers: query === title ? { "X-Cover-Search": "title" } : undefined },
      ),
  });
  const [previous, setPrevious] = useState<{ query: string; data: NonNullable<typeof searchResults.data> }>();
  function setQuery(next: string) {
    if (!next) setPrevious(undefined);
    else if (searchResults.data?.candidates.length) setPrevious({ query, data: searchResults.data });
    changeQuery(next);
  }
  const displayed = searchResults.data ? { query, data: searchResults.data }
    : searchResults.isError ? previous : undefined;
  return { query, setQuery, searchResults, displayed };
}

export function Matches({ scan, matches, busy, pendingId, hostedLimit, submit, clearNotice, saved = false, earlierSuggestion }: {
  saved?: boolean;
  earlierSuggestion?: boolean;
  scan: ScanView;
  matches: ReturnType<typeof useMatches>;
  busy: boolean;
  pendingId?: string;
  hostedLimit: boolean;
  submit: (action: "retry" | "confirm", selected?: Candidate) => void;
  clearNotice: () => void;
}) {
  const { query, setQuery, searchResults } = matches;
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("q")).trim();
    if (!term) return;
    clearNotice();
    if (term === query) void searchResults.refetch();
    else setQuery(term);
  }

  const title = scan.suggestion?.title.trim();
  const displayed = matches.displayed;
  const ranked = displayed && scan.suggestion && displayed.query === title
    ? rankCoverMatches(scan.suggestion, displayed.data.candidates) : undefined;
  const results = ranked && title ? titleMatches(title, ranked) : displayed?.data.candidates ?? scan.candidates;
  const alternatives = displayed ? ranked?.filter(item => !results.includes(item)) ?? [] : scan.alternatives ?? [];
  const resultArtwork = displayed ? displayed.data.candidateArtwork : scan.candidateArtwork;
  const single = saved && results.length === 1;
  const collapseSearch = results.length > 0 && !searchResults.isError && !searchResults.isFetching;
  const issue = scan?.coverIssue;

  function card(item: Candidate, confirm: boolean) {
    const pending = item.musicbrainzId === pendingId;
    const url = resultArtwork?.[item.musicbrainzId] ?? null;
    return (
      <Button
        variant="plain"
        size="auto"
        key={item.musicbrainzId}
        aria-busy={pending}
        className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-foreground/30 bg-background p-3 text-left enabled:hover:border-accent enabled:hover:bg-accent/10 active:bg-accent/20 aria-busy:border-accent aria-busy:bg-accent/20 aria-busy:ring-1 aria-busy:ring-accent"
        onClick={() => submit("confirm", item)}
      >
        <span className="grid size-12 shrink-0 place-items-center">
          <AlbumThumbnail key={url} url={url} />
        </span>
        <span className="min-w-0 flex-1 wrap-anywhere">
          <strong className="block">{item.title}</strong>
          <span className="text-sm">{item.artist}{item.firstReleaseDate && " · " + item.firstReleaseDate.slice(0, 4)}</span>
          {pending && !confirm && <span className="block text-sm font-semibold">Saving…</span>}
        </span>
        {confirm ? (
          <span className="w-full rounded-full bg-primary px-4 py-3 text-center font-semibold text-primary-foreground">
            {pending ? "Saving…" : "Confirm album"}
          </span>
        ) : pending
          ? <LoaderCircle aria-hidden className="size-5 shrink-0 motion-safe:animate-spin" />
          : <ChevronRight aria-hidden className="size-5 shrink-0" />}
      </Button>
    );
  }

  const searchForm = (
    <form onSubmit={search} className="flex items-center gap-2">
      <Input
        key={query}
        name="q"
        defaultValue={query || title || ""}
        enterKeyHint="search"
        required
        maxLength={200}
        aria-label="Search by artist or album"
        placeholder="Artist or album"
        className="min-w-0 flex-1 rounded-xl border border-muted-foreground bg-card p-3"
      />
      <LoadingButton type="submit" loading={searchResults.isFetching} className="shrink-0 px-4">Search</LoadingButton>
    </form>
  );
  return (
    <fieldset className="min-w-0 space-y-3" disabled={busy}>
      {scan.retry === "metadata" && !query && (
        <Button className="block" type="button" onClick={() => submit("retry")}>Retry MusicBrainz</Button>
      )}
      {scan.suggestion && !results.length && (
        <p className="wrap-anywhere">
          <span className="block text-sm text-muted-foreground">
            {earlierSuggestion ? "From an earlier scan" : "From the cover"}
          </span>
          <strong>{scan.suggestion.title}</strong> · {scan.suggestion.artist}
        </p>
      )}
      {saved && !query && !scan.error && !results.length && (
        <p>{alternatives.length ? "No exact title match." : "No match found. Try a different title or artist."}</p>
      )}
      {!collapseSearch && searchForm}
      {query && (scan.candidates.length > 0 || (!saved && !title) || scan.retry === "metadata") && (
        <Button variant="link" size="auto" onClick={() => setQuery("")}>
          {issue ? "Back to scan" : "Back to scan matches"}
        </Button>
      )}
      {searchResults.isError && results.length > 0 && <p>Showing earlier matches.</p>}
      {results.length ? (
        <p className="font-semibold">{single ? "Is this your record?" : "Which album is it?"}</p>
      ) : query && searchResults.isSuccess ? (
        <p>{alternatives.length ? "No exact title match." : "No matches. Try another artist or album."}</p>
      ) : !saved && !issue && !query && !scan.error && !scan.retry ? (
        <p>No confirmed match. Try scanning the back cover if it shows the artist, album title or tracklist. You can also search by artist or album.</p>
      ) : null}
      {results.map(item => card(item, single))}
      {alternatives.length > 0 && (
        <Collapsible key={"alternatives-" + query} className="space-y-3">
          <CollapsibleTrigger>Show less likely matches ({alternatives.length})</CollapsibleTrigger>
          <CollapsibleContent className="space-y-3">
            <p>Only choose an album if it matches your cover.</p>
            {alternatives.map(item => card(item, false))}
          </CollapsibleContent>
        </Collapsible>
      )}
      {collapseSearch && (
        <Collapsible key={query} className="space-y-3">
          <CollapsibleTrigger>
            {single ? "Search for another album" : "None of these? Search manually."}
          </CollapsibleTrigger>
          <CollapsibleContent
            forceMount
            className="data-[state=closed]:hidden"
          >
            {searchForm}
          </CollapsibleContent>
        </Collapsible>
      )}
      {scan.retry === "image" && !hostedLimit && !results.length && (
        <Button type="button" variant="link" size="sm" onClick={() => submit("retry")}>
          Retry recognition (may incur charges)
        </Button>
      )}
    </fieldset>
  );
}
