import type { Metadata } from 'next';
import { Simulator } from '@/components/economics/simulator';
import { listSimProducts } from '@/server/duty-rates';

export const metadata: Metadata = {
  title: 'Sourcing economics',
  description:
    'Compare the landed cost of leather products from India, China, Vietnam, Bangladesh and Pakistan.',
};

export default async function EconomicsPage() {
  const [first, ...others] = await listSimProducts();
  if (!first) throw new Error('The simulator has no products');
  return (
    <>
      <div className="wrap stack">
        <h1 className="headline">What does it cost, landed in Europe?</h1>
        <p className="lead">
          Keep the production cost the same and see how trade agreements change the landed cost, or
          enter your own costs per country.
        </p>
        <Simulator products={[first, ...others]} />
        <p className="note">
          Indicative only. Landed cost here is production cost, freight, insurance and import duty.
          Import VAT, customs handling and anti-dumping measures are not included. The preferential
          rates apply only when the goods meet the rules of origin. The EU-India agreement was
          signed on 16 December 2026 and is not in force yet. Press reports expect it to apply
          provisionally from summer 2027.
        </p>
      </div>
      <section className="sage-band">
        <div className="wrap pairs">
          <section>
            <h2>Trade and market insight</h2>
            <p>
              We follow tariffs, trade agreements and regulations, and tell you what they mean for
              your next order.
            </p>
          </section>
          <section>
            <h2>Better value, same vision</h2>
            <p>
              We review materials and construction to improve cost without losing what makes the
              product yours.
            </p>
          </section>
        </div>
      </section>
    </>
  );
}
