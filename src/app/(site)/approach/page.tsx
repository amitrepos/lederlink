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
        Every engagement begins with understanding the brand, product requirements, quality
        expectations and commercial objectives. We then develop a structured sourcing and execution
        plan.
      </Hero>
      <div className="wrap stack">
        <p className="lead">
          We coordinate the journey from initial brief and product development through sampling,
          supplier alignment, production monitoring and shipment. Clear responsibilities and defined
          milestones keep every stage connected.
        </p>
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
              Quality checkpoints, documented inspections and regular progress updates support
              transparent execution. We work as an extension of the client&apos;s team, addressing
              challenges proactively and keeping decisions aligned throughout the process.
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
