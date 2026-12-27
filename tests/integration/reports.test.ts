import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AttentionPage from '@/app/(portal)/portal/attention/page';
import { GET as downloadOrders } from '@/app/(portal)/portal/orders/export/[format]/route';
import ReportPage from '@/app/(portal)/portal/report/page';
import { readCsv } from '@/domain/csv';
import { shortDate } from '@/domain/format';
import { addDays, todayInBerlin } from '@/domain/progress';
import { currentDb, database } from '@/server/db/client';
import { brands, files, orders, orderStages, suppliers, users } from '@/server/db/schema';
import { sendAlert } from '@/server/email';
import { brandChoices, brandReport, exportOrders, internalReport } from '@/server/reports';
import { readSpreadsheet } from '@/server/spreadsheets';
import { sendUpdate, listWaiting, returnUpdate, verifyUpdate } from '@/server/updates';
import { browser } from './browser';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addUser, enter } from './people';
import { testSettings } from './sample-files';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);

const NOW = Date.now();
const TODAY = todayInBerlin(new Date(NOW));
const settings = () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  testSettings();
};
beforeEach(settings);
afterAll(() => database(TEST_DATABASE_URL).close());

async function world() {
  const [brand, otherBrand] = [await addBrand(), await addBrand()];
  const [supplier, otherSupplier] = [await addSupplier(), await addSupplier()];
  const admin = await addUser();
  const late = await addOrder(brand.id, supplier.factory.id, admin.id, {
    startDate: addDays(TODAY, -8),
    item: '=HYPERLINK("x")',
  });
  const fine = await addOrder(brand.id, otherSupplier.factory.id, admin.id);
  const cancelled = await addOrder(brand.id, supplier.factory.id, admin.id, { state: 'cancelled' });
  const other = await addOrder(otherBrand.id, supplier.factory.id, admin.id, {
    startDate: addDays(TODAY, -2),
  });
  return {
    brand,
    otherBrand,
    supplier,
    otherSupplier,
    admin,
    late,
    fine,
    cancelled,
    other,
    operations: await addUser({ userType: 'operations' }),
    brandUser: await addUser({ userType: 'brand', brandId: brand.id }),
    supplierUser: await addUser({ userType: 'supplier', supplierId: supplier.id }),
  };
}
let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  settings();
  w = await world();
});

const send = async (note: string) => {
  const target = { orderNumber: w.late.orderNumber, stageId: w.late.stages[0]!.id };
  await sendUpdate(w.supplierUser, target, { note, happenedOn: TODAY });
  return Math.max(...(await listWaiting(w.admin)).map(({ id }) => id));
};
const makers = () =>
  [w.supplier, w.otherSupplier].flatMap(({ name, factory }) => [name, factory.name]);

