import { ApiError, jsonBody, request } from "@/lib/api";
import { scanView, unidentifiedCover, type ScanChoice, type ScanView } from "@/lib/scans";
import { compress } from "./compress";
import { updateCover, type SavedCover } from "./draft";
import { eligibility, loadOptions } from "./scan-options";
import { writeScan, type Write } from "./submission";

export type Operation = {
  action: Write["action"] | "check";
  selected?: Write["selected"];
  query?: string;
  side?: Blob;
};

export function sameChoice(a?: ScanChoice, b?: ScanChoice) {
  return a?.provider === b?.provider && a?.expectedBillingMode === b?.expectedBillingMode;
}

export function needsCheck(item: SavedCover) {
  return item.interrupted || item.scan?.status === "identifying" || item.scan?.status === "verifying";
}

export function ready(item: SavedCover) {
  return !item.problem && !item.scan;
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
): Promise<{ completed: boolean; pause?: string } | undefined> {
  const { owner, scan } = item;
  const headers = { "X-Expected-Account": owner, "X-Saved-Cover": "1" };
  // A status check never enters the upload path, even if the first response
  // was lost before the browser learned the server scan ID.
  if (operation.action === "check" || (scan && needsCheck(item))) {
    if (stopped()) return;
    try {
      const result = scan
        ? await request("/api/scans/" + scan.id, scanView, { headers, signal }, true)
        : await request("/api/scans/recover", scanView, {
            method: "POST", ...jsonBody({ target: { key: item.key } }), signal,
            headers: { ...headers, "Content-Type": "application/json" },
          });
      return settle(item, result);
    } catch (error) {
      // Only an explicit resume can resubmit the original key after a missed upload.
      if (!scan && error instanceof ApiError && error.code === "NOT_FOUND") return;
      throw error;
    }
  }
  const upload = !scan || (operation.action === "retry" && scan.retry === "image");
  const side = operation.side;
  if (side && (operation.action !== "retry" || !unidentifiedCover(scan) ||
      side.type !== "image/jpeg" || !side.size))
    throw new ApiError("INVALID_IMAGE", "Choose another photo.");
  const confirmed = item.choice ?? choice;
  if (upload) {
    if ((!side && !item.blob) || item.expires <= Date.now())
      throw new ApiError("INVALID_IMAGE", "The original photo is unavailable. Search by artist or album.");
    const current = eligibility(await loadOptions(signal, owner));
    if (!confirmed || !sameChoice(confirmed, current.choice) || !sameChoice(confirmed, choice))
      throw new ApiError("CHANGED", "Scan or billing settings changed. Check Settings before resuming.");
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
    // Send the other side once. Keep the saved front, capture time and expiry intact.
    const photo = side ? { ...claimed, blob: side } : claimed;
    result = await writeScan({ action: operation.action, choice: confirmed,
      selected: operation.selected, signal }, owner, photo, scan, operation.query);
  } catch (error) {
    if (scan && error instanceof ApiError && error.code === "INVALID_IMAGE") {
      await updateCover(claimed, { interrupted: item.interrupted, choice: item.choice });
    }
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
  return settle(claimed, result);
}

async function settle(claimed: SavedCover, result: ScanView) {
  const completed = result.status === "completed";
  // A metadata retry can still end in an empty search and allow another image retry.
  const keepPhoto = result.status === "identifying" || result.status === "verifying" ||
    result.retry === "image" || result.retry === "metadata";
  // A small local preview is for comparison only. Never use it for an upload.
  const thumbnail = !completed && !keepPhoto && claimed.blob && result.coverIssue !== "not_a_cover"
    ? await compress(claimed.blob, 128, Math.min(16384, claimed.blob.size)).catch(() => undefined)
    : claimed.thumbnail;
  await updateCover(claimed, completed ? null : {
    scan: { ...result, suggestion: result.suggestion ?? claimed.scan?.suggestion },
    earlierSuggestion: !result.suggestion && !!claimed.scan?.suggestion,
    interrupted: false,
    blob: keepPhoto ? claimed.blob : undefined, thumbnail,
  });
  return { completed, pause: pauseReason(result) };
}
