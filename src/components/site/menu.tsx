'use client';

import Link from 'next/link';
import { Dialog, useDialog } from './dialog';
import { Icon } from './icons';
import { Wordmark } from './logo';
import { LEGAL_PAGES, PAGES } from './navigation';

export function Menu() {
  const dialog = useDialog();
  return (
    <>
      <button
        className="burger"
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <i />
        <i />
      </button>
      <Dialog dialog={dialog} label="Menu" className="menu">
        <Wordmark />
        <nav aria-label="Main">
          {PAGES.map(({ href, name }) => (
            <Link key={href} href={href}>
              {name}
              <Icon name="open" />
            </Link>
          ))}
        </nav>
        <nav aria-label="Legal" className="legal-links">
          {LEGAL_PAGES.map(({ href, name }) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
      </Dialog>
    </>
  );
}
