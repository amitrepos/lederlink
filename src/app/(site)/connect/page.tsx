import type { Metadata } from 'next';
import Link from 'next/link';
import { Photo } from '@/components/content/photo';

export const metadata: Metadata = {
  title: 'Lederlink Connect',
  description: 'Your orders and their real status, in one place.',
};

/** Phase 2 replaces the right side with the login form. */
export default function ConnectPage() {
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
        <h2 className="headline">Opening soon</h2>
        <p className="lead">
          Our clients and suppliers will log in here. Until then, we send you order updates
          personally.
        </p>
        <Link className="button" href="/contact">
          Contact us
        </Link>
      </section>
    </div>
  );
}
