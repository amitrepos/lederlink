import { asc } from 'drizzle-orm';
import { loadConfig } from '@/config';
import { COUNTRIES, type Country } from '@/domain/landed-cost';
import { type Connection, database } from './db/client';
import { dutyRates, simProducts, type Source } from './db/schema';

export type DutyRate = {
  id: number;
  country: Country;
  rateToday: number;
  rateWithDeal: number;
  reason: string;
  sources: Source[];
  checkedOn: string | null;
};

export type SimProduct = {
  id: number;
  name: string;
  customsCode: string;
  defaultPrice: number;
  defaultFreight: number;
  rates: DutyRate[];
};

/** Public data: products for the simulator with one rate per country [S1, S2, S6]. */
export async function listSimProducts(
  { db }: Connection = database(loadConfig().DATABASE_URL),
): Promise<SimProduct[]> {
  const [products, rates] = await Promise.all([
    db.select().from(simProducts).orderBy(asc(simProducts.position)),
    db.select().from(dutyRates),
  ]);
  return products.map(({ id, name, customsCode, defaultPrice, defaultFreight }) => ({
    id,
    name,
    customsCode,
    defaultPrice,
    defaultFreight,
    rates: COUNTRIES.map((country) => {
      const rate = rates.find((item) => item.simProductId === id && item.country === country);
      // Showing 0% for a missing rate would be wrong, so this stops the page.
      if (!rate) throw new Error(`No duty rate for ${name} from ${country}`);
      const { id: rateId, rateToday, rateWithDeal, reason, sources, checkedOn } = rate;
      return { id: rateId, country, rateToday, rateWithDeal, reason, sources, checkedOn };
    }),
  }));
}
