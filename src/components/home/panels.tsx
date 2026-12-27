export type Panel = {
  photo: string;
  alt: string;
  title: [string, string];
  motto: string;
  summary: string;
  promise: string;
  detail: string;
  points: string[];
};

/** The five home page panels, in order [W2]. */
export const PANELS: Panel[] = [
  {
    photo: 'development',
    alt: 'Folded cognac, green and yellow leather',
    title: ['Product', 'development'],
    motto: 'From concept to creation',
    summary:
      'We turn ideas into market-ready leather products, from design and materials to approved samples.',
    promise: 'Your idea, ready for production',
    detail:
      'We translate your creative direction into products that can be made well and sold at the right price.',
    points: [
      'Seasonal research based on fashion and colour forecasts',
      'Material proposals built from your mood boards',
      'Structured sampling, tested and refined until approved',
    ],
  },
  {
    photo: 'sourcing',
    alt: 'Tan leather handbag on a stone block',
    title: ['Strategic', 'sourcing'],
    motto: 'The right partner for each brand',
    summary: 'We select manufacturers that fit your product, quality level and order size.',
    promise: 'Not every supplier suits every brand',
    detail: 'We know a wide network of factories and propose only the ones that suit your order.',
    points: [
      'Matched on skill, capacity, quality and price',
      'A focused proposal, not a long list',
      'Relationships built to last beyond one season',
    ],
  },
  {
    photo: 'traceability',
    alt: 'Leather hides and cutting tools on a workbench',
    title: ['Sourcing', 'traceability'],
    motto: 'Visibility at every stage',
    summary:
      'See where each order stands, with every update checked by our team before it reaches you.',
    promise: 'Know early, act early',
    detail:
      'When something slips, you hear about it while there is still time to protect your launch.',
    points: [
      'Suppliers report progress at each milestone',
      'Lederlink staff verify every update',
      'You see the status, dates and reports in one place',
    ],
  },
  {
    photo: 'production',
    alt: 'Brown leather jacket on a stand beside leather swatches',
    title: ['Production', 'excellence'],
    motto: 'Precision from sampling to shipment',
    summary: 'We follow production on site and inspect quality before anything leaves the factory.',
    promise: 'Checked before it ships',
    detail: 'We keep each order moving against agreed dates and specifications.',
    points: [
      'Inline inspections while there is time to correct',
      'Final inspection before shipment',
      'A report with every sample and every order',
    ],
  },
  {
    photo: 'responsible',
    alt: 'Measuring a brown leather loafer with a caliper',
    title: ['Responsible', 'sourcing'],
    motto: 'Better choices, clear origins',
    summary:
      'We help you choose better materials and factories that meet social and environmental standards.',
    promise: 'Considered from the start',
    detail:
      'Good decisions on materials and factories are easiest at the beginning, so that is where we raise them.',
    points: [
      'Lower-impact and alternative materials',
      'Supplier evaluation on social compliance',
      'Traceable materials and supply chains',
    ],
  },
];
