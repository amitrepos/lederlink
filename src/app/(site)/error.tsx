'use client';

/** Shown when a page cannot load, for example while the database restarts. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap stack">
      <h1 className="headline">This page could not load</h1>
      <p className="lead">Please try again in a minute. If it keeps happening, write to us.</p>
      <button className="button" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
