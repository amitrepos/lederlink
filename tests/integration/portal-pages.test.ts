import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AttentionPage from '@/app/(portal)/portal/attention/page';
import ImportPage from '@/app/(portal)/portal/import/page';
import EditOrderPage from '@/app/(portal)/portal/orders/[number]/edit/page';
import NewOrderPage from '@/app/(portal)/portal/orders/new/page';
import RatesPage from '@/app/(portal)/portal/rates/page';
import StagesPage from '@/app/(portal)/portal/stages/page';
import UpdatesPage from '@/app/(portal)/portal/updates/page';
import CompaniesPage from '@/app/(portal)/portal/companies/page';
import PortalError from '@/app/(portal)/portal/error';
import HistoryPage from '@/app/(portal)/portal/history/page';
import PortalLayout from '@/app/(portal)/portal/layout';
import PortalNotFound from '@/app/(portal)/portal/not-found';
import OrderPage from '@/app/(portal)/portal/orders/[number]/page';
import OrdersPage from '@/app/(portal)/portal/orders/page';
import PortalPage from '@/app/(portal)/portal/page';
import UserPage from '@/app/(portal)/portal/users/[id]/page';
import UsersPage from '@/app/(portal)/portal/users/page';
import ConnectPage from '@/app/(site)/connect/page';
import PasswordPage from '@/app/(site)/connect/password/[token]/page';
import {
  addProductTypeAction,
  createOrderAction,
  returnUpdateAction,
  saveDealNewsAction,
  saveRateAction,
  saveStagesAction,
  sendUpdateAction,
  setCancelledAction,
  updateOrderAction,
  verifyUpdateAction,
  createUserAction,
  newLinkAction,
  saveCompanyAction,
  setDisabledAction,
  updateUserAction,
} from '@/app/actions';
import { longDate } from '@/domain/format';
import { addDays, todayInBerlin } from '@/domain/progress';
import { PAGE_SIZE } from '@/server/access/orders';
import { listWaiting } from '@/server/updates';
import { isCompanyKind } from '@/server/companies';
import { currentDb, database } from '@/server/db/client';
import { auditLog, orders, orderStages, updates } from '@/server/db/schema';
import { HISTORY_PAGE } from '@/server/history';
import { newLink, setDisabled } from '@/server/users';
import { browser } from './browser';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addUser, emailFor, enter, unique } from './people';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/portal/orders',
}));

/** The date stands still, so a run around midnight gives the same results. */
const NOW = Date.now();
const settings = () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
};
beforeEach(() => {
  settings();
  browser.cookies.clear();
});
afterAll(() => database(TEST_DATABASE_URL).close());

const html = async (page: ReactNode | Promise<ReactNode>) => renderToStaticMarkup(await page);
const as = (user: { id: number }) => enter(user.id);
const params = <T extends object>(values: T) => ({ params: Promise.resolve(values) });
const history = (before?: string) => HistoryPage({ searchParams: Promise.resolve({ before }) });
const ordersPage = (query: { show?: string; page?: string } = {}) =>
  OrdersPage({ searchParams: Promise.resolve(query) });
const connect = (saved?: string) => ConnectPage({ searchParams: Promise.resolve({ saved }) });
const NOT_FOUND = 'NEXT_HTTP_ERROR_FALLBACK;404';
const leadsTo = (path: string) => ({ digest: expect.stringContaining(`;${path};`) });

async function world() {
  const [brand, otherBrand, supplier] = [await addBrand(), await addBrand(), await addSupplier()];
  const admin = await addUser();
  return {
    brand,
    supplier,
    admin,
    operations: await addUser({ userType: 'operations' }),
    brandUser: await addUser({ userType: 'brand', brandId: brand.id }),
    otherUser: await addUser({ userType: 'brand', brandId: otherBrand.id }),
    supplierUser: await addUser({ userType: 'supplier', supplierId: supplier.id }),
    order: await addOrder(brand.id, supplier.factory.id, admin.id),
  };
}
let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  settings();
  w = await world();
});

