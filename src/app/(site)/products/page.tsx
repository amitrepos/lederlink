import type { Metadata } from 'next';
import { ContactBand } from '@/components/content/contact-band';
import { Hero } from '@/components/content/hero';

export const metadata: Metadata = {
  title: 'Products',
  description:
    'Leather goods, footwear, garments and materials, developed and sourced for European brands.',
};

const GROUPS = [
  [
    'Leather goods',
    'From handbags and small leather accessories to contemporary lifestyle products, we support the development and sourcing of diverse leather goods. Our focus spans design interpretation, material selection, construction, detailing and product quality.',
  ],
  [
    'Footwear',
    "We support leather footwear development and sourcing, considering materials, components, construction techniques, comfort, finishing and manufacturing capabilities to meet each brand's product and quality expectations.",
  ],
  [
    'Leather garments',
    'From leather jackets to contemporary leather apparel, we coordinate material selection, product development and manufacturing requirements, with careful attention to fit, construction, finishing and craftsmanship.',
  ],
  [
    'Materials',
    'The foundation of every great leather product begins with the right materials. We support sourcing of leather, linings, hardware, trims and components, with attention to quality, performance, finish, specifications and commercial suitability.',
  ],
];

export default function ProductsPage() {
  return (
    <>
      <Hero
        title="Leather products, and everything they are made of."
        photo="sourcing"
        alt="Tan leather handbag on a stone block"
      >
        We develop and source four product groups for European brands.
      </Hero>
      <div className="wrap pairs">
        {GROUPS.map(([name, text]) => (
          <section key={name}>
            <h2>{name}</h2>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <ContactBand />
    </>
  );
}
