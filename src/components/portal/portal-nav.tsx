'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function PortalNav({ pages }: { pages: { href: string; name: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Portal">
      {pages.map(({ href, name }) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
