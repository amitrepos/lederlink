/** The list a new product type starts with [O6]. The day counts from the start date of an order. */
export const STARTING_STAGES = [
  { name: 'Order confirmed', plannedDay: 0 },
  { name: 'Sample approved', plannedDay: 18 },
  { name: 'Materials in', plannedDay: 35 },
  { name: 'Cutting', plannedDay: 45 },
  { name: 'Stitching', plannedDay: 60 },
  { name: 'Finishing', plannedDay: 72 },
  { name: 'Final inspection', plannedDay: 80 },
  { name: 'Shipped', plannedDay: 86 },
];
