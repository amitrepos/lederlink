import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Pages are built per request, so settings are read from .env and never baked in [W6].
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Lederlink',
  description: 'Leather products sourcing consultancy',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
