import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo, Wordmark } from '@/components/site/logo';
import { Menu } from '@/components/site/menu';
import { LEGAL_PAGES } from '@/components/site/navigation';
import { loadConfig } from '@/config';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="site-header">
        <Logo />
        <div>
          <Link href="/connect">Client login</Link>
          <Menu />
        </div>
      </header>
      <main id="content">{children}</main>
      <footer className="site-footer">
        <Wordmark />
        <nav aria-label="Footer">
          <Link href="/contact">Contact</Link>
          {LEGAL_PAGES.map(({ href, name }) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
        <small>{loadConfig().COMPANY_NAME}</small>
      </footer>
    </>
  );
}
