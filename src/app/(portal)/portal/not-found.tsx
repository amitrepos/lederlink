import Link from 'next/link';

export default function PortalNotFound() {
  return (
    <>
      <h1>Not found</h1>
      <p className="sub">This page does not exist, or you do not have access to it.</p>
      <Link className="button" href="/portal/orders">
        All orders
      </Link>
    </>
  );
}
