/** The countries we compare, in the order we show them [S1]. */
export const COUNTRIES = ['India', 'China', 'Vietnam', 'Bangladesh', 'Pakistan'] as const;
export type Country = (typeof COUNTRIES)[number];

export type Costs = { country: Country; production: number; freight: number; dutyPercent: number };
export type LandedCost = Costs & { duty: number; total: number };

/** Money is counted in whole cents, because fractions of euros give rounding errors. */
export const toCents = (euros: number) => Math.round(euros * 100);

// Duty has at most two decimals, so hundredths of a percent are whole numbers.
const dutyOn = (cents: number, percent: number) =>
  Math.round((cents * Math.round(percent * 100)) / 10_000);

/** Landed cost of one unit in cents. Duty is charged on production plus freight [S3]. */
export function landedCost(costs: Costs): LandedCost {
  const value = costs.production + costs.freight;
  const duty = dutyOn(value, costs.dutyPercent);
  return { ...costs, duty, total: value + duty };
}

/**
 * For a whole order, duty is rounded once and not per unit, so it can differ from
 * the unit price times the quantity by up to a cent per unit.
 */
export function orderTotal(costs: Costs, quantity: number): number {
  const value = (costs.production + costs.freight) * quantity;
  return value + dutyOn(value, costs.dutyPercent);
}

export type Comparison = {
  /** How much India is below China, in cents. Negative when India costs more. */
  perUnit: number;
  perOrder: number;
  sameAsIndia: Country[];
  belowIndia: Country[];
};

export function compareWithIndia(rows: LandedCost[], quantity: number): Comparison {
  const find = (country: Country) => {
    const row = rows.find((item) => item.country === country);
    if (!row) throw new Error(`No costs for ${country}`);
    return row;
  };
  const india = find('India');
  const china = find('China');
  const others = rows.filter((row) => row !== india && row !== china);
  return {
    perUnit: china.total - india.total,
    perOrder: orderTotal(china, quantity) - orderTotal(india, quantity),
    sameAsIndia: others.filter((row) => row.total === india.total).map((row) => row.country),
    belowIndia: others.filter((row) => row.total < india.total).map((row) => row.country),
  };
}
