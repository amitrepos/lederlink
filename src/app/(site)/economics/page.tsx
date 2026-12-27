import type { Metadata } from 'next';
import { Simulator } from '@/components/economics/simulator';
import { listSimProducts } from '@/server/duty-rates';
import { dealNews } from '@/server/setup';

export const metadata: Metadata = {
  title: 'Sourcing economics',
  description:
    'Compare the landed cost of leather products from India, China, Vietnam, Bangladesh and Pakistan.',
};

export default async function EconomicsPage() {
  const [[first, ...others], news] = await Promise.all([listSimProducts(), dealNews()]);
  if (!first) throw new Error('The simulator has no products');
  return (
    <>
      <div className="wrap stack">
        <h1 className="headline">What does it cost, landed in Europe?</h1>
        <p className="lead">
          Explore material price movements, sourcing cost structures and country-level cost
          comparisons. Our Landed Cost Simulator helps evaluate potential sourcing scenarios and
          applicable trade advantages.
        </p>
        <p>
          Keep the production cost the same and see how trade agreements change the landed cost, or
          enter your own costs per country.
        </p>
        <Simulator products={[first, ...others]} />
        <p className="note">
          Indicative only. Landed cost here is production cost, freight, insurance and import duty.
          Import VAT, customs handling and anti-dumping measures are not included. The preferential
          rates apply only when the goods meet the rules of origin. {news}
        </p>
      </div>
      <section className="sage-band">
        <div className="wrap pairs">
          <section>
            <h2>Trade and market insight</h2>
            <p>
              Understand changing global sourcing markets, industry developments, trade regulations,
              tariffs and free trade agreements. We bring relevant commercial information together
              to help brands assess sourcing opportunities.
            </p>
          </section>
          <section>
            <h2>Better value, same vision</h2>
            <p>
              We identify opportunities to improve product value through material alternatives,
              construction reviews and commercial evaluation. The objective is to balance cost,
              quality and product requirements without compromising the brand&apos;s vision.
            </p>
          </section>
        </div>
      </section>
    </>
  );
}
