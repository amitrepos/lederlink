import type { Metadata } from 'next';
import { ContactBand } from '@/components/content/contact-band';
import { Hero } from '@/components/content/hero';
import { SampleReport } from '@/components/content/sample-report';

export const metadata: Metadata = {
  title: 'About us',
  description:
    'A partner in Berlin with people on the ground in Asia, for European leather brands.',
};

export default function AboutPage() {
  return (
    <>
      <Hero
        title="European eyes, on the ground in Asia."
        photo="production"
        alt="Brown leather jacket on a stand beside leather swatches"
      >
        Lederlink is a leather products sourcing consultancy connecting European brands with global
        product and manufacturing expertise.
      </Hero>
      <div className="wrap pairs">
        <section>
          <h2>Our experience</h2>
          <p>
            We bring together industry knowledge, commercial understanding and a practical approach
            to sourcing. More than 20 years of experience in material sourcing.
          </p>
        </section>
        <section>
          <h2>Where we are</h2>
          <p>
            With a European perspective and connections across India and Asia, we bridge brand
            expectations with international manufacturing capabilities. Our approach combines local
            market understanding with an understanding of European quality and business
            requirements. You reach us in Berlin.
          </p>
        </section>
        <section>
          <h2>How we work with you</h2>
          <p>
            We work as an independent sourcing partner, supporting brands across product
            development, supplier coordination, production and quality. Our leadership is grounded
            in hands-on experience across leather materials, product development and international
            sourcing.
          </p>
        </section>
        <section>
          <h2>Why Lederlink</h2>
          <p>
            Delays hurt most when you learn about them late. We built our service around telling you
            the real status, early.
          </p>
        </section>
      </div>
      <section className="sage-band">
        <div className="wrap two">
          <SampleReport />
          <div className="stack">
            <h2 className="headline">What you can count on</h2>
            <ul className="points">
              <li>
                <h3>A partner in Berlin, people in Asia</h3>
                <p>
                  You talk to someone in your time zone who knows European expectations. Our people
                  in India and across Asia visit the factories.
                </p>
              </li>
              <li>
                <h3>Fresh ideas each season</h3>
                <p>
                  We research trends and colours every season and combine them with your mood
                  boards.
                </p>
              </li>
              <li>
                <h3>A report with every sample</h3>
                <p>
                  Each sample is inspected before it leaves the factory, so it is fit for purpose
                  when it reaches you.
                </p>
              </li>
            </ul>
          </div>
        </div>
      </section>
      <ContactBand />
    </>
  );
}
