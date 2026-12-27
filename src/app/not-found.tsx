import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="wrap stack">
      <h1 className="headline">This page does not exist</h1>
      <p className="lead">The address may be wrong, or the page has moved.</p>
      <Link className="button" href="/">
        Go to the home page
      </Link>
    </main>
  );
}
