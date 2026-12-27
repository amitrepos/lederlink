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
    'Handbags, small accessories and lifestyle products. We look after design, construction, detailing and quality.',
  ],
  [
    'Footwear',
    'Leather shoes and boots, with attention to materials, construction, comfort and finish.',
  ],
  [
    'Leather garments',
    'Jackets and contemporary leather apparel, with a focus on fit, construction and finish.',
  ],
  [
    'Materials',
    'Leather, linings, hardware, trims and components, chosen for quality, performance and price.',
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
