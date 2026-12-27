import { describe, expect, it } from 'vitest';
import {
  compareWithIndia,
  COUNTRIES,
  type Country,
  landedCost,
  orderTotal,
  toCents,
} from '@/domain/landed-cost';

const costs = (country: Country, production: number, freight: number, dutyPercent: number) => ({
  country,
  production,
  freight,
  dutyPercent,
});

describe('landed cost [S3]', () => {
  // Worked out by hand: (production + freight) x duty, rounded to a cent.
  it.each([
    ['shoes from China', 3200, 220, 8, 274],
    ['shoes from India', 3200, 220, 4.5, 154],
    ['handbag from China', 4500, 250, 3, 143],
    ['wallet from China', 1400, 60, 3, 44],
    ['jacket from China', 9500, 400, 4, 396],
    ['duty with two decimals', 10000, 0, 1.15, 115],
    ['no duty', 3200, 220, 0, 0],
    ['nothing at all', 0, 0, 8, 0],
  ])('%s', (_, production, freight, percent, duty) => {
    const input = costs('China', production, freight, percent);
    expect(landedCost(input)).toEqual({ ...input, duty, total: production + freight + duty });
  });

  it('turns euros into whole cents', () => {
    expect([toCents(2.2), toCents(19.99), toCents(1.005), toCents(0)]).toEqual([220, 1999, 100, 0]);
  });

  it('rounds the duty of an order once, not per unit', () => {
    // One unit: 142.5 cents, rounded to 143. A thousand units: exactly 142,500.
    expect(orderTotal(costs('China', 4500, 250, 3), 1000)).toBe(4_750_000 + 142_500);
  });
});

describe('comparison with India [S1]', () => {
  const rows = (duty: Partial<Record<Country, number>>) =>
    COUNTRIES.map((country) => landedCost(costs(country, 3200, 220, duty[country] ?? 0)));

  it('today, shoes: India is below China but above the others', () => {
    expect(compareWithIndia(rows({ India: 4.5, China: 8 }), 1000)).toEqual({
      perUnit: 120,
      perOrder: 119_700,
      sameAsIndia: [],
      belowIndia: ['Vietnam', 'Bangladesh', 'Pakistan'],
    });
  });

  it('with the deal, shoes: India is level with the others', () => {
    expect(compareWithIndia(rows({ China: 8 }), 1)).toEqual({
      perUnit: 274,
      perOrder: 274,
      sameAsIndia: ['Vietnam', 'Bangladesh', 'Pakistan'],
      belowIndia: [],
    });
  });

  it('is negative when India costs more, and leaves out dearer countries', () => {
    const result = compareWithIndia(rows({ India: 5, Vietnam: 6, Pakistan: 5 }), 1);
    expect(result).toEqual({
      perUnit: -171,
      perOrder: -171,
      sameAsIndia: ['Pakistan'],
      belowIndia: ['Bangladesh'],
    });
  });

  it('refuses to compare without India or China', () => {
    expect(() => compareWithIndia(rows({}).slice(1), 1)).toThrow('No costs for India');
    expect(() => compareWithIndia(rows({}).slice(0, 1), 1)).toThrow('No costs for China');
  });
});
