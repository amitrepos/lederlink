import Link from 'next/link';

export function ContactBand() {
  return (
    <section className="green-band">
      <div className="wrap two">
        <h2 className="headline">Tell us what you want to make.</h2>
        <div className="stack">
          <p className="lead">
            More than 20 years of experience in material sourcing. Write to us by email or WhatsApp
            and we will take it from there.
          </p>
          <Link className="button light" href="/contact">
            Contact us
          </Link>
        </div>
      </div>
    </section>
  );
}
