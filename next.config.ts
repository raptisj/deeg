import type { NextConfig } from "next";

const config: NextConfig = {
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
