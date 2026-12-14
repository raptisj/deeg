import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep the repository's AGENTS.md under manual control.
  logging: { incomingRequests: false },
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }];
  },
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
