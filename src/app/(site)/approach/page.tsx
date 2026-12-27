import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactBand } from '@/components/content/contact-band';
import { Hero } from '@/components/content/hero';

export const metadata: Metadata = {
  title: 'Our approach',
  description:
    'One plan from brief to delivery, with a date and a responsible person for each step.',
};

const STEPS = [
  ['Brief', 'We learn your product, quality level, price and launch date.'],
  ['Match', 'We propose the supplier that fits.'],
  ['Develop', 'Materials, samples and approval, with a report for each sample.'],
  ['Produce', 'Milestones tracked and verified in Lederlink Connect.'],
  ['Inspect', 'Inline and final checks, with reports.'],
  ['Deliver', 'Shipped with documents, on the agreed date.'],
];

export default function ApproachPage() {
  return (
    <>
      <Hero
        title="One plan, from brief to delivery."
        photo="responsible"
        alt="Measuring a brown leather loafer with a caliper"
      >
        Every order follows the same clear steps, with a date and a responsible person for each.
      </Hero>
      <div className="wrap">
        <ol className="steps">
          {STEPS.map(([name, text]) => (
            <li key={name}>
              <h2>{name}</h2>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
      <section className="sage-band">
        <div className="wrap two">
          <h2 className="headline">You always know where your order stands.</h2>
          <div className="stack">
            <p className="lead">
              Suppliers report progress, our staff verify it, and you see it in your own dashboard.
            </p>
            <Link className="button" href="/connect">
              About Lederlink Connect
            </Link>
          </div>
        </div>
      </section>
      <ContactBand />
    </>
  );
}
