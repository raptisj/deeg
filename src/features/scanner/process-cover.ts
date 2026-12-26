import { ApiError, request } from "@/lib/api";
import { scanView, type ScanChoice, type ScanView } from "@/lib/scans";
import { compress } from "./compress";
import { updateCover, type SavedCover } from "./draft";
import { eligibility, loadOptions } from "./scan-options";
import { writeScan, type Write } from "./submission";

export type Operation = {
  action: Write["action"] | "check";
  selected?: Write["selected"];
  query?: string;
};

export function sameChoice(a?: ScanChoice, b?: ScanChoice) {
  return a?.provider === b?.provider && a?.expectedBillingMode === b?.expectedBillingMode;
}

export function needsCheck(item: SavedCover) {
  return item.interrupted || item.scan?.status === "identifying" || item.scan?.status === "verifying";
}

export function ready(item: SavedCover) {
  return !item.problem && (!item.scan || needsCheck(item));
}

export function pauseReason(result: ScanView) {
  const code = result.error?.code;
  if (code && (code.endsWith("RATE_LIMIT") || [
    "AI_QUOTA", "AI_HOSTED_UNAVAILABLE", "AI_KEY_REQUIRED", "AI_INVALID_KEY",
    "AI_SETTINGS_CHANGED", "AI_NOT_CONFIGURED", "AI_UNAVAILABLE", "UNAVAILABLE",
  ].includes(code)))
    return result.error?.message;
}

// The browser releases the lock on tab close. The durable interrupted marker
// survives it. A new tab can only replay the key or read the known attempt.
export async function processCover(
  item: SavedCover, operation: Operation, choice: ScanChoice | undefined,
  signal: AbortSignal, stopped: () => boolean,
) {
  const { owner, scan } = item;
  const headers = { "X-Expected-Account": owner, "X-Saved-Cover": "1" };
  const check = !!scan && (needsCheck(item) || operation.action === "check");
  const upload = !scan || (!check && operation.action === "retry" && scan.retry === "image");
  const confirmed = item.choice ?? choice;
  if (upload) {
    const current = eligibility(await loadOptions(signal, owner));
    if (!confirmed || !sameChoice(confirmed, current.choice) || !sameChoice(confirmed, choice))
      throw new ApiError("CHANGED", "Provider or billing changed. Check Settings before resuming.");
    if (!current.capacity && !item.interrupted)
      throw new ApiError("LIMIT", "No hosted scans available. Check your allowance before resuming.");
  }
  if (stopped()) return;
  const claimed = await updateCover(item, { interrupted: true, choice: confirmed });
  if (!claimed) return;
  if (stopped()) {
    await updateCover(claimed, { interrupted: item.interrupted, choice: item.choice });
    return;
  }
  let result: ScanView;
  try {
    result = check
      ? await request("/api/scans/" + scan.id, scanView, { headers, signal }, true)
      : await writeScan({ action: operation.action === "check" ? "scan" : operation.action,
          choice: confirmed, selected: operation.selected, signal }, owner, claimed, scan, operation.query);
  } catch (error) {
    if (!scan && error instanceof ApiError) {
      const code = error.code;
      if (code === "RATE_LIMIT" || code === "UNAUTHORIZED" || code === "DISABLED")
        await updateCover(claimed, { interrupted: item.interrupted, choice: item.choice });
      if (code === "INVALID_SHOP" || code === "INVALID_IMAGE" || code === "TOO_LARGE") {
        await updateCover(claimed, {
          problem: code, choice: undefined, interrupted: false,
          blob: code === "INVALID_SHOP" ? claimed.blob : undefined,
        });
        return { completed: false };
      }
    }
    throw error;
  }
  const completed = result.status === "completed";
  const keepPhoto = result.status === "identifying" || result.retry === "image";
  // A small local preview is for comparison only. Never use it for an upload.
  const thumbnail = !completed && !keepPhoto && claimed.blob && result.coverIssue !== "not_a_cover"
    ? await compress(claimed.blob, 128, Math.min(16384, claimed.blob.size)).catch(() => undefined)
    : claimed.thumbnail;
  await updateCover(claimed, completed ? null : {
    scan: { ...result, suggestion: result.suggestion ?? scan?.suggestion }, interrupted: false,
    blob: keepPhoto ? claimed.blob : undefined, thumbnail,
  });
  return { completed, pause: pauseReason(result) };
}
