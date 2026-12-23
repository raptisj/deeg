import type { NextConfig } from "next";
import { z } from "zod";

// Only the current private preview may opt in to cross-origin dev assets.
const previewHost = z.hostname().safeParse(process.env.CODEX_PREVIEW_HOST);
const allowPreview = process.env.NODE_ENV === "development" &&
  previewHost.success && process.env.BETTER_AUTH_URL === `https://${previewHost.data}`;

const config: NextConfig = {
  ...(allowPreview ? { allowedDevOrigins: [previewHost.data] } : {}),
  // Keep the repository's AGENTS.md under manual control.
  logging: { incomingRequests: false },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/sw.js", headers: [
        { key: "Cache-Control", value: "no-cache, must-revalidate" },
        { key: "Content-Security-Policy", value: "default-src 'self'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      { source: "/offline.html", headers: [
        { key: "X-Deeg-Shell", value: "public" },
        { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
      ] },
    ];
  },
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
