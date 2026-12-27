import { asc, desc, eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import RatesPage from '@/app/(portal)/portal/rates/page';
import StagesPage from '@/app/(portal)/portal/stages/page';
import EconomicsPage from '@/app/(site)/economics/page';
import {
  addProductTypeAction,
  saveDealNewsAction,
  saveRateAction,
  saveStagesAction,
} from '@/app/actions';
import { longDate } from '@/domain/format';
import { todayInBerlin } from '@/domain/progress';
import { STARTING_STAGES } from '@/domain/stages';
import { currentDb, database } from '@/server/db/client';
import {
  auditLog,
  dutyRates,
  orderStages,
  pageTexts,
  productTypes,
  simProducts,
  stageTemplates,
} from '@/server/db/schema';
import {
  addProductType,
  dealNews,
  listStages,
  saveDealNews,
  saveRate,
  saveStages,
  describe as describeStages,
  rateStamp,
} from '@/server/setup';
import { stamp } from '@/server/tokens';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addType, addUser, enter, unique } from './people';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

/** The date stands still, so a run around midnight gives the same results. */
const NOW = Date.now();
const settings = () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
};
beforeEach(settings);

let admin: Awaited<ReturnType<typeof addUser>>;
let originalRates: (typeof dutyRates.$inferSelect)[];
let originalTexts: (typeof pageTexts.$inferSelect)[];
beforeAll(async () => {
  settings();
  admin = await addUser();
  await enter(admin.id);
  originalRates = await currentDb().select().from(dutyRates);
  originalTexts = await currentDb().select().from(pageTexts);
});
afterAll(async () => {
  settings();
  // Other tests check the real rates.
  for (const { id, ...values } of originalRates)
    await currentDb().update(dutyRates).set(values).where(eq(dutyRates.id, id));
  for (const { id, text } of originalTexts)
    await currentDb().update(pageTexts).set({ text }).where(eq(pageTexts.id, id));
  await database(TEST_DATABASE_URL).close();
});

const lastEntry = async () =>
  (await currentDb().select().from(auditLog).orderBy(desc(auditLog.id)).limit(1))[0]!;
const formOf = (values: [string, string][]) => {
  const form = new FormData();
  for (const [name, value] of values) form.append(name, value);
  return form;
};

it('only admins may change stages, rates and texts [A2]', async () => {
  const brand = await addBrand();
  for (const user of [
    await addUser({ userType: 'operations' }),
    await addUser({ userType: 'brand', brandId: brand.id }),
  ])
    for (const attempt of [
      () => listStages(user),
      () => saveStages(user, 1, { names: [], days: [] }),
      () => addProductType(user, {}),
      () => saveRate(user, 1, { sourceNames: [], sourceUrls: [] }),
      () => saveDealNews(user, {}),
    ])
      await expect(attempt()).rejects.toThrow('may not changeSetup');
});