describe('without a login', () => {
  it('every portal page leads to the login', async () => {
    for (const page of [
      () => PortalLayout({ children: null }),
      () => ordersPage(),
      () => OrderPage(params({ number: w.order.orderNumber })),
      () => UsersPage(),
      () => UserPage(params({ id: String(w.admin.id) })),
      () => CompaniesPage(),
      () => history(),
      () => NewOrderPage(),
      () => EditOrderPage(params({ number: w.order.orderNumber })),
      () => UpdatesPage(),
      () => StagesPage(),
      () => RatesPage(),
    ])
      await expect(page()).rejects.toMatchObject(leadsTo('/connect'));
  });

  it('every action leads to the login', async () => {
    const form = new FormData();
    for (const action of [
      () => createUserAction({}, form),
      () => updateUserAction(w.admin.id, {}, form),
      () => setDisabledAction(w.admin.id, true),
      () => newLinkAction(w.admin.id),
      () => saveCompanyAction('brand', undefined, {}, form),
      () => createOrderAction({}, form),
      () => updateOrderAction(w.order.orderNumber, {}, form),
      () => setCancelledAction(w.order.orderNumber, true),
      () => sendUpdateAction(w.order.orderNumber, 1, undefined, {}, form),
      () => verifyUpdateAction(1),
      () => returnUpdateAction(1, {}, form),
      () => saveStagesAction(1, {}, form),
      () => addProductTypeAction({}, form),
      () => saveRateAction(1, {}, form),
      () => saveDealNewsAction({}, form),
    ])
      await expect(action()).rejects.toMatchObject(leadsTo('/connect'));
  });

  it('the login page asks for email and password', async () => {
    const page = await html(connect());
    expect(page).toContain('name="email"');
    expect(page).toContain('type="password"');
    expect(page).not.toContain('Your password is saved');
    expect(await html(connect('1'))).toContain('Your password is saved');
  });
});

describe('orders [P1, P2, P4]', () => {
  it('shows staff both companies', async () => {
    await as(w.operations);
    const page = await html(OrderPage(params({ number: w.order.orderNumber })));
    for (const text of [
      w.order.item,
      '900 pieces',
      longDate(w.order.startDate),
      w.brand.name,
      w.supplier.factory.name,
    ])
      expect(page).toContain(text);
    expect(page).not.toContain('cancelled');
  });

  it('shows a brand its order without the factory name', async () => {
    await as(w.brandUser);
    for (const page of [
      await html(ordersPage()),
      await html(OrderPage(params({ number: w.order.orderNumber }))),
    ]) {
      expect(page).toContain(w.order.item);
      expect(page).toContain('Chennai, India');
      expect(page).not.toContain(w.supplier.factory.name);
      expect(page).not.toContain(w.supplier.name);
    }
    expect(await html(ordersPage())).toContain('All orders are on plan: 1 on track.');
  });

  it('shows a supplier its order without the brand', async () => {
    await as(w.supplierUser);
    for (const page of [
      await html(ordersPage()),
      await html(OrderPage(params({ number: w.order.orderNumber }))),
    ]) {
      expect(page).toContain(w.supplier.factory.name);
      expect(page).not.toContain(w.brand.name);
      expect(page).not.toContain(w.order.brandPoNumber);
    }
  });

  it('answers "not found" for the order of another brand', async () => {
    await as(w.otherUser);
    await expect(OrderPage(params({ number: w.order.orderNumber }))).rejects.toThrow(NOT_FOUND);
    expect(await html(ordersPage())).toContain('No orders in progress');
  });

  it('marks cancelled orders', async () => {
    const order = await addOrder(w.brand.id, w.supplier.factory.id, w.admin.id);
    await currentDb().update(orders).set({ state: 'cancelled' }).where(eq(orders.id, order.id));
    await as(w.brandUser);
    expect(await html(ordersPage())).not.toContain(order.orderNumber);
    expect(await html(ordersPage({ show: 'finished' }))).toMatch(
      new RegExp(`${order.orderNumber}.*Cancelled`, 's'),
    );
    expect(await html(OrderPage(params({ number: order.orderNumber })))).toContain('Cancelled</b>');
  });
});

