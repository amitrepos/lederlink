import Link from 'next/link';

export function Wordmark() {
  return (
    <b className="wordmark">
      LEDERLINK<i>.</i>
    </b>
  );
}

export function Logo() {
  return (
    <Link className="logo" href="/">
      <Wordmark />
      <span>Leather products sourcing consultancy</span>
    </Link>
  );
}
