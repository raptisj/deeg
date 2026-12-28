import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, LoaderCircle } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useScanCompleted } from "@/components/dashboard-queries";
import { unidentifiedCover, type ScanChoice } from "@/lib/scans";
import { ShopPicker } from "../shops/picker";
import { listCovers, updateCover, type SavedCover } from "./draft";
import { Matches, useMatches } from "./matches";
import { needsCheck, processCover, ready, sameChoice, type Operation } from "./process-cover";
import { eligibility, useScanOptions } from "./scan-options";
import { compress } from "./compress";
import { requestMessage } from "./submission";

const storageIssue = "Couldn’t read saved covers on this device.";

type Limits = { edge: number; bytes: number };
export function useSavedCovers(owner: string, limits: Limits | null) {
  const [items, setItems] = useState<SavedCover[]>([]);
  const [online, setOnline] = useState(true);
  const [returned, setReturned] = useState(false);
  const [notice, setNotice] = useState("");
  const toast = useToast();
  const [processing, setProcessing] = useState<{ key: string; label: string; pendingId?: string }>();
  const [identified, setIdentified] = useState(0);
  const [remaining, setRemaining] = useState<string[]>([]);
  const [billing, setBilling] = useState<ScanChoice>();
  const channel = useRef<BroadcastChannel | null>(null);
  const active = useRef<AbortController | null>(null);
  const paused = useRef(false);
  const client = useQueryClient();
  const scanCompleted = useScanCompleted();

  const refresh = useCallback(async () => {
    try {
      const covers = await listCovers(owner);
      setItems(covers);
      setNotice(previous => previous === storageIssue ? "" : previous);
      if (!covers.length) setReturned(false);
    } catch {
      setItems([]);
      setNotice(storageIssue);
    }
  }, [owner]);

  function changed(completed = false) {
    channel.current?.postMessage("changed");
    if (completed) scanCompleted();
    return refresh();
  }

  const pause = useCallback((message = "Paused. Resume when you’re ready.") => {
    if (!active.current) return;
    paused.current = true;
    setNotice(message);
  }, []);

  useEffect(() => {
    const sync = () => { void refresh(); };
    const offline = () => {
      setOnline(false);
      setReturned(false);
      pause("Paused while offline.");
    };
    const reconnect = () => {
      setOnline(true);
      setReturned(true);
      sync();
    };
    const visibility = () => {
      if (document.hidden) pause("Paused while Home was hidden.");
      else sync();
    };
    const leave = () => {
      active.current?.abort();
      active.current = null;
    };
    if (!navigator.onLine) offline();
    sync();
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("deeg-saved-covers-" + owner);
      channel.current.onmessage = sync;
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    window.addEventListener("pagehide", leave);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      leave();
      channel.current?.close();
      channel.current = null;
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [refresh, pause, owner]);

  useEffect(() => {
    if (!items.length) return;
    const timer = setTimeout(refresh, Math.max(0, items[0].expires - Date.now()));
    return () => clearTimeout(timer);
  }, [items, refresh]);

  async function withQueueLock(action: () => Promise<void>) {
    if (!navigator.locks) throw new ApiError("LOCKS", "This browser can’t coordinate saved scans across tabs. Use an updated browser.");
    await navigator.locks.request("deeg-saved-" + owner, { ifAvailable: true }, async lock => {
      if (!lock) throw new ApiError("BUSY", "Saved covers are being scanned in another tab.");
      await action();
    });
  }

  async function edit(item: SavedCover, patch: Partial<SavedCover> | null) {
    try {
      // A refreshed tab can see the interrupted marker while the owner is
      // still sending the request. Don't discard its only recovery reference.
      const change = async () => { await updateCover(item, patch); };
      if (item.interrupted) await withQueueLock(change);
      else await change();
      setRemaining(keys => keys.filter(key => key !== item.key));
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Couldn’t change that cover. Check the saved list.");
    }
    await changed();
  }

  async function start(selection: SavedCover[], choice?: ScanChoice, operation?: Operation, resume = false) {
    if (active.current || !navigator.onLine || !selection.length) return;
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    paused.current = false;
    const ordered = selection.toSorted((a, b) => Number(needsCheck(b)) - Number(needsCheck(a)));
    function progress(item: SavedCover, index: number) {
      const label = operation?.selected ? "Saving album…"
        : operation?.action === "check" ? "Checking scan status…"
        : item.scan?.retry === "metadata" ? "Checking album…"
        : ordered.length > 1 ? `Scanning cover ${index + 1} of ${ordered.length}…` : "Scanning cover…";
      setProcessing({ key: item.key, label, pendingId: operation?.selected?.musicbrainzId });
    }
    progress(ordered[0], 0);
    setNotice("");
    // Reviewing one ambiguous result must not replace the paused batch or
    // expand the user's selection to covers saved since it started.
    if (!operation) {
      if (!resume) setIdentified(0);
      setRemaining(selection.map(item => item.key));
      setBilling(choice);
    }
    const stopped = () => signal.aborted || paused.current || document.hidden || !navigator.onLine;
    try {
      await withQueueLock(async () => {
        // Reconcile unknown outcomes before advancing to new submissions.
        for (const [index, item] of ordered.entries()) {
          if (stopped()) break;
          if (index) progress(item, index);
          const outcome = await processCover(item, operation ?? { action: "scan" }, choice, signal, stopped);
          if (!outcome || signal.aborted) break;
          setRemaining(keys => keys.filter(key => key !== item.key));
          if (outcome.completed) {
            setIdentified(n => n + 1);
            if (operation?.selected) toast("Album saved to History.");
          }
          await changed(outcome.completed);
          if (outcome.pause) {
            pause(outcome.pause);
            break;
          }
        }
      });
    } catch (error) {
      if (!signal.aborted) pause(error instanceof DOMException
        ? "The saved list changed or storage is unavailable. Check your selection."
        : requestMessage(error));
    } finally {
      if (!signal.aborted) {
        await changed();
        void client.invalidateQueries({ queryKey: ["scan-options"] });
        active.current = null;
        setProcessing(undefined);
      }
    }
  }

  function dismiss() {
    setIdentified(0);
    setNotice("");
    setReturned(false);
  }

  return { items, limits, online, returned, changed, pause, processing, running: !!processing, notice, setNotice, start, edit, dismiss,
    remaining, billing, identified };
}

type Queue = ReturnType<typeof useSavedCovers>;

function Thumbnail({ blob, side = false }: { blob: Blob; side?: boolean }) {
  const attach = useCallback((image: HTMLImageElement | null) => {
    if (!image) return;
    const url = URL.createObjectURL(blob);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  // Local object URLs never go through the image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={attach} width={64} height={64} alt={side ? "New photo preview" : "Cover thumbnail"}
    className={side ? "size-32 rounded-lg bg-muted object-contain" : "size-16 rounded-lg bg-muted object-contain"} />;
}

function AnotherSide({ limits, disabled, submit }: {
  limits: Limits;
  disabled: boolean;
  submit: (photo: Blob) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Blob>();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  async function prepare(file: File) {
    setPreparing(true);
    setError("");
    try {
      setPreview(await compress(file, limits.edge, limits.bytes));
    } catch {
      setError("Couldn’t open this photo. Try a JPEG, PNG or WebP.");
    } finally {
      setPreparing(false);
    }
  }
  if (preview) return (
    <div className="space-y-2">
      <Thumbnail blob={preview} side />
      <p className="text-sm">This uses another scan and may incur charges. It keeps the original shop and scan time.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={disabled} onClick={() => submit(preview)}>Scan this photo</Button>
        <Button type="button" variant="link" onClick={() => setPreview(undefined)}>Cancel</Button>
      </div>
    </div>
  );
  return (
    <div className="space-y-2">
      <input hidden ref={picker} type="file" accept="image/*" aria-label="Another side of this record"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void prepare(file);
        }} />
      <Button type="button" className="inline-flex items-center gap-2" disabled={disabled || preparing}
        onClick={() => picker.current?.click()}>
        <Camera size={19} aria-hidden />{preparing ? "Preparing photo…" : "Scan another side"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Resolve({ item, queue, blocked, choice, capacity }: {
  item: SavedCover; queue: Queue; blocked: boolean; choice?: ScanChoice; capacity: number;
}) {
  const scan = item.scan;
  const matches = useMatches(scan?.suggestion?.title.trim());
  if (item.problem === "INVALID_SHOP") return (
    <div>
      <p>This shop is unavailable.</p>
      <ShopPicker mode="cover" current={item.shop} label="Change cover shop" disabled={queue.running}
        onSelect={shop => queue.edit(item, { shop, problem: undefined })} />
    </div>
  );
  if (item.problem || scan?.coverIssue === "not_a_cover")
    return <p>Choose a different photo of an album cover.</p>;
  if (needsCheck(item) && queue.processing?.key === item.key) return null;
  if (needsCheck(item)) return (
    <Button size="sm" disabled={blocked}
      onClick={() => queue.start([item], choice, { action: scan ? "check" : "scan" })}>
      {scan ? "Refresh status" : "Resume interrupted scan"}
    </Button>
  );
  if (!scan) return null;
  const unresolved = unidentifiedCover(scan);
  const missingPhoto = scan.retry === "image" && !item.blob;
  const mismatch = scan.retry === "image" && !sameChoice(choice, item.choice);
  return (
    <div className="space-y-3">
      {!matches.query && scan.retry !== "metadata" && scan.error && (
        <p>{scan.error.code === "AI_INVALID_RESPONSE" ? "We couldn’t read the scan result. Try again."
          : scan.error.code === "AI_TIMEOUT" ? "The scan timed out. Try again."
          : scan.error.code === "AI_UNAVAILABLE" ? "Scanning is temporarily unavailable. Try again later."
          : scan.error.message}</p>
      )}
      {!unresolved && missingPhoto && !matches.query && <p>The original photo is unavailable. Search below or take a new photo.</p>}
      {mismatch && <p>Restore your original scan and billing settings to retry.</p>}
      {matches.searchResults.isError && <p role="alert">{requestMessage(matches.searchResults.error)} Your saved cover is still here.</p>}
      <Matches saved
        anotherSide={unresolved && queue.limits && !mismatch && capacity > 0
          ? <AnotherSide limits={queue.limits} disabled={blocked}
              submit={side => queue.start([item], choice, { action: "retry", side })} />
          : null}
        earlierSuggestion={item.earlierSuggestion ?? (scan.status === "failed" && scan.retry === "image")}
        matches={matches} scan={scan} busy={blocked || matches.searchResults.isFetching}
        pendingId={queue.processing?.key === item.key ? queue.processing.pendingId : undefined}
        hostedLimit={scan.retry === "image" && (missingPhoto || !capacity || mismatch)}
        clearNotice={() => queue.setNotice("")}
        submit={(action, selected) => queue.start([item], choice, {
          action, selected, query: matches.displayed?.query,
        })} />
    </div>
  );
}

function count(n: number) {
  return n + (n === 1 ? " cover" : " covers");
}

function Review({ queue, expanded, busy }: { queue: Queue; expanded: boolean; busy: boolean }) {
  const options = useScanOptions("review");
  const { choice, capacity } = eligibility(options.data);
  const [picked, setPicked] = useState<string[]>();
  // Check once per interruption while Review is open. A pending result or a
  // failed check must not trigger an unbounded request loop on refresh.
  const checkedAttempts = useRef(new Set<string>());
  useEffect(() => {
    const checked = checkedAttempts.current;
    if (!expanded || !queue.online) {
      checked.clear();
      return;
    }
    if (busy || queue.running || document.hidden) return;
    for (const item of queue.items) {
      if (!needsCheck(item)) {
        checked.delete(item.key);
        continue;
      }
      if (!checked.has(item.key)) {
        checked.add(item.key);
        void queue.start([item], undefined, { action: "check" });
        break;
      }
    }
  }, [busy, expanded, queue]);
  const available = queue.items.filter(ready);
  const onlyRecovery = available.length === 1 && needsCheck(available[0]);
  const resume = !picked && available.some(item => queue.remaining.includes(item.key));
  const selected = available.filter(item => picked ? picked.includes(item.key)
    : !resume || queue.remaining.includes(item.key));
  const mismatch = (resume && selected.some(item => !item.scan) && !sameChoice(queue.billing, choice)) ||
    selected.some(item => item.choice && !item.scan && !sameChoice(item.choice, choice));
  const blocked = busy || queue.running || !queue.online;
  const over = selected.filter(item => !item.scan && !item.interrupted).length > capacity;
  const all = selected.length === available.length;
  return (
    <div className="space-y-3">
      {options.isError && <Button variant="link" onClick={() => options.refetch()}>Refresh scan settings</Button>}
      {options.isSuccess && !choice && <p>Check your scan and billing settings before scanning.</p>}
      {!onlyRecovery && resume && !queue.running && <p>{count(selected.length)} left in this batch.</p>}
      {mismatch && <p role="alert">Scan or billing settings changed. Restore the previous settings or choose a new selection.</p>}
      {over && <p role="status">Choose up to {capacity} new covers. The rest stay here until expiry.</p>}
      {expanded && queue.items.map(item => {
        const checked = selected.includes(item);
        const preview = item.blob ?? item.thumbnail;
        return (
          <article key={item.key} aria-busy={queue.processing?.key === item.key}
            className="space-y-3 border-t py-3 aria-busy:border-accent">
            <div className="flex flex-wrap items-center gap-3">
              {!onlyRecovery && ready(item) && <input type="checkbox" className="size-5" aria-label="Select cover"
                checked={checked} disabled={queue.running} onChange={() => setPicked(checked
                  ? selected.filter(other => other !== item).map(other => other.key)
                  : [...selected.map(other => other.key), item.key])} />}
              {preview && <Thumbnail blob={preview} />}
              <div className="min-w-36 flex-1 text-sm">
                <strong>{item.shop ? item.shop.name + " · " + item.shop.neighbourhood : "No shop"}</strong>
                <p>{new Date(item.capturedAt).toLocaleString()}</p>
                <p>Expires {new Date(item.expires).toLocaleString()}</p>
              </div>
              {!unidentifiedCover(item.scan) && (
                <Button variant="link" size="sm" disabled={queue.running} onClick={() => queue.edit(item, null)}>Remove</Button>
              )}
            </div>
            <Resolve key={item.version} item={item} queue={queue} choice={choice} capacity={capacity} blocked={blocked} />
            {unidentifiedCover(item.scan) && (
              <Button variant="link" size="auto" className="py-2 text-sm text-muted-foreground"
                disabled={queue.running} onClick={() => queue.edit(item, null)}>Remove cover</Button>
            )}
          </article>
        );
      })}
      {!onlyRecovery && !!available.length && !queue.running && (
        <div className="flex flex-wrap gap-3">
          <Button disabled={blocked || over || mismatch || !choice || !selected.length}
            onClick={() => {
              setPicked(undefined);
              void queue.start(selected, choice, undefined, resume);
            }}>
            {resume ? "Resume" : all ? "Scan all " + count(selected.length) : "Scan selected (" + selected.length + ")"}
          </Button>
          {expanded && <Button variant="link" onClick={() => setPicked(selected.length ? [] : available.map(item => item.key))}>
            {selected.length ? "Clear selection" : "Select all"}
          </Button>}
        </div>
      )}
    </div>
  );
}

export function SavedCovers({ queue, busy }: { queue: Queue; busy: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const n = queue.items.length;
  const left = queue.items.filter(ready).length;
  if (!n && !queue.running && !queue.identified) return null;
  return (
    <section aria-label="Saved covers" className="mt-4 space-y-3 rounded-xl bg-card px-5 py-3">
      {!!n && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{n} saved {n === 1 ? "cover" : "covers"}</strong>
          <Button variant="link" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Close review" : "Review"}
          </Button>
        </div>
      )}
      {queue.returned && !!left && !queue.running && <p role="status">You’re back online. You have {count(left)} ready to scan.</p>}
      {expanded && (queue.running || queue.identified > 0 || queue.notice || n !== left) && (
        <p role="status">{queue.identified} identified · {n - left} {n - left === 1 ? "needs" : "need"} attention · {left} remaining</p>
      )}
      {queue.processing && !(expanded && queue.processing.pendingId) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="flex items-center gap-2 text-sm font-semibold">
            <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" />
            {expanded ? queue.processing.label : "Processing saved cover…"}
          </p>
          <Button onClick={() => queue.pause()}>Pause</Button>
        </div>
      )}
      {!expanded && !n && !queue.running && <p role="status">Saved to History.</p>}
      {!n && !queue.running && <Button variant="link" onClick={queue.dismiss}>Dismiss</Button>}
      {queue.notice && <p role="status">{queue.notice}</p>}
      {!!n && (expanded || queue.returned || !!queue.remaining.length) &&
        <Review queue={queue} expanded={expanded} busy={busy} />}
    </section>
  );
}
