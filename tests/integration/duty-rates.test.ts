import { eq, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import EconomicsPage from '@/app/(site)/economics/page';
import { COUNTRIES } from '@/domain/landed-cost';
import { connect, database } from '@/server/db/client';
import { dutyRates, simProducts } from '@/server/db/schema';
import { listSimProducts } from '@/server/duty-rates';
import { TEST_DATABASE_URL } from './database';

const connection = connect(TEST_DATABASE_URL);
const { db } = connection;

beforeEach(() => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
});
afterAll(async () => {
  await connection.close();
  await database(TEST_DATABASE_URL).close();
});

/** Runs a test and then undoes its changes. */
async function undone(test: (inside: typeof connection) => Promise<void>) {
  const done = new Error('undo');
  await db
    .transaction(async (tx) => {
      await test({ ...connection, db: tx as unknown as typeof db });
      throw done;
    })
    .catch((error) => {
      if (error !== done) throw error;
    });
}

describe('duty rates', () => {
  it('match what was read in TARIC on 27 December 2026 [S1, S2, S5]', async () => {
    const products = await listSimProducts();
    const table = products.map(({ name, customsCode, rates }) => [
      name,
      customsCode,
      ...rates.map(({ rateToday, rateWithDeal }) => `${rateToday}/${rateWithDeal}`),
    ]);
    // Order: India, China, Vietnam, Bangladesh, Pakistan. Today / with deal.
    expect(table).toEqual([
      ['Leather shoes', '6403999600', '4.5/0', '8/8', '0/0', '0/0', '0/0'],
      ['Leather handbag', '4202210000', '0/0', '3/3', '0/0', '0/0', '0/0'],
      ['Leather wallet', '4202310000', '0/0', '3/3', '0/0', '0/0', '0/0'],
      ['Leather jacket', '4203100000', '0/0', '4/4', '0/0', '0/0', '0/0'],
    ]);
  });

  it('link to TARIC for the right product and country [S6]', async () => {
    const codes = { India: 'IN', China: 'CN', Vietnam: 'VN', Bangladesh: 'BD', Pakistan: 'PK' };
    for (const { customsCode, rates } of await listSimProducts()) {
      expect(rates.map(({ country }) => country)).toEqual(COUNTRIES);
      for (const { country, sources, reason, checkedOn } of rates) {
        const url = new URL(sources[0]!.url);
        expect(url.hostname).toBe('ec.europa.eu');
        expect(url.searchParams.get('Taric')).toBe(customsCode);
        expect(url.searchParams.get('Area')).toBe(codes[country]);
        expect(reason).not.toBe('');
        expect(checkedOn).toBe('2026-12-27');
      }
    }
  });

  it('India links to the agreement behind the rate with the deal [S6]', async () => {
    for (const { rates } of await listSimProducts()) {
      const india = rates.find(({ country }) => country === 'India')!;
      expect(india.sources.map(({ name }) => name)).toContain('EU-India agreement (press)');
      expect(india.sources.every(({ url }) => url.startsWith('https://'))).toBe(true);
    }
  });

  it('belong to a product that exists', () =>
    undone(async (inside) => {
      const [link] = getTableConfig(dutyRates).foreignKeys;
      expect(link!.reference().foreignTable).toBe(simProducts);
      await expect(
        inside.db.execute(sql`update duty_rates set sim_product_id = 999`),
      ).rejects.toThrow();
    }));

  it('a missing rate is an error, never 0%', () =>
    undone(async (inside) => {
      await inside.db.delete(dutyRates).where(eq(dutyRates.country, 'China'));
      await expect(listSimProducts(inside)).rejects.toThrow(
        'No duty rate for Leather shoes from China',
      );
    }));

  it.each([
    ['above 100%', sql`update duty_rates set rate_today = 101`],
    ['below 0%', sql`update duty_rates set rate_today = -1`],
    ['above 100% with the deal', sql`update duty_rates set rate_with_deal = 101`],
    [
      'for an unknown country',
      sql`update duty_rates set country = 'Atlantis' where country = 'India'`,
    ],
    [
      'a second time for a country',
      sql`update duty_rates set country = 'India' where country = 'China'`,
    ],
    ['with a wrong customs code', sql`update sim_products set customs_code = '6403'`],
    ['with a negative price', sql`update sim_products set default_price = -1`],
    ['with negative freight', sql`update sim_products set default_freight = -1`],
  ])('the database refuses a rate %s', (_, change) =>
    undone(async (inside) => {
      await expect(inside.db.execute(change)).rejects.toThrow();
    }),
  );
});

describe('economics page', () => {
  it('shows the simulator and what is left out [S8]', async () => {
    const html = renderToStaticMarkup(await EconomicsPage());
    expect(html).toContain('India lands €1.20 per unit below China');
    for (const missing of ['Import VAT', 'customs handling', 'anti-dumping'])
      expect(html).toContain(missing);
  });

  it('fails clearly without products', async () => {
    const original = await db.select().from(dutyRates);
    const products = await db.select().from(simProducts);
    await db.delete(dutyRates);
    await db.delete(simProducts);
    try {
      await expect(EconomicsPage()).rejects.toThrow('The simulator has no products');
    } finally {
      await db.insert(simProducts).overridingSystemValue().values(products);
      await db.insert(dutyRates).overridingSystemValue().values(original);
    }
  });
});
