import type { NextConfig } from 'next';

const config: NextConfig = {
  // Our own instructions for Claude are in CLAUDE.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  reactStrictMode: true,
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        // The content security policy is in src/proxy.ts.
      ],
    },
  ],
};

export default config;
