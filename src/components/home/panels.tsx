export type Panel = {
  photo: string;
  alt: string;
  title: [string, string];
  motto: string;
  summary: string;
  /** Opens with the button below the summary. */
  details: string[];
};

/** The five home page panels, in order [W2]. The text is the one from the owner's deck. */
export const PANELS: Panel[] = [
  {
    photo: 'development',
    alt: 'Folded cognac, green and yellow leather',
    title: ['Product', 'development'],
    motto: 'From concept to creation',
    summary:
      'We transform ideas into market-ready leather products through design development, material selection, sampling and technical expertise.',
    details: [
      'Ideas become successful products through the right combination of design, materials and technical expertise.',
      'We work with brands to translate creative direction, seasonal trends and design requirements into commercially viable leather products. From material selection and colour development to construction and detailing, every element is carefully considered.',
      'Through structured sampling, technical evaluation and continuous refinement, we help bring the original vision to life — ready for production.',
    ],
  },
  {
    photo: 'sourcing',
    alt: 'Tan leather handbag on a stone block',
    title: ['Strategic', 'sourcing'],
    motto: 'The right partners. The right opportunities.',
    summary:
      'We identify, evaluate and connect brands with carefully selected manufacturing partners aligned with their product, quality and commercial requirements.',
    details: [
      'Successful sourcing begins with understanding the product, the brand and its commercial objectives.',
      'We identify and evaluate manufacturing partners across India and Asia based on their capabilities, product specialisation, quality standards, capacity and commercial suitability.',
      "Rather than taking a one-size-fits-all approach, we build sourcing partnerships around each brand's specific needs, creating a reliable foundation for long-term collaboration.",
    ],
  },
  {
    photo: 'traceability',
    alt: 'Leather hides and cutting tools on a workbench',
    title: ['Sourcing', 'traceability'],
    motto: 'Visibility at every stage.',
    summary:
      'Digital tools, verified updates and structured reporting bring greater transparency to orders, production progress and delivery commitments.',
    details: [
      'Effective sourcing requires more than supplier communication. It requires reliable information, timely updates and informed decisions.',
      'Our technology-enabled approach brings order tracking, production milestones, delivery updates and quality documentation into a more connected sourcing experience.',
      'With structured reporting and verified supplier updates, brands gain greater visibility of their orders and can address potential delays or challenges earlier.',
    ],
  },
  {
    photo: 'production',
    alt: 'Brown leather jacket on a stand beside leather swatches',
    title: ['Production', 'excellence'],
    motto: 'Precision from sampling to shipment.',
    summary:
      'We coordinate production, monitor critical milestones and conduct quality inspections to help ensure products meet agreed specifications and timelines.',
    details: [
      'Strong production management turns approved products into consistent, quality-driven deliveries.',
      'We coordinate with manufacturing partners, monitor critical production milestones and follow up on key dependencies to maintain progress against agreed timelines.',
      'From sample evaluation and inline inspections to final quality checks before shipment, we focus on identifying issues early and ensuring products meet agreed specifications.',
    ],
  },
  {
    photo: 'responsible',
    alt: 'Measuring a brown leather loafer with a caliper',
    title: ['Responsible', 'sourcing'],
    motto: 'Better choices. Responsible progress.',
    summary:
      'We encourage responsible manufacturing through material innovation, supply-chain traceability, social compliance and considered sourcing decisions.',
    details: [
      'The future of leather sourcing depends on making informed choices across materials, manufacturing and supply chains.',
      'We encourage the exploration of innovative materials, lower-impact alternatives and manufacturing practices that support environmental and social responsibility.',
      'Through supplier evaluation, compliance awareness and greater supply-chain transparency, we help brands make more considered sourcing decisions.',
    ],
  },
];