describe('menu and access [A2]', () => {
  it('shows only what the user may open', async () => {
    await as(w.admin);
    expect(await html(PortalLayout({ children: 'content' }))).toMatch(
      /Orders.*Updates to check.*Import.*Status report.*Needs attention.*Users.*Brands and suppliers.*Stages.*Duty rates.*Activity.*content/s,
    );
    for (const user of [w.operations, w.brandUser, w.supplierUser]) {
      await as(user);
      const page = await html(PortalLayout({ children: null }));
      expect(page).toContain(user.name);
      expect(page.match(/href="\/[^"]*"/g)).toEqual([
        'href="/portal/orders"',
        ...(user === w.operations ? ['href="/portal/updates"', 'href="/portal/import"'] : []),
        ...(user === w.supplierUser ? [] : ['href="/portal/report"']),
        ...(user === w.operations ? ['href="/portal/attention"'] : []),
      ]);
    }
  });

  it.each(['operations', 'brandUser', 'supplierUser'] as const)(
    'admin pages do not exist for %s',
    async (who) => {
      await as(w[who]);
      for (const page of [
        StagesPage,
        RatesPage,
        UsersPage,
        CompaniesPage,
        history,
        () => UserPage(params({ id: String(w.admin.id) })),
      ])
        await expect(page()).rejects.toThrow(NOT_FOUND);
    },
  );

  it.each(['brandUser', 'supplierUser'] as const)(
    'staff pages do not exist for %s',
    async (who) => {
      await as(w[who]);
      for (const page of [
        ImportPage,
        AttentionPage,
        UpdatesPage,
        NewOrderPage,
        () => EditOrderPage(params({ number: w.order.orderNumber })),
      ])
        await expect(page()).rejects.toThrow(NOT_FOUND);
    },
  );

  it('a logged-in user goes straight to the orders', async () => {
    await as(w.brandUser);
    await expect(connect()).rejects.toMatchObject(leadsTo('/portal'));
    expect(() => PortalPage()).toThrow(expect.objectContaining(leadsTo('/portal/orders')));
  });
});

