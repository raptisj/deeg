import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep the repository's AGENTS.md under manual control.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
