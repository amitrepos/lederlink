import type { Metadata } from 'next';
import { DM_Sans, Inter_Tight } from 'next/font/google';
import type { ReactNode } from 'react';
import { loadConfig } from '@/config';
import './globals.css';

// Pages are built per request, so settings are read from .env and never baked in [W6].
export const dynamic = 'force-dynamic';

// Next.js downloads the fonts once at build time and serves them from our own server.
const text = DM_Sans({ subsets: ['latin'], variable: '--font-text' });
const display = Inter_Tight({ subsets: ['latin'], variable: '--font-display' });

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(loadConfig().SITE_URL),
    title: {
      default: 'Lederlink | Leather sourcing for European brands',
      template: '%s | Lederlink',
    },
    description:
      'Lederlink connects European brands with leather manufacturers in India and across Asia, with verified progress on every order.',
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
