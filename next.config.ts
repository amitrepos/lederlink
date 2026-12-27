import type { NextConfig } from 'next';

const config: NextConfig = {
  // Our own instructions for Claude are in CLAUDE.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  reactStrictMode: true,
};

export default config;