describe('stages [O2, O3, O4, O6]', () => {
  const stagesOf = async (id: number) =>
    (await listStages(admin)).find((type) => type.id === id)!.stages;

  it('the first product types have the starting list', async () => {
    const types = await listStages(admin);
    for (const name of ['Bags', 'Shoes', 'Garments', 'Small leather goods'])
      expect(types.find((type) => type.name === name)!.stages, name).toEqual(STARTING_STAGES);
  });

  it('a changed list is for new orders only, and only for its own type', async () => {
    const [type, other] = [await addType(), await addType()];
    const supplier = await addSupplier();
    const order = await addOrder((await addBrand()).id, supplier.factory.id, admin.id, {
      productTypeId: type.id,
    });
    const form = formOf([
      ['name', ' Clicking '],
      ['day', '3'],
      ['name', 'Shipped'],
      ['day', '3'],
    ]);
    expect(await saveStagesAction(type.id, {}, form)).toEqual({
      done: 'Saved. New orders use this list.',
    });
    expect(await stagesOf(type.id)).toEqual([
      { name: 'Clicking', plannedDay: 3 },
      { name: 'Shipped', plannedDay: 3 },
    ]);
    expect(await stagesOf(other.id)).toHaveLength(3);
    const own = await currentDb()
      .select()
      .from(orderStages)
      .where(eq(orderStages.orderId, order.id))
      .orderBy(asc(orderStages.position));
    expect(own.map(({ name }) => name)).toEqual(['Confirmed', 'Cutting', 'Shipped']);
    expect(await lastEntry()).toMatchObject({
      userId: admin.id,
      action: `Changed the stages for ${type.name}`,
      before: { stages: 'Confirmed (day 0), Cutting (day 10), Shipped (day 20)' },
      after: { stages: 'Clicking (day 3), Shipped (day 3)' },
    });
  });

  it.each([
    [[], [], 'Keep at least one stage'],
    [['A', ' '], ['1', '2'], 'Every stage needs a name'],
    [['x'.repeat(61)], ['1'], 'A name is too long'],
    [['A'], ['-1'], 'Enter each planned day as a whole number'],
    [['A'], ['1001'], 'A planned day can be at most 1,000'],
    [['Cut', 'cut'], ['1', '2'], 'Two stages have the same name'],
    [
      ['A', 'B'],
      ['2', '1'],
      '“B” (day 1) cannot be planned before “A” (day 2). Change one of the days',
    ],
    [
      Array.from({ length: 31 }, (_, i) => `S${i}`),
      Array.from({ length: 31 }, () => '1'),
      'Use at most 30 stages',
    ],
  ])('refuses %j on days %j', async (names, days, error) => {
    const type = await addType();
    expect(await saveStages(admin, type.id, { names, days })).toEqual({ error });
    expect(await stagesOf(type.id)).toHaveLength(3);
  });

  it('refuses a missing day and an unknown product type', async () => {
    expect(await saveStages(admin, 1, { names: ['A'], days: [] })).toHaveProperty('error');
    expect(await saveStages(admin, 999_999, { names: ['A'], days: ['1'] })).toEqual({
      error: 'This product type no longer exists',
    });
  });

  it('a new product type starts with the standard list', async () => {
    const name = unique('Belts');
    expect(await addProductTypeAction({}, formOf([['name', name]]))).toEqual({
      done: `${name} was added`,
    });
    expect((await listStages(admin)).find((type) => type.name === name)!.stages).toEqual(
      STARTING_STAGES,
    );
    expect(await addProductType(admin, { name })).toEqual({
      error: 'This product type already exists',
    });
    expect(await addProductType(admin, { name: '' })).toEqual({ error: 'Enter a name' });
    // Not recorded, so not saved either.
    const lost = unique('Lost');
    await expect(addProductType({ ...admin, id: 999_999 }, { name: lost })).rejects.toThrow();
    expect(
      await currentDb().select().from(productTypes).where(eq(productTypes.name, lost)),
    ).toEqual([]);
    expect(renderToStaticMarkup(await StagesPage())).toContain('name="seen"');
    expect(renderToStaticMarkup(await StagesPage())).toContain(`<b>${name}</b> 8 stages`);
  });

  it('the database refuses a day outside the range', async () => {
    await expect(currentDb().update(stageTemplates).set({ plannedDay: -1 })).rejects.toThrow();
  });
});

