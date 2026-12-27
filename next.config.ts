import type { NextConfig } from 'next';

const config: NextConfig = {
  // Our own instructions for Claude are in CLAUDE.md.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Three photos of 10 MB, plus the other fields. See src/domain/files.ts.
    proxyClientMaxBodySize: '32mb',
    serverActions: { bodySizeLimit: '32mb' },
  },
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