describe('export [E1]', () => {
  const numbers = async (user: typeof w.admin) =>
    (await exportOrders(user)).slice(1).map(([number]) => number);

  it('contains only what the user may see [P1, P2, P4]', async () => {
    const mine = [w.cancelled, w.fine, w.late].map(({ orderNumber }) => orderNumber);
    expect(await numbers(w.brandUser)).toEqual(mine);
    expect(await numbers(w.supplierUser)).toEqual(
      [w.other, w.cancelled, w.late].map(({ orderNumber }) => orderNumber),
    );
    for (const { orderNumber } of [w.other, w.late])
      expect(await numbers(w.operations)).toContain(orderNumber);

    const [forBrand, forSupplier] = [
      await exportOrders(w.brandUser),
      await exportOrders(w.supplierUser),
    ];
    expect(forBrand[0]).not.toContain('Factory');
    for (const name of makers()) expect(JSON.stringify(forBrand)).not.toContain(name);
    expect(forSupplier[0]).toContain('Factory');
    expect(forSupplier[0]).not.toContain('Brand');
    expect(forSupplier[0]).not.toContain('Purchase order number');
    for (const name of [w.brand.name, w.otherBrand.name, w.late.brandPoNumber])
      expect(JSON.stringify(forSupplier)).not.toContain(name);
    expect((await exportOrders(w.admin))[0]).toEqual([
      'Order',
      'Item',
      'Quantity',
      'Product type',
      'Brand',
      'Purchase order number',
      'Factory',
      'City',
      'Country',
      'Status',
      'Days late',
      'Present stage',
      'Start date',
      'Planned shipping',
      'Expected shipping',
    ]);
  });

  it('has the values of the screen', async () => {
    const [headings, cancelled, , late] = await exportOrders(w.brandUser);
    const read = (row: typeof headings) =>
      Object.fromEntries(headings!.map((name, i) => [name, row![i]]));
    expect(read(late)).toMatchObject({
      Quantity: 900,
      Status: 'late',
      'Days late': 8,
      'Present stage': 'Confirmed',
      'Start date': addDays(TODAY, -8),
      'Planned shipping': addDays(TODAY, 12),
      'Expected shipping': addDays(TODAY, 20),
    });
    expect(read(cancelled)).toMatchObject({ Status: 'cancelled' });
  });

  it('shows no present stage once an order is shipped, and works without orders', async () => {
    const brand = await addBrand();
    const user = await addUser({ userType: 'brand', brandId: brand.id });
    expect(await exportOrders(user)).toEqual([['Order']]);
    const shipped = await addOrder(brand.id, w.supplier.factory.id, w.admin.id);
    await currentDb()
      .update(orderStages)
      .set({ completedOn: TODAY })
      .where(eq(orderStages.orderId, shipped.id));
    const [headings, row] = await exportOrders(user);
    expect(row![headings!.indexOf('Present stage')]).toBe('');
  });

  it('downloads as CSV and Excel, with formulas made harmless', async () => {
    const get = (format: string) =>
      downloadOrders(new Request('http://localhost'), { params: Promise.resolve({ format }) });
    browser.cookies.clear();
    expect((await get('csv')).status).toBe(404);
    await enter(w.brandUser.id);
    expect((await get('pdf')).status).toBe(404);
    const csv = await get('csv');
    expect(csv.headers.get('Content-Disposition')).toBe(
      `attachment; filename="lederlink-orders-${TODAY}.csv"`,
    );
    const rows = readCsv(await csv.bytes())!;
    expect(rows.map((row) => row[1])).toContain('\'=HYPERLINK("x")');
    const excel = await get('xlsx');
    expect(excel.headers.get('Content-Type')).toContain('spreadsheetml');
    const cells = await readSpreadsheet(await excel.bytes(), 'excel');
    expect(cells!.map((row) => row[1])).toContain('=HYPERLINK("x")');
    expect(cells![1]![2]).toBe(900);
  }, 30_000);
});

describe('status report [E2]', () => {
  const page = async (brand?: number) =>
    renderToStaticMarkup(
      await ReportPage({ searchParams: Promise.resolve(brand ? { brand: String(brand) } : {}) }),
    );

  it('gives staff exactly what the brand sees [P2, P3]', async () => {
    await verifyUpdate(w.admin, await send('Checked note'));
    await send('Unchecked note');
    const own = await brandReport(w.brandUser, undefined);
    // As data, because every order also has a function that works out its dates.
    const forStaff = await brandReport(w.operations, w.brand.id);
    expect(JSON.parse(JSON.stringify(forStaff))).toEqual(JSON.parse(JSON.stringify(own)));
    expect(
      own!.orders.map(({ order }) => order.orderNumber),
      'late ones first',
    ).toEqual([w.late.orderNumber, w.fine.orderNumber]);
    expect(own!.orders.map(({ updates }) => updates.length)).toEqual([1, 0]);
    await currentDb()
      .update(orderStages)
      .set({ completedOn: TODAY })
      .where(eq(orderStages.id, w.fine.stages[0]!.id));
    await enter(w.operations.id);
    const shown = await page(w.brand.id);
    expect(shown).toContain(`Done ${shortDate(TODAY)}`);
    expect(shown).toContain(`Status report for ${w.brand.name}`);
    expect(shown).toContain('1 late, 1 on track.');
    expect(shown).toContain('Checked note');
    for (const hidden of ['Unchecked note', w.cancelled.orderNumber, ...makers()])
      expect(shown).not.toContain(hidden);
  });

  it('never shows a brand the report of another one [P1]', async () => {
    expect((await brandReport(w.brandUser, w.otherBrand.id))!.brand).toBe(w.brand.name);
    expect(await brandChoices(w.brandUser)).toEqual([]);
    await expect(brandReport(w.supplierUser, w.brand.id)).rejects.toThrow('may not');
    await enter(w.brandUser.id);
    const shown = await page(w.otherBrand.id);
    expect(shown).not.toContain(w.otherBrand.name);
    expect(shown).not.toContain(w.other.orderNumber);
  });

  it('asks staff to choose a brand, and can be empty', async () => {
    await enter(w.admin.id);
    const start = await page();
    expect(start).toContain('Choose a brand.');
    expect(start).toContain(`href="/portal/report?brand=${w.brand.id}"`);
    expect(await page(999_999)).toContain('Choose a brand.');
    expect(await page((await addBrand()).id)).toContain('No orders.');
    const plain = await addBrand();
    await addOrder(plain.id, w.supplier.factory.id, w.admin.id, { brandPoNumber: '' });
    expect(await page(plain.id)).not.toContain('purchase order');
  });
});

