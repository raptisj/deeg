import { ApiError, jsonBody, request, UnexpectedResponse } from "@/lib/api";
import { scanView, type AlbumDetails, type ScanChoice, type ScanView } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import type { Photo, SavedCover } from "./draft";

export function requestMessage(error: unknown) {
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

export type Write = {
  action: "scan" | "confirm" | "retry";
  selected?: Candidate | (AlbumDetails & { musicbrainzId?: never });
  choice?: ScanChoice;
  signal: AbortSignal;
};

export async function writeScan(
  { action, selected, choice, signal }: Write,
  owner: string,
  photo: Photo | SavedCover | null,
  attempt?: ScanView | null,
  checking?: () => void,
) {
  const path = action === "scan" ? "" : `/${attempt?.id}/${action}`;
  const options: RequestInit = { method: "POST", signal };
  if (action === "confirm") {
    Object.assign(
      options,
      jsonBody(selected?.musicbrainzId ? { musicbrainzId: selected.musicbrainzId }
        : { details: selected, revision: attempt?.revision }),
    );
  } else {
    const headers = new Headers();
    if (action === "scan" && choice) {
      headers.set("X-Scan-Provider", choice.provider);
      headers.set("X-Expected-Billing-Mode", choice.expectedBillingMode);
    }
    if (action === "scan" || attempt?.retry === "image") {
      // Keep the file out of mutation variables.
      if (!photo?.blob || photo.expires <= Date.now())
        throw new ApiError("INVALID_IMAGE", "Select the cover again.");
      const form = new FormData();
      form.append("image", photo.blob, "cover.jpg");
      if (action === "scan" && photo.shop) form.append("shopId", photo.shop.id);
      if (action === "scan" && photo.capturedAt !== undefined)
        form.append("capturedAt", new Date(photo.capturedAt).toISOString());
      options.body = form;
      headers.set("Idempotency-Key", photo.key);
    }
    if (action === "retry" && attempt)
      headers.set("Idempotency-Key", attempt.revision);
    options.headers = headers;
  }
  const account = {
    "X-Expected-Account": owner,
    ...(photo && "version" in photo ? { "X-Saved-Cover": "1" } : {}),
  };
  const headers = new Headers(options.headers);
  new Headers(account).forEach((value, key) => headers.set(key, value));
  options.headers = headers;
  // A failed operation may still return a validated, recoverable scan.
  try {
    return await request("/api/scans" + path, scanView, options, true);
  } catch (error) {
    if (signal.aborted || !(error instanceof UnexpectedResponse) ||
        (error.status !== 408 && error.status !== 504)) throw error;
    // A gateway can replace the response after recognition has already finished.
    // Check the existing attempt once, without resending the photo or starting AI.
    const target = action === "scan" ? { key: photo?.key } : { id: attempt?.id };
    checking?.();
    const saved = await request("/api/scans/recover", scanView, {
      method: "POST", ...jsonBody({ status: error.status, target }), signal,
      headers: { ...account, "Content-Type": "application/json" },
    }).catch(() => null);
    if (!saved || saved.revision === attempt?.revision) throw error;
    return saved;
  }
}
