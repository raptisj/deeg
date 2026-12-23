import "server-only";
import { z } from "zod";
import { LogSnag } from "@logsnag/node";
import type { Provider } from "../lib/ai-settings";
import type { LibraryStatus } from "../lib/discovery";

type ScanProvider = Provider | "unknown";
type Events = {
  "User registered": { method: "google" | "email" };
  "AI provider changed": { provider: Provider };
  "Personal API key updated": {
    provider: Provider;
    action: "added" | "replaced" | "removed";
  };
  "Scan started": {
    provider: ScanProvider;
    billing: "hosted" | "byok" | "unknown";
    shop: boolean;
  };
  "Scan completed": {
    provider: ScanProvider;
    method: "automatic" | "suggestion" | "manual" | "unknown";
    shop: boolean;
  };
  "Scan needs confirmation": {
    reason: "ambiguous" | "no_match" | "unclear_cover" | "unrelated";
  };
  "Scan failed": {
    stage: "recognition" | "musicbrainz_search" | "verification" | "recovery";
    error: string;
    provider: ScanProvider;
  };
  "Scan retried": { type: "metadata" | "image" };
  "Album saved": { status: LibraryStatus };
  "Library status changed": { status: LibraryStatus };
  "Album removed": undefined;
  "Related album opened": undefined;
};

const channels = {
  "User registered": "users",
  "AI provider changed": "users",
  "Personal API key updated": "users",
  "Scan started": "scans",
  "Scan completed": "scans",
  "Scan needs confirmation": "scans",
  "Scan failed": "scans",
  "Scan retried": "scans",
  "Album saved": "actions",
  "Library status changed": "actions",
  "Album removed": "actions",
  "Related album opened": "actions",
} satisfies Record<keyof Events, string>;

let client: LogSnag | undefined;

function analyticsConfig() {
  const token = process.env.LOGSNAG_TOKEN?.trim();
  const project = process.env.LOGSNAG_PROJECT?.trim();
  if (process.env.NODE_ENV === "production" && token && project)
    return { token, project };
}

export function analyticsEnabled() {
  return !!analyticsConfig();
}

// Only pass explicit categories. Never forward a request, session, or database row.
export type AnalyticsOwner = { id: string; email?: string };

const accountEmail = z.email();

function excluded(email: string | undefined) {
  const list = process.env.ANALYTICS_EXCLUDED_EMAILS;
  if (!list) return false;
  const addresses = list.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  if (!addresses.length) return false;

  // Never deliver an event if we cannot check the account against the list.
  const address = typeof email === "string" ? email.trim().toLowerCase() : "";
  return !accountEmail.safeParse(address).success || addresses.includes(address);
}

export function track<E extends keyof Events>(
  { id: userId, email }: AnalyticsOwner,
  event: E,
  ...[tags]: Events[E] extends undefined ? [] : [Events[E]]
) {
  const config = analyticsConfig();
  if (!config || !userId?.trim() || excluded(email)) return;

  // Best effort on the long-running Node server. Keep delivery off the request path.
  void (async () => {
    client ??= new LogSnag(config);
    await client.track({
      channel: channels[event],
      event,
      user_id: userId,
      tags,
      notify: false,
    });
  })().catch(() => {
    // SDK errors can include the response body. Never log them or affect the action.
  });
}