describe('internal report [E3, R2]', () => {
  it('lists suppliers with the same delay by name', async () => {
    const tag = randomUUID();
    const brand = await addBrand();
    for (const letter of ['Z', 'A', 'M']) {
      const { factory } = await addSupplier({ name: `${letter} ${tag}` });
      await addOrder(brand.id, factory.id, w.admin.id);
    }
    const report = await internalReport(w.operations);
    const names = report.suppliers.map(({ supplier }) => supplier);
    expect(names.filter((name) => name.endsWith(tag))).toEqual([
      `A ${tag}`,
      `M ${tag}`,
      `Z ${tag}`,
    ]);
  });

  it('shows delays by supplier, waiting updates and missing sample reports', async () => {
    const report = await internalReport(w.operations);
    const behind = report.behind.map(({ orderNumber }) => orderNumber);
    expect(behind).toEqual(expect.arrayContaining([w.late.orderNumber, w.other.orderNumber]));
    expect(behind).not.toContain(w.fine.orderNumber);
    expect(behind).not.toContain(w.cancelled.orderNumber);
    const of = (name: string) => report.suppliers.find(({ supplier }) => supplier === name);
    expect(of(w.otherSupplier.name)).toEqual({
      supplier: w.otherSupplier.name,
      orders: 1,
      behind: 0,
      averageDelay: 0,
      longestDelay: 0,
    });
    const slow = await addSupplier();
    for (const days of [8, 2])
      await addOrder(w.brand.id, slow.factory.id, w.admin.id, { startDate: addDays(TODAY, -days) });
    const later = await internalReport(w.operations);
    expect(later.suppliers.find(({ supplier }) => supplier === slow.name)).toEqual({
      supplier: slow.name,
      orders: 2,
      behind: 2,
      averageDelay: 5,
      longestDelay: 8,
    });
    const averages = report.suppliers.map(({ averageDelay }) => averageDelay);
    expect(averages).toEqual([...averages].sort((a, b) => b - a));
    expect(report.waiting.number).toBeGreaterThan(0);

    const missing = async () =>
      (await internalReport(w.admin)).withoutSample.map(({ orderNumber }) => orderNumber);
    const document = {
      orderId: w.fine.id,
      name: 'x',
      type: 'pdf' as const,
      uploadedBy: w.admin.id,
    };
    await currentDb()
      .insert(files)
      .values({ ...document, key: `a-${NOW}`, kind: 'final_report' });
    expect(await missing()).toContain(w.fine.orderNumber);
    await currentDb()
      .insert(files)
      .values({ ...document, key: `b-${NOW}`, kind: 'sample_report' });
    expect(await missing()).not.toContain(w.fine.orderNumber);
    expect(await missing()).not.toContain(w.cancelled.orderNumber);
  });

  it('is a page for staff only', async () => {
    await enter(w.admin.id);
    const show = async () => renderToStaticMarkup(await AttentionPage());
    const shown = await show();
    expect(shown).toMatch(/The oldest arrived on/);
    expect(shown).toContain(w.late.orderNumber);
    expect(shown).toContain(w.supplier.name);
    for (const user of [w.brandUser, w.supplierUser]) {
      await expect(internalReport(user)).rejects.toThrow('may not');
      await enter(user.id);
      await expect(AttentionPage()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    }
    await currentDb().update(orders).set({ state: 'cancelled' });
    await enter(w.operations.id);
    expect((await show()).match(/None\./g)).toHaveLength(4);
    for (const { id } of [w.late, w.fine, w.other])
      await currentDb().update(orders).set({ state: 'active' }).where(eq(orders.id, id));
  });
});

describe('email alerts [N1]', () => {
  const service = vi.fn<(address: string, options: RequestInit) => Promise<Response>>();
  const mails = () =>
    service.mock.calls.map(
      ([, { body }]) =>
        JSON.parse(String(body)) as {
          to: [{ email: string }];
          subject: string;
          textContent: string;
        },
    );
  const receivers = () => mails().map(({ to }) => to.map(({ email }) => email).join());
  beforeEach(() => {
    service.mockReset().mockImplementation(async () => new Response());
    vi.stubGlobal('fetch', service);
  });
  const switchOn = () => {
    vi.stubEnv('EMAIL_ENABLED', 'true');
    vi.stubEnv('EMAIL_API_KEY', 'made-up');
  };

  it('are off unless switched on', async () => {
    await returnUpdate(w.admin, await send('Off'), { reason: 'x' });
    expect(service).not.toHaveBeenCalled();
  });

  it('go to staff, supplier or brand, one by one, and name no company', async () => {
    const others = [
      await addUser({ userType: 'supplier', supplierId: w.otherSupplier.id }),
      await addUser({ userType: 'brand', brandId: w.otherBrand.id }),
    ];
    const gone = await addUser({ userType: 'brand', brandId: w.brand.id, disabledAt: new Date() });
    const invited = await addUser({ userType: 'brand', brandId: w.brand.id, passwordHash: null });
    switchOn();
    const id = await send('On');
    expect(receivers()).toEqual(expect.arrayContaining([w.admin.email, w.operations.email]));
    for (const { email } of [w.brandUser, w.supplierUser, ...others])
      expect(receivers()).not.toContain(email);
    const nothingHidden = () => {
      for (const hidden of ['On', 'Again', 'Secret reason', w.brand.name, ...makers()])
        expect(
          JSON.stringify(mails().map(({ subject, textContent }) => [subject, textContent])),
        ).not.toMatch(new RegExp(`\\b${hidden}\\b`));
    };
    nothingHidden();

    service.mockClear();
    await returnUpdate(w.admin, id, { reason: 'Secret reason' });
    expect(receivers()).toEqual([w.supplierUser.email]);
    expect(mails()[0]!.subject).toBe(`${w.late.orderNumber}: please correct your update`);
    nothingHidden();

    const next = await send('Again');
    service.mockClear();
    await verifyUpdate(w.admin, next);
    expect(receivers()).toEqual([w.brandUser.email]);
    expect(receivers()).not.toContain(gone.email);
    expect(receivers()).not.toContain(invited.email);
    const [address, options] = service.mock.calls[0]!;
    expect(address).toMatch(/^https:/);
    expect(options.headers).toMatchObject({ 'api-key': 'made-up' });
    const { textContent } = mails()[0]!;
    expect(textContent).toContain(`http://localhost:3000/portal/orders/${w.late.orderNumber}`);
    nothingHidden();
  });

  it('never go to an account that is switched off or not set up yet', async () => {
    const asleep: string[] = [];
    for (const who of [
      { userType: 'admin' },
      { userType: 'operations' },
      { userType: 'supplier', supplierId: w.supplier.id },
      { userType: 'brand', brandId: w.brand.id },
    ] as const)
      for (const why of [{ disabledAt: new Date() }, { passwordHash: null }])
        asleep.push((await addUser({ ...who, ...why })).email);
    switchOn();
    for (const [alert, awake] of [
      ['sent', w.operations],
      ['returned', w.supplierUser],
      ['verified', w.brandUser],
    ] as const) {
      service.mockClear();
      await sendAlert(alert, w.late.orderNumber);
      expect(receivers()).toContain(awake.email);
      for (const email of asleep) expect(receivers()).not.toContain(email);
    }
  });

  it('never go to people of a switched-off brand or supplier [A4]', async () => {
    const [brand, supplier] = [await addBrand(), await addSupplier()];
    await addUser({ userType: 'brand', brandId: brand.id });
    await addUser({ userType: 'supplier', supplierId: supplier.id });
    const { orderNumber } = await addOrder(brand.id, supplier.factory.id, w.admin.id);
    switchOn();
    const both = async () => {
      service.mockClear();
      await sendAlert('verified', orderNumber);
      await sendAlert('returned', orderNumber);
      return receivers().length;
    };
    expect(await both()).toBe(2);
    await currentDb().update(brands).set({ active: false }).where(eq(brands.id, brand.id));
    await currentDb().update(suppliers).set({ active: false }).where(eq(suppliers.id, supplier.id));
    expect(await both()).toBe(0);
  });

  it('one refused address does not stop the others', async () => {
    const colleague = await addUser({ userType: 'brand', brandId: w.brand.id });
    switchOn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    service.mockImplementationOnce(async () => new Response('', { status: 400 }));
    await sendAlert('verified', w.late.orderNumber);
    expect(receivers().sort()).toEqual([colleague.email, w.brandUser.email].sort());
  });

  it('a refused update sends nothing', async () => {
    switchOn();
    const target = { orderNumber: w.late.orderNumber, stageId: 0 };
    await sendUpdate(w.supplierUser, target, { note: 'x', happenedOn: TODAY });
    await verifyUpdate(w.admin, 999_999);
    await returnUpdate(w.admin, 999_999, { reason: 'x' });
    expect(service).not.toHaveBeenCalled();
  });

  it('a problem with the service stops nothing, and the log names nobody', async () => {
    switchOn();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    service.mockImplementation(async () => new Response('', { status: 500 }));
    await expect(sendAlert('verified', w.late.orderNumber)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(
      'Email alert "verified" was not sent:',
      'the service answered 500',
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('@');
    const [user] = await currentDb().select().from(users).where(eq(users.id, w.brandUser.id));
    expect(user!.disabledAt).toBeNull();
  });
});
