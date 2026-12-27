import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/server/access/allow';
import { findOrder, listOrders } from '@/server/access/orders';
import { saveCompany, listCompanies } from '@/server/companies';
import { database } from '@/server/db/client';
import { listHistory } from '@/server/history';
import { createUser, findUser, listUsers, newLink, setDisabled, updateUser } from '@/server/users';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addUser } from './people';

const settings = () => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
};
beforeEach(settings);
afterAll(() => database(TEST_DATABASE_URL).close());

async function world() {
  const [nord, sued] = [await addBrand(), await addBrand()];
  const [chennai, hanoi] = [await addSupplier(), await addSupplier()];
  const admin = await addUser();
  return {
    names: { nord, sued, chennai, hanoi },
    admin,
    operations: await addUser({ userType: 'operations' }),
    nordUser: await addUser({ userType: 'brand', brandId: nord.id }),
    suedUser: await addUser({ userType: 'brand', brandId: sued.id }),
    chennaiUser: await addUser({ userType: 'supplier', supplierId: chennai.id }),
    hanoiUser: await addUser({ userType: 'supplier', supplierId: hanoi.id }),
    nordAtChennai: await addOrder(nord.id, chennai.factory.id, admin.id),
    nordAtHanoi: await addOrder(nord.id, hanoi.factory.id, admin.id),
    suedAtChennai: await addOrder(sued.id, chennai.factory.id, admin.id),
  };
}
let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  settings();
  w = await world();
});

const ORDERS = ['nordAtChennai', 'nordAtHanoi', 'suedAtChennai'] as const;
const SEES = [
  ['admin', ['nordAtChennai', 'nordAtHanoi', 'suedAtChennai']],
  ['operations', ['nordAtChennai', 'nordAtHanoi', 'suedAtChennai']],
  ['nordUser', ['nordAtChennai', 'nordAtHanoi']],
  ['suedUser', ['suedAtChennai']],
  ['chennaiUser', ['nordAtChennai', 'suedAtChennai']],
  ['hanoiUser', ['nordAtHanoi']],
] as const;

describe('who sees which orders [P1]', () => {
  it.each(SEES)('%s sees exactly their orders in the list', async (who, sees) => {
    const numbers = (await listOrders(w[who])).map(({ orderNumber }) => orderNumber);
    const mine = ORDERS.filter((order) => numbers.includes(w[order].orderNumber));
    expect(mine).toEqual(sees);
    if (who !== 'admin' && who !== 'operations') expect(numbers).toHaveLength(sees.length);
  });

  it.each(SEES)('%s can open only their orders directly', async (who, sees) => {
    for (const order of ORDERS) {
      const found = await findOrder(w[who], w[order].orderNumber);
      expect(found?.orderNumber, order).toBe(
        (sees as readonly string[]).includes(order) ? w[order].orderNumber : undefined,
      );
    }
    expect(await findOrder(w[who], 'LL-does-not-exist')).toBeUndefined();
  });

  it.each(['brand', 'supplier'] as const)(
    'a %s without a company sees nothing',
    async (userType) => {
      const nobody: SessionUser = { id: 0, name: '', userType, brandId: null, supplierId: null };
      expect(await listOrders(nobody)).toEqual([]);
    },
  );

  it('a company of the wrong kind gives no access', async () => {
    const mixed = { ...w.chennaiUser, brandId: w.names.nord.id, supplierId: null };
    expect(await listOrders(mixed)).toEqual([]);
  });
});

describe('hidden names', () => {
  it('a brand gets the city and country, but no trace of the factory or supplier [P2]', async () => {
    const order = await findOrder(w.nordUser, w.nordAtChennai.orderNumber);
    expect(order).toMatchObject({ city: 'Chennai', country: 'India', brand: w.names.nord.name });
    expect(order).not.toHaveProperty('factory');
    const everything = JSON.stringify(await listOrders(w.nordUser));
    for (const { name, factory } of [w.names.chennai, w.names.hanoi]) {
      expect(everything).not.toContain(name);
      expect(everything).not.toContain(factory.name);
    }
  });

  it('a supplier gets no trace of the brand or its purchase order number [P4]', async () => {
    const order = await findOrder(w.chennaiUser, w.nordAtChennai.orderNumber);
    expect(order).toMatchObject({ factory: w.names.chennai.factory.name });
    expect(order).not.toHaveProperty('brand');
    const everything = JSON.stringify(await listOrders(w.chennaiUser));
    for (const hidden of [
      w.names.nord.name,
      w.names.sued.name,
      w.nordAtChennai.brandPoNumber,
      w.suedAtChennai.brandPoNumber,
    ])
      expect(everything).not.toContain(hidden);
  });

  it.each(['admin', 'operations'] as const)('%s sees both names', async (who) => {
    expect(await findOrder(w[who], w.nordAtChennai.orderNumber)).toEqual({
      orderNumber: w.nordAtChennai.orderNumber,
      item: w.nordAtChennai.item,
      quantity: 900,
      productType: expect.any(String),
      startDate: '2026-11-02',
      state: 'active',
      city: 'Chennai',
      country: 'India',
      factory: w.names.chennai.factory.name,
      brand: w.names.nord.name,
      poNumber: w.nordAtChennai.brandPoNumber,
    });
  });
});

describe('only admins manage users, companies and see the history [A2, A3]', () => {
  it.each(['operations', 'nordUser', 'chennaiUser'] as const)('%s is refused', async (who) => {
    const user = w[who];
    const target = w.suedUser.id;
    for (const attempt of [
      () => listUsers(user),
      () => findUser(user, target),
      () => createUser(user, { name: 'X', email: 'x@test.example', userType: 'admin' }),
      () => updateUser(user, user.id, { name: 'X', email: 'x@test.example', userType: 'admin' }),
      () => setDisabled(user, target, true),
      () => newLink(user, target),
      () => listCompanies(user),
      () => saveCompany(user, 'brand', undefined, { name: 'X', country: 'X' }),
      () => listHistory(user),
    ])
      await expect(attempt()).rejects.toThrow(/may not (manageUsers|manageCompanies|seeHistory)/);
  });
});