describe('duty rates [S7]', () => {
  const link = { name: 'TARIC', url: 'https://tariff.example/x' };
  const values = (more: Record<string, unknown> = {}) => ({
    rateToday: '7.5',
    rateWithDeal: '0',
    reason: 'Test reason',
    sourceNames: [link.name, ''],
    sourceUrls: [link.url, ''],
    ...more,
  });
  const rate = async () => {
    const [row] = await currentDb()
      .select({ rate: dutyRates, product: simProducts.name })
      .from(dutyRates)
      .innerJoin(simProducts, eq(dutyRates.simProductId, simProducts.id))
      .where(eq(dutyRates.id, originalRates[0]!.id));
    return { ...row!.rate, product: row!.product };
  };
  const id = () => originalRates[0]!.id;

  it('a changed rate is not "checked" until an admin says so', async () => {
    const unchecked = { done: 'Saved. The website shows it as not checked yet.' };
    const checked = { done: 'Saved. The website shows it now.' };
    expect(await saveRate(admin, id(), values())).toEqual(unchecked);
    expect(await rate()).toMatchObject({
      rateToday: 7.5,
      rateWithDeal: 0,
      reason: 'Test reason',
      sources: [link],
      checkedOn: null,
    });
    expect(renderToStaticMarkup(await EconomicsPage())).toContain('Changed, not checked yet');
    expect(renderToStaticMarkup(await RatesPage())).toContain('name="seen"');
    expect(renderToStaticMarkup(await RatesPage())).toContain('Not checked yet');

    expect(await saveRate(admin, id(), values()), 'saving again is not a check').toEqual(unchecked);
    expect(await saveRate(admin, id(), values({ checked: 'on' }))).toEqual(checked);
    expect((await rate()).checkedOn).toBe(todayInBerlin());
    expect(await saveRate(admin, id(), values()), 'nothing changed').toEqual(checked);
    expect((await rate()).checkedOn).toBe(todayInBerlin());
    const { product, country } = await rate();
    expect(await lastEntry()).toMatchObject({
      action: `Changed the duty rate for ${product} from ${country}`,
      after: { rateToday: 7.5, checkedOn: todayInBerlin() },
    });
  });

  it('saving an unchanged rate keeps the date of the last real check', async () => {
    await saveRate(admin, id(), values());
    await currentDb()
      .update(dutyRates)
      .set({ checkedOn: '2026-01-15' })
      .where(eq(dutyRates.id, id()));
    await saveRate(admin, id(), values());
    expect((await rate()).checkedOn).toBe('2026-01-15');
  });

  it('does not undo what someone else saved in the meantime', async () => {
    const outdated = { error: expect.stringContaining('Someone changed this') };
    const seen = rateStamp(await rate());
    expect(await saveRate(admin, id(), values({ rateToday: '3', seen }))).toHaveProperty('done');
    expect(await saveRate(admin, id(), values({ rateToday: '4', seen }))).toEqual(outdated);
    expect((await rate()).rateToday).toBe(3);

    const text = stamp(await dealNews());
    expect(await saveDealNews(admin, { text: 'First', seen: text })).toHaveProperty('done');
    expect(await saveDealNews(admin, { text: 'Second', seen: text })).toEqual(outdated);
    expect(await dealNews()).toBe('First');

    const type = await addType();
    const list = {
      names: ['Only'],
      days: ['1'],
      seen: describeStages((await listStages(admin)).find((item) => item.id === type.id)!.stages),
    };
    expect(await saveStages(admin, type.id, list)).toHaveProperty('done');
    expect(await saveStages(admin, type.id, { ...list, names: ['Other'] })).toEqual(outdated);
  });

  it.each([
    { rateToday: '8' },
    { rateWithDeal: '1' },
    { reason: 'Another' },
    { sourceUrls: ['https://other.example/', ''] },
    { sourceNames: ['Other', ''] },
  ])('changing %j removes the check', async (change) => {
    await saveRate(admin, id(), values({ checked: 'on' }));
    await saveRate(admin, id(), values(change));
    expect((await rate()).checkedOn).toBeNull();
  });

  it.each([
    [{ rateToday: '' }, 'Enter a rate from 0 to 100, with at most two decimals'],
    [{ rateToday: '1.234' }, 'Enter a rate from 0 to 100, with at most two decimals'],
    [{ rateWithDeal: '-1' }, 'Enter a rate from 0 to 100, with at most two decimals'],
    [{ rateWithDeal: '100.01' }, 'Enter a rate from 0 to 100'],
    [{ reason: ' ' }, 'Enter a reason'],
    [{ reason: 'x'.repeat(501) }, 'The reason is too long'],
    [{ sourceNames: [''], sourceUrls: [''] }, 'Enter at least one source'],
    [{ sourceNames: [''] }, 'Every source needs a name'],
    [{ sourceNames: ['x'.repeat(101)] }, 'A name is too long'],
    [{ sourceUrls: ['http://tariff.example'] }, 'A source link must start with https://'],
    [{ sourceUrls: ['javascript:alert(1)'] }, 'A source link must start with https://'],
    [
      { sourceNames: Array(7).fill('a'), sourceUrls: Array(7).fill(link.url) },
      'Use at most 6 sources',
    ],
  ])('refuses %j', async (change, error) => {
    const before = await rate();
    expect(await saveRate(admin, id(), values(change))).toEqual({ error });
    expect(await rate()).toEqual(before);
  });

  it('accepts a comma and all of a form', async () => {
    const form = formOf([
      ['rateToday', '12,25'],
      ['rateWithDeal', '100'],
      ['reason', 'By form'],
      ['checked', 'on'],
      ['sourceName', 'One'],
      ['sourceUrl', 'https://one.example/'],
      ['sourceName', 'Two'],
      ['sourceUrl', 'https://two.example/'],
    ]);
    expect(await saveRateAction(id(), {}, form)).toHaveProperty('done');
    const saved = await rate();
    expect(saved).toMatchObject({ rateToday: 12.25, rateWithDeal: 100 });
    expect(saved.sources.map(({ name }) => name)).toEqual(['One', 'Two']);
    expect(renderToStaticMarkup(await EconomicsPage())).toContain(longDate(todayInBerlin()));
    expect(await saveRate(admin, 999_999, values())).toEqual({
      error: 'This rate no longer exists',
    });
  });
});

it('the news about the agreement can be changed', async () => {
  expect(originalTexts[0]!.text).toContain('16 December 2026');
  expect(
    await saveDealNewsAction({}, formOf([['text', ' It applies from today. ']])),
  ).toHaveProperty('done');
  expect(renderToStaticMarkup(await EconomicsPage())).toContain('It applies from today.');
  expect(await lastEntry()).toMatchObject({ after: { text: 'It applies from today.' } });
  expect(await saveDealNews(admin, { text: '' })).toEqual({ error: 'Enter a text' });
  expect(await saveDealNews(admin, { text: 'x'.repeat(601) })).toEqual({
    error: 'Use at most 600 characters',
  });
});
