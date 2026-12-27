import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
  createUserAction,
  newLinkAction,
  saveCompanyAction,
  setDisabledAction,
  updateUserAction,
} from '@/app/actions';
import { isCompanyKind } from '@/server/companies';
import { currentDb, database } from '@/server/db/client';
import { auditLog, orders } from '@/server/db/schema';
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

const settings = () => {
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
      () => OrdersPage(),
      () => OrderPage(params({ number: w.order.orderNumber })),
      () => UsersPage(),
      () => UserPage(params({ id: String(w.admin.id) })),
      () => CompaniesPage(),
      () => history(),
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
      '2 November 2026',
      w.brand.name,
      w.supplier.factory.name,
    ])
      expect(page).toContain(text);
    expect(page).not.toContain('cancelled');
  });

  it('shows a brand its order without the factory name', async () => {
    await as(w.brandUser);
    for (const page of [
      await html(OrdersPage()),
      await html(OrderPage(params({ number: w.order.orderNumber }))),
    ]) {
      expect(page).toContain(w.order.item);
      expect(page).toContain('Chennai, India');
      expect(page).not.toContain(w.supplier.factory.name);
      expect(page).not.toContain(w.supplier.name);
    }
    expect(await html(OrdersPage())).toContain('1 order.');
  });

  it('shows a supplier its order without the brand', async () => {
    await as(w.supplierUser);
    for (const page of [
      await html(OrdersPage()),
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
    expect(await html(OrdersPage())).toContain('No orders yet');
  });

  it('marks cancelled orders', async () => {
    const order = await addOrder(w.brand.id, w.supplier.factory.id, w.admin.id);
    await currentDb().update(orders).set({ state: 'cancelled' }).where(eq(orders.id, order.id));
    await as(w.brandUser);
    expect(await html(OrdersPage())).toMatch(/2 orders\..*Cancelled/s);
    expect(await html(OrderPage(params({ number: order.orderNumber })))).toContain(
      'This order is cancelled.',
    );
  });
});

describe('menu and access [A2]', () => {
  it('shows only what the user may open', async () => {
    await as(w.admin);
    expect(await html(PortalLayout({ children: 'content' }))).toMatch(
      /Orders.*Users.*Brands and suppliers.*Activity.*content/s,
    );
    for (const user of [w.operations, w.brandUser, w.supplierUser]) {
      await as(user);
      const page = await html(PortalLayout({ children: null }));
      expect(page).toContain(user.name);
      expect(page.match(/href="\/[^"]*"/g)).toEqual(['href="/portal/orders"']);
    }
  });

  it.each(['operations', 'brandUser', 'supplierUser'] as const)(
    'admin pages do not exist for %s',
    async (who) => {
      await as(w[who]);
      for (const page of [
        UsersPage,
        CompaniesPage,
        history,
        () => UserPage(params({ id: String(w.admin.id) })),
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