describe('admin pages', () => {
  beforeEach(() => as(w.admin));
  const data = (values: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(values)) form.set(name, value);
    return form;
  };

  it('lists users with their status', async () => {
    const invited = await addUser({ passwordHash: null });
    const disabled = await addUser({ disabledAt: new Date() });
    const page = await html(UsersPage());
    const row = (name: string) => page.split('<tr>').find((part) => part.includes(name))!;
    expect(row(invited.name)).toContain('<td>Invited</td>');
    expect(row(disabled.name)).toContain('<td>Disabled</td>');
    expect(row(w.brandUser.name)).toContain(`<td>Brand, ${w.brand.name}</td><td>Active</td>`);
    expect(row(w.supplierUser.name)).toContain(`Supplier, ${w.supplier.name}`);
    expect(row(w.admin.name)).toContain('<td>Lederlink admin</td>');
  });

  it('offers only active companies for a new user', async () => {
    const off = await addBrand({ active: false });
    const options = (await html(UsersPage())).match(/<option[^>]*>[^<]*/g)!.join();
    expect(options).toContain(w.brand.name);
    expect(options).not.toContain(off.name);
  });

  it('shows a user with the fitting actions', async () => {
    const page = (id: number | string) => html(UserPage(params({ id: String(id) })));
    expect(await page(w.brandUser.id)).toMatch(/Forgotten password.*Disable account/s);
    expect(await page((await addUser({ passwordHash: null })).id)).toContain('Invitation');
    const disabled = await page((await addUser({ disabledAt: new Date() })).id);
    expect(disabled).toContain('Enable account');
    expect(disabled).not.toContain('Make a new link');
    for (const id of ['999999', 'x']) await expect(page(id)).rejects.toThrow(NOT_FOUND);
  });

  it('adds, changes, disables and invites users', async () => {
    const name = unique('Person');
    const person = { name, email: emailFor(name), userType: 'operations' };
    const { link } = await createUserAction({}, data(person));
    expect(await html(PasswordPage(params({ token: link!.split('/').at(-1)! })))).toContain(
      `Hello ${name}`,
    );
    const user = await addUser();
    expect(
      await updateUserAction(user.id, {}, data({ ...person, email: emailFor(unique('new')) })),
    ).toEqual({ done: expect.stringContaining('Saved'), link: expect.any(String) });
    expect(await setDisabledAction(user.id, true)).toHaveProperty('done');
    expect(await setDisabledAction(user.id, false)).toHaveProperty('done');
    expect(await newLinkAction(user.id)).toHaveProperty('link');
    expect(revalidatePath).toHaveBeenCalledWith('/portal', 'layout');
  });

  it('adds and lists companies', async () => {
    const name = unique('Brand');
    await saveCompanyAction('brand', undefined, {}, data({ name, country: 'Germany' }));
    const changed = { name: w.brand.name, country: 'Austria', active: 'on' };
    expect(await saveCompanyAction('brand', w.brand.id, {}, data(changed))).toEqual({
      done: 'Saved',
    });
    const page = await html(CompaniesPage());
    expect(page).toMatch(new RegExp(`${name}</b> Germany<span class="problem"> Switched off`));
    expect(page).toContain(`<b>${w.brand.name}</b> Austria</summary>`);
    expect(page).toContain(`<b>${w.supplier.factory.name}</b> Chennai, India</summary>`);
    expect(page).toContain(`name="supplierId" value="${w.supplier.id}"`);
  });

  it('refuses a kind of company that does not exist', async () => {
    expect(isCompanyKind('brand')).toBe(true);
    for (const kind of ['toString', 'users'])
      await expect(saveCompanyAction(kind as 'brand', undefined, {}, data({}))).rejects.toThrow(
        'Unknown kind',
      );
  });

  it('shows the activity page by page', async () => {
    await currentDb()
      .insert(auditLog)
      .values(
        Array.from({ length: HISTORY_PAGE + 1 }, () => ({
          action: 'Tested',
          tableName: 'tests',
          rowId: 1,
          before: { brandId: null, supplierId: w.supplier.id },
          after: { userType: 'brand', brandId: w.brand.id, supplierId: null },
        })),
      );
    const page = await html(history());
    expect(page).toContain('The server, ');
    expect(page).toContain('user type: none to brand');
    expect(page).toContain(`brand: none to ${w.brand.name}`);
    expect(page).toContain(`supplier: ${w.supplier.name} to none`);
    expect(page).not.toContain('No activity yet');
    const next = page.match(/before=(\d+)/)![1]!;
    expect(await html(history(next))).toContain('Tested');
    const empty = await html(history('1'));
    expect(empty).toContain('No activity yet');
    expect(empty).not.toContain('Show older');
  });
});

