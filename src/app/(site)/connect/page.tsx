import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { logInAction } from '@/app/actions';
import { Photo } from '@/components/content/photo';
import { ActionForm } from '@/components/portal/action-form';
import { MAX_PASSWORD } from '@/domain/form';
import { currentUser } from '@/server/session';

export const metadata: Metadata = {
  title: 'Lederlink Connect',
  description: 'Your orders and their real status, in one place.',
};

type Props = { searchParams: Promise<{ saved?: string }> };

export default async function ConnectPage({ searchParams }: Props) {
  if (await currentUser()) redirect('/portal');
  const { saved } = await searchParams;
  return (
    <div className="connect">
      <section className="connect-intro">
        <Photo name="traceability" alt="" sizes="(max-width: 860px) 100vw, 50vw" />
        <div>
          <h1 className="headline">Lederlink Connect</h1>
          <p className="lead">Your orders and their real status, in one place.</p>
          <ul>
            <li>Order tracking</li>
            <li>Production progress</li>
            <li>Quality and inspection reports</li>
            <li>Documents and shipments</li>
          </ul>
        </div>
      </section>
      <section className="connect-login stack">
        <h2 className="headline">Log in</h2>
        {saved && <p className="done">Your password is saved. Log in with it now.</p>}
        <ActionForm action={logInAction} button="Log in">
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required maxLength={200} />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={MAX_PASSWORD}
            />
          </label>
        </ActionForm>
        <p className="note">
          Forgot your password, or no account yet? <Link href="/contact">Contact us</Link> and we
          send you a personal link.
        </p>
      </section>
    </div>
  );
}
