import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { logOutAction } from '@/app/actions';
import { PortalNav } from '@/components/portal/portal-nav';
import { Wordmark } from '@/components/site/logo';
import { may } from '@/domain/access';
import { requireUser } from '@/server/session';

export const metadata: Metadata = { robots: { index: false } };

const PAGES = [
  { href: '/portal/orders', name: 'Orders', action: 'seeOrders' },
  { href: '/portal/updates', name: 'Updates to check', action: 'verifyUpdates' },
  { href: '/portal/import', name: 'Import', action: 'importOrders' },
  { href: '/portal/report', name: 'Status report', action: 'seeBrandReport' },
  { href: '/portal/attention', name: 'Needs attention', action: 'seeInternalReport' },
  { href: '/portal/users', name: 'Users', action: 'manageUsers' },
  { href: '/portal/companies', name: 'Brands and suppliers', action: 'manageCompanies' },
  { href: '/portal/stages', name: 'Stages', action: 'changeSetup' },
  { href: '/portal/rates', name: 'Duty rates', action: 'changeSetup' },
  { href: '/portal/history', name: 'Activity', action: 'seeHistory' },
] as const;

/** Shows only what the user may open. Each page still checks access itself. */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const pages = PAGES.filter(({ action }) => may(user.userType, action));
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="portal-bar">
        <Wordmark />
        <PortalNav pages={pages.map(({ href, name }) => ({ href, name }))} />
        <form action={logOutAction}>
          <span>{user.name}</span>
          <button>Log out</button>
        </form>
      </header>
      <main id="content" className="portal">
        {children}
      </main>
    </>
  );
}