describe('order pages', () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.set(name, value);
    return data;
  };
  const order = () => addOrder(w.brand.id, w.supplier.factory.id, w.admin.id);
  const page = (number: string) => html(OrderPage(params({ number })));

  it('staff create an order and land on its page', async () => {
    await as(w.operations);
    const page = await html(NewOrderPage());
    expect(page).toContain(w.brand.name);
    const values = {
      brandId: String(w.brand.id),
      factoryId: String(w.supplier.factory.id),
      productTypeId: page.match(/value="(\d+)">Bags</)![1]!,
      item: 'Belt',
      quantity: '5',
      startDate: todayInBerlin(),
    };
    expect(await createOrderAction({}, form({ ...values, item: '' }))).toEqual({
      error: 'Enter the item',
    });
    await expect(createOrderAction({}, form(values))).rejects.toMatchObject({
      digest: expect.stringMatching(/;\/portal\/orders\/LL-\d+;/),
    });
  });

  it('staff edit an order; brand and factory only before the first update', async () => {
    const { orderNumber, stages } = await order();
    const edit = () => html(EditOrderPage(params({ number: orderNumber })));
    await as(w.operations);
    expect(await edit()).toContain('name="brandId"');
    expect(await edit(), 'to notice changes by someone else').toContain('name="seen"');
    const values = { item: 'Changed belt', quantity: '6', startDate: todayInBerlin() };
    expect(await updateOrderAction(orderNumber, {}, form(values))).toEqual({ done: 'Saved' });
    expect(await page(orderNumber)).toContain('Only an admin can cancel');
    await as(w.supplierUser);
    const update = form({ note: 'Started', happenedOn: todayInBerlin() });
    expect(
      await sendUpdateAction(orderNumber, stages[0]!.id, undefined, {}, update),
    ).toHaveProperty('done');
    await as(w.operations);
    expect(await edit()).not.toContain('name="brandId"');
    expect(await edit()).toContain('Changed belt');
    await expect(EditOrderPage(params({ number: 'LL-0' }))).rejects.toThrow(NOT_FOUND);
    expect(await html(UpdatesPage())).toMatch(/Started.*Confirmed in progress/s);
    await as(w.admin);
    expect(await page(orderNumber)).toContain('Cancel order');
    expect(await setCancelledAction(orderNumber, true)).toHaveProperty('done');
    await expect(edit()).rejects.toThrow(NOT_FOUND);
    expect(await page(orderNumber)).toContain('Reopen order');
    expect(await page(orderNumber)).toContain('Not done');
  });

  it.each(['brandUser', 'supplierUser'] as const)(
    'staff pages do not exist for %s',
    async (who) => {
      await as(w[who]);
      const { orderNumber } = w.order;
      for (const page of [
        NewOrderPage,
        UpdatesPage,
        () => EditOrderPage(params({ number: orderNumber })),
      ])
        await expect(page()).rejects.toThrow(NOT_FOUND);
      expect(await html(OrderPage(params({ number: orderNumber })))).not.toContain('Edit order');
    },
  );

  it('an update goes from supplier to staff, back, and on to the brand [U1-U4, P3]', async () => {
    const { orderNumber, stages } = await order();
    const today = todayInBerlin();
    await as(w.supplierUser);
    expect(await page(orderNumber)).toContain('Report progress: Confirmed');
    const send = (note: string, replaces?: number) =>
      sendUpdateAction(
        orderNumber,
        stages[0]!.id,
        replaces,
        {},
        form({ note, happenedOn: today, completesStage: 'on' }),
      );
    await send('First try');
    expect(await page(orderNumber)).toMatch(/First try.*Being checked by Lederlink/s);

    await as(w.operations);
    expect(await html(ordersPage())).toMatch(/\d+ updates? to check/);
    const queue = await html(UpdatesPage());
    expect(queue).toMatch(/First try.*Confirmed reported complete/s);
    const id = async () => Math.max(...(await listWaiting(w.admin)).map((update) => update.id));
    const first = await id();
    expect(await returnUpdateAction(first, {}, form({ reason: 'How many?' }))).toHaveProperty(
      'done',
    );

    await as(w.supplierUser);
    const returned = await page(orderNumber);
    expect(returned).toMatch(/Correct and send again.*Sent back: How many\?/s);
    expect(await html(ordersPage())).toMatch(new RegExp(`Please correct.*${orderNumber}`, 's'));
    await send('All of them', first);
    expect(await html(ordersPage())).not.toContain('Please correct');
    expect(await page(orderNumber)).not.toContain('Correct and send again');

    await as(w.brandUser);
    expect(await page(orderNumber)).toContain('No updates yet.');
    await as(w.admin);
    expect(await verifyUpdateAction(await id())).toHaveProperty('done');
    await as(w.brandUser);
    const final = await page(orderNumber);
    expect(final).toMatch(/Done .*All of them.*Confirmed complete.*Verified by Lederlink/s);
    for (const hidden of ['First try', 'How many', 'Sent back', 'Report progress'])
      expect(final).not.toContain(hidden);
  });

  it('shows how many days a stage was late or early', async () => {
    const { orderNumber, stages, startDate } = await order();
    for (const [stage, days] of [
      [0, 1],
      [1, -2],
    ] as const)
      await currentDb()
        .update(orderStages)
        .set({ completedOn: addDays(startDate, stage * 10 + days) })
        .where(eq(orderStages.id, stages[stage]!.id));
    await as(w.brandUser);
    expect(await page(orderNumber)).toMatch(
      /class="warning">Done [^<]*, 1 day late.*class="good">Done [^<]*, 2 days early.*Expected/s,
    );
  });

  it('a shipped order has no report form, but its sent-back note can still be corrected', async () => {
    const { id, orderNumber, stages } = await order();
    await as(w.supplierUser);
    const note = form({ note: 'Packed', happenedOn: todayInBerlin() });
    await sendUpdateAction(orderNumber, stages[0]!.id, undefined, {}, note);
    const waiting = (await listWaiting(w.admin)).at(-1)!;
    await as(w.admin);
    await returnUpdateAction(waiting.id, {}, form({ reason: 'More?' }));
    await currentDb()
      .update(orderStages)
      .set({ completedOn: '2026-12-27' })
      .where(eq(orderStages.orderId, id));
    await as(w.supplierUser);
    expect(await page(orderNumber)).not.toContain('Report progress');
    const correction = await page(orderNumber);
    expect(correction).toContain('Correct and send again');
    expect(correction, 'that stage is complete already').not.toContain('name="completesStage"');
    expect(correction).toContain('No other updates.');
    expect(await html(ordersPage({ show: 'finished' }))).toMatch(/All stages complete.*Shipped/s);
  });

  it('lists come in pages', async () => {
    const brand = await addBrand();
    await as(await addUser({ userType: 'brand', brandId: brand.id }));
    expect(await html(ordersPage({ show: 'finished' }))).toContain('No finished orders.');
    for (let i = 0; i <= PAGE_SIZE; i++)
      await addOrder(
        brand.id,
        w.supplier.factory.id,
        w.admin.id,
        i ? {} : { startDate: '2026-01-01' },
      );
    const one = await html(ordersPage());
    expect(one).toContain('1 of 51 orders behind plan: 1 late, 50 on track.');
    expect(one).toContain('href="/portal/orders?page=2"');
    expect(one).not.toContain('Previous page');
    const two = await html(ordersPage({ page: '2' }));
    expect(two).toContain('Previous page');
    expect(two).not.toContain('Next page');
    await currentDb()
      .update(orders)
      .set({ state: 'cancelled' })
      .where(eq(orders.brandId, brand.id));
    expect(await html(ordersPage({ show: 'finished' }))).toContain(
      '/portal/orders?show=finished&amp;page=2',
    );
  });

  it('says when there is nothing to check', async () => {
    await currentDb().update(orders).set({ state: 'cancelled' });
    await as(w.operations);
    expect(await html(UpdatesPage())).toContain('Nothing to check');
    expect(await html(ordersPage())).not.toContain('to check');

    // Many at once: the oldest 50 first, so none waits unseen, and the total counts them all.
    const many = await order();
    const sent = await currentDb()
      .insert(updates)
      .values(
        Array.from({ length: 51 }, () => ({
          orderId: many.id,
          orderStageId: many.stages[0]!.id,
          note: 'x',
          completesStage: false,
          happenedOn: todayInBerlin(),
          submittedBy: w.supplierUser.id,
        })),
      )
      .returning({ id: updates.id });
    const ids = sent.map(({ id }) => id).sort((a, b) => a - b);
    expect((await listWaiting(w.operations)).map(({ id }) => id)).toEqual(ids.slice(0, 50));
    expect(await html(UpdatesPage())).toContain('51 updates, the oldest first');
    // Test files share the database, in any order.
    await currentDb().update(orders).set({ state: 'cancelled' }).where(eq(orders.id, many.id));
    await currentDb().update(orders).set({ state: 'active' }).where(eq(orders.id, w.order.id));
  });
});

describe('password page [L3]', () => {
  it('shows the form only while the link works', async () => {
    const { link } = await newLink(w.admin, w.brandUser.id);
    const token = link!.split('/').at(-1)!;
    const page = () => html(PasswordPage(params({ token })));
    expect(await page()).toContain(w.brandUser.email);
    await setDisabled(w.admin, w.brandUser.id, true);
    expect(await page()).toContain('This link no longer works');
    await setDisabled(w.admin, w.brandUser.id, false);
  });
});

it('a missing portal page leads back to the orders', () => {
  expect(renderToStaticMarkup(PortalNotFound())).toContain('href="/portal/orders"');
});

it('a failed portal page can be tried again', () => {
  expect(renderToStaticMarkup(PortalError({ error: new Error('x'), reset: () => {} }))).toContain(
    'Try again',
  );
});
