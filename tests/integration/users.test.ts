import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/server/access/allow';
import { listCompanies, saveCompany } from '@/server/companies';
import { currentDb, database, isDuplicate } from '@/server/db/client';
import { auditLog, brands, factories, sessions, users } from '@/server/db/schema';
import { welcomeFirstAdmin } from '@/server/first-admin';
import { HISTORY_PAGE, listHistory } from '@/server/history';
import { choosePassword, readLink } from '@/server/links';
import {
  createUser,
  findUser,
  inviteFirstAdmin,
  listUsers,
  newLink,
  setDisabled,
  updateUser,
} from '@/server/users';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addSupplier, addUser, emailFor, enter, unique } from './people';

let admin: SessionUser;
vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);

beforeEach(async () => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
  admin = await addUser();
});
afterAll(() => database(TEST_DATABASE_URL).close());

const newPerson = (values: Record<string, unknown> = {}) => {
  const name = unique('Person');
  return { name, email: emailFor(name), userType: 'operations', ...values };
};
const byEmail = async (email: string) =>
  (await listUsers(admin)).find((user) => user.email === email);
const historyOf = (tableName: string, rowId: number) =>
  currentDb()
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.tableName, tableName), eq(auditLog.rowId, rowId)))
    .orderBy(auditLog.id);

describe('adding users [L1, A1]', () => {
  it('invites a brand user and records it without the link', async () => {
    const brand = await addBrand();
    const person = newPerson({ userType: 'brand', brandId: String(brand.id) });
    const result = await createUser(admin, { ...person, email: ` ${person.email.toUpperCase()}` });
    expect(result.done).toContain('7 days');
    expect(await readLink(result.link!.split('/').at(-1)!)).toMatchObject({ email: person.email });
    const user = (await byEmail(person.email))!;
    expect(user).toMatchObject({
      userType: 'brand',
      brand: brand.name,
      supplier: null,
      hasPassword: false,
    });
    const [entry, ...more] = await historyOf('users', user.id);
    expect(more).toEqual([]);
    expect(JSON.stringify(entry)).not.toContain(result.link!.split('/').at(-1)!);
    expect(entry).toEqual({
      id: expect.any(Number),
      createdAt: expect.any(Date),
      tableName: 'users',
      rowId: user.id,
      userId: admin.id,
      action: `Created user ${person.name}`,
      before: null,
      after: { ...person, brandId: brand.id, supplierId: null },
    });
  });

  it('invites a supplier user', async () => {
    const supplier = await addSupplier();
    const person = newPerson({ userType: 'supplier', supplierId: supplier.id });
    await createUser(admin, person);
    expect(await byEmail(person.email)).toMatchObject({ supplier: supplier.name, brandId: null });
  });

  it('drops a company that does not fit the user type', async () => {
    const brand = await addBrand();
    const person = newPerson({ userType: 'operations', brandId: brand.id, supplierId: 1 });
    await createUser(admin, person);
    expect(await byEmail(person.email)).toMatchObject({ brandId: null, supplierId: null });
  });

  it.each([
    [{ name: ' ' }, 'Enter a name'],
    [{ name: 'x'.repeat(101) }, 'The name is too long'],
    [{ email: 'no' }, 'Enter a valid email address'],
    [{ userType: 'owner' }, 'Choose a user type'],
    [{ userType: 'brand' }, 'Choose a company'],
    [{ userType: 'brand', brandId: '' }, 'Choose a company'],
    [{ userType: 'supplier', brandId: 1 }, 'Choose a company'],
  ])('refuses %j', async (values, error) => {
    const person = newPerson(values);
    expect(await createUser(admin, person)).toEqual({ error });
    expect(await updateUser(admin, admin.id, person)).toEqual({ error });
    expect(await byEmail(person.email)).toBeUndefined();
  });

  it('refuses an email that exists, and passes on other failures', async () => {
    const [one, two] = [await addUser(), await addUser()];
    const error = 'Someone with this email already exists';
    expect(await createUser(admin, newPerson({ email: one.email }))).toEqual({ error });
    expect(await updateUser(admin, two.id, newPerson({ email: one.email }))).toEqual({ error });
    const nowhere = newPerson({ userType: 'brand', brandId: 999_999 });
    await expect(createUser(admin, nowhere)).rejects.toThrow();
    await expect(updateUser(admin, two.id, nowhere)).rejects.toThrow();
    expect(await byEmail(nowhere.email)).toBeUndefined();
  });

  it.each([
    sql`user_type = 'owner'`,
    sql`user_type = 'brand'`,
    sql`user_type = 'supplier'`,
    sql`brand_id = (select min(id) from brands)`,
    sql`supplier_id = (select min(id) from suppliers)`,
    sql`email = 'UPPER@test.example'`,
  ])('the database itself refuses a user that breaks the rules (%#)', async (change) => {
    await Promise.all([addBrand(), addSupplier()]);
    await expect(
      currentDb().execute(sql`update users set ${change} where id = ${admin.id}`),
    ).rejects.toThrow();
  });
});

describe('changing users', () => {
  it('saves and records old and new values', async () => {
    const [user, brand] = [await addUser({ userType: 'operations' }), await addBrand()];
    const change = { ...newPerson({ userType: 'brand', brandId: brand.id }), email: user.email };
    expect(await updateUser(admin, user.id, change)).toEqual({ done: 'Saved' });
    expect(await findUser(admin, user.id)).toMatchObject({ ...change, supplierId: null });
    expect((await historyOf('users', user.id)).at(-1)).toMatchObject({
      action: `Changed user ${user.name}`,
      before: { name: user.name, email: user.email, userType: 'operations', brandId: null },
      after: { ...change, supplierId: null },
    });
    expect(JSON.stringify(await historyOf('users', user.id))).not.toContain('argon2');
  });

  it('a new email ends the old password, logins and links [L6]', async () => {
    const wrongAddress = await addUser({ userType: 'operations' });
    await enter(wrongAddress.id);
    const old = (await newLink(admin, wrongAddress.id)).link!.split('/').at(-1)!;
    const right = newPerson();
    const { done, link } = await updateUser(admin, wrongAddress.id, right);
    expect(done).toContain('7 days');
    expect(await readLink(old)).toBeUndefined();
    expect(await choosePassword(old, 'a stolen password')).toBe(false);
    expect(await readLink(link!.split('/').at(-1)!)).toMatchObject({
      email: right.email,
      purpose: 'invitation',
    });
    expect(await findUser(admin, wrongAddress.id)).toMatchObject({ hasPassword: false });
    const left = currentDb().select().from(sessions).where(eq(sessions.userId, wrongAddress.id));
    expect(await left).toEqual([]);
  });

  it('admins who change their own email stay logged in, but unused links end', async () => {
    await enter(admin.id);
    const old = (await newLink(await addUser(), admin.id)).link!.split('/').at(-1)!;
    const change = newPerson({ userType: 'admin' });
    expect(await updateUser(admin, admin.id, change)).toEqual({ done: 'Saved' });
    expect(await readLink(old)).toBeUndefined();
    expect(await findUser(admin, admin.id)).toMatchObject({
      email: change.email,
      hasPassword: true,
    });
    const kept = currentDb().select().from(sessions).where(eq(sessions.userId, admin.id));
    expect(await kept).toHaveLength(1);
  });

  it('two admins working on each other at the same moment do not block each other', async () => {
    const other = await addUser();
    for (let round = 0; round < 10; round++) {
      const results = await Promise.all([newLink(admin, other.id), newLink(other, admin.id)]);
      expect(results.every(({ link }) => link)).toBe(true);
    }
  });

  it('a new email for a disabled user makes no link', async () => {
    const user = await addUser({ userType: 'operations', disabledAt: new Date() });
    const result = await updateUser(admin, user.id, newPerson());
    expect(result).toEqual({ done: 'Saved. The old login and links no longer work.' });
    expect(await findUser(admin, user.id)).toMatchObject({ hasPassword: false });
  });

  it('other changes keep the password and logins', async () => {
    const user = await addUser({ userType: 'operations' });
    await enter(user.id);
    await updateUser(admin, user.id, { ...newPerson(), email: user.email });
    expect(await findUser(admin, user.id)).toMatchObject({ hasPassword: true });
    const kept = currentDb().select().from(sessions).where(eq(sessions.userId, user.id));
    expect(await kept).toHaveLength(1);
  });

  it('says when the user does not exist', async () => {
    const error = 'This user no longer exists';
    expect(await updateUser(admin, 999_999, newPerson())).toEqual({ error });
    expect(await setDisabled(admin, 999_999, true)).toEqual({ error });
    expect(await newLink(admin, 999_999)).toEqual({ error });
    expect(await findUser(admin, 999_999)).toBeUndefined();
  });

  it('disables, enables and makes links, and records each', async () => {
    const user = await addUser();
    expect(await setDisabled(admin, user.id, true)).toEqual({ done: 'The account is disabled' });
    expect(await newLink(admin, user.id)).toEqual({ error: 'Enable the account first' });
    expect(await setDisabled(admin, user.id, false)).toEqual({ done: 'The account works again' });
    expect((await newLink(admin, user.id)).done).toContain('24 hours');
    expect((await newLink(admin, (await addUser({ passwordHash: null })).id)).done).toContain(
      '7 days',
    );
    expect((await historyOf('users', user.id)).map(({ action }) => action)).toEqual([
      `Disabled user ${user.name}`,
      `Enabled user ${user.name}`,
      `Made a new link for ${user.name}`,
    ]);
  });
});

describe('the last admin [A3, L7]', () => {
  const LAST = { error: 'This is the last active admin. Make someone else an admin first' };
  beforeEach(async () => {
    await currentDb()
      .update(users)
      .set({ disabledAt: new Date() })
      .where(and(eq(users.userType, 'admin'), sql`${users.id} <> ${admin.id}`));
  });

  it('cannot be disabled or changed to another type', async () => {
    await addUser({ passwordHash: null }); // invited, but cannot log in yet
    expect(await setDisabled(admin, admin.id, true)).toEqual(LAST);
    expect(await updateUser(admin, admin.id, newPerson())).toEqual(LAST);
    expect(await updateUser(admin, admin.id, newPerson({ userType: 'admin' }))).toEqual({
      done: 'Saved',
    });
    const operations = await addUser({ userType: 'operations' });
    expect(await setDisabled(admin, operations.id, true)).toHaveProperty('done');
  });

  it('can step down once there is another', async () => {
    await addUser();
    expect(await updateUser(admin, admin.id, newPerson())).toEqual({ done: 'Saved' });
  });

  it('two admins cannot lock each other out with new emails at the same moment', async () => {
    const other = await addUser();
    const change = () => newPerson({ userType: 'admin' });
    const results = await Promise.all([
      updateUser(admin, other.id, change()),
      updateUser(other, admin.id, change()),
    ]);
    expect(results).toContainEqual(LAST);
    expect(results.filter(({ done }) => done)).toHaveLength(1);
  });

  it('two admins cannot remove each other at the same moment', async () => {
    const other = await addUser();
    const results = await Promise.all([
      setDisabled(admin, other.id, true),
      setDisabled(other, admin.id, true),
    ]);
    expect(results).toContainEqual(LAST);
    expect(results.filter(({ done }) => done)).toHaveLength(1);
  });

  it('the server invites the first admin until one can log in', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const email = emailFor(unique('first'));
    vi.stubEnv('FIRST_ADMIN_EMAIL', email);
    await welcomeFirstAdmin();
    expect(log, 'an admin exists').not.toHaveBeenCalled();

    await currentDb().update(users).set({ disabledAt: new Date() }).where(eq(users.id, admin.id));
    await welcomeFirstAdmin();
    await welcomeFirstAdmin();
    const tokens = log.mock.calls.map(([text]) => String(text).split('/').at(-1)!);
    expect(tokens).toHaveLength(2);
    const first = (await currentDb().select().from(users).where(eq(users.email, email)))[0]!;
    expect(
      (await historyOf('users', first.id)).map(({ userId, action }) => [userId, action]),
    ).toEqual([
      [null, 'Invited the first admin'],
      [null, 'Invited the first admin'],
    ]);
    expect(await readLink(tokens[0]!), 'only the newest link works').toBeUndefined();
    expect(await choosePassword(tokens[1]!, 'first admin password')).toBe(true);
    await welcomeFirstAdmin();
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('never turns another account into an admin or enables a disabled one', async () => {
    const operations = await addUser({ userType: 'operations' });
    await currentDb().update(users).set({ disabledAt: new Date() }).where(eq(users.id, admin.id));
    expect(await inviteFirstAdmin(operations.email)).toBeUndefined();
    const [disabled] = await currentDb().select().from(users).where(eq(users.id, admin.id));
    expect(await inviteFirstAdmin(disabled!.email)).toBeUndefined();
  });

  it('does nothing without the setting, and keeps the website running without a database', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const start = vi.spyOn(currentDb(), 'transaction').mockRejectedValue(new Error('down'));
    vi.stubEnv('FIRST_ADMIN_EMAIL', '');
    await welcomeFirstAdmin();
    expect(start).not.toHaveBeenCalled();
    vi.stubEnv('FIRST_ADMIN_EMAIL', 'first@test.example');
    await welcomeFirstAdmin();
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('brands, suppliers and factories', () => {
  it('are added, changed and switched off, and each change is recorded', async () => {
    const name = unique('Brand');
    const values = {
      name,
      country: 'Germany',
      contactName: 'Kim',
      contactEmail: 'kim@test.example',
    };
    expect(await saveCompany(admin, 'brand', undefined, { ...values, active: 'on' })).toEqual({
      done: `${name} was added`,
    });
    const brand = (await listCompanies(admin)).brands.find((item) => item.name === name)!;
    expect(brand).toMatchObject({ ...values, active: true });
    expect(await saveCompany(admin, 'brand', brand.id, { ...values, country: 'Austria' })).toEqual({
      done: 'Saved',
    });
    expect(
      (await historyOf('brands', brand.id)).map(({ action, before, after }) => [
        action,
        before?.country,
        after?.country,
        after?.active,
      ]),
    ).toEqual([
      [`Added brand ${name}`, undefined, 'Germany', true],
      [`Changed brand ${name}`, 'Germany', 'Austria', false],
    ]);
  });

  it('a factory belongs to its supplier', async () => {
    const supplierName = unique('Supplier');
    await saveCompany(admin, 'supplier', undefined, {
      name: supplierName,
      country: 'India',
      contactPhone: '123',
    });
    const find = async () =>
      (await listCompanies(admin)).suppliers.find((item) => item.name === supplierName)!;
    const { id: supplierId } = await find();
    await saveCompany(admin, 'factory', undefined, {
      name: 'Factory 1',
      city: 'Chennai',
      country: 'India',
      supplierId: String(supplierId),
      active: 'on',
    });
    expect((await find()).factories).toMatchObject([
      { name: 'Factory 1', city: 'Chennai', active: true },
    ]);
    const other = (await listCompanies(admin)).suppliers.filter(({ id }) => id !== supplierId);
    expect(
      other.flatMap((item) => item.factories).some((item) => item.supplierId === supplierId),
    ).toBe(false);
  });

  it('a factory stays with its supplier, because its orders would move along [P1]', async () => {
    const [mine, other] = [await addSupplier(), await addSupplier()];
    const form = { name: mine.factory.name, country: 'India', city: 'Agra', active: 'on' };
    const save = (supplierId: number) =>
      saveCompany(admin, 'factory', mine.factory.id, { ...form, supplierId });
    expect(await save(other.id)).toEqual({
      error: 'A factory cannot move to another supplier. Add a new factory instead',
    });
    expect(await save(mine.id)).toEqual({ done: 'Saved' });
    const [saved] = await currentDb()
      .select()
      .from(factories)
      .where(eq(factories.id, mine.factory.id));
    expect(saved).toMatchObject({ supplierId: mine.id, city: 'Agra' });
  });

  it('refuses incomplete, duplicate and unknown entries', async () => {
    const brand = await addBrand();
    const good = { name: unique('Brand'), country: 'Germany' };
    expect(await saveCompany(admin, 'brand', undefined, { ...good, name: '' })).toEqual({
      error: 'Enter a name',
    });
    expect(await saveCompany(admin, 'brand', undefined, { ...good, country: ' ' })).toEqual({
      error: 'Enter a country',
    });
    expect(await saveCompany(admin, 'brand', undefined, { ...good, contactEmail: 'no' })).toEqual({
      error: 'Enter a valid email address',
    });
    expect(await saveCompany(admin, 'factory', undefined, { ...good, supplierId: 1 })).toEqual({
      error: expect.any(String),
    });
    expect(await saveCompany(admin, 'brand', undefined, { ...good, name: brand.name })).toEqual({
      error: 'This name already exists',
    });
    expect(await saveCompany(admin, 'brand', 999_999, good)).toEqual({
      error: 'This entry no longer exists',
    });
    await expect(
      saveCompany(admin, 'factory', undefined, { ...good, city: 'X', supplierId: 999_999 }),
    ).rejects.toThrow();
    expect(await currentDb().select().from(brands).where(eq(brands.name, good.name))).toEqual([]);
    expect(await currentDb().select().from(factories).where(eq(factories.name, good.name))).toEqual(
      [],
    );
  });
});

describe('activity log [U5]', () => {
  it.each([
    sql`update audit_log set action = 'x'`,
    sql`delete from audit_log`,
    sql`truncate audit_log`,
  ])('cannot be changed (%#)', async (change) => {
    await expect(currentDb().execute(change)).rejects.toMatchObject({
      cause: { message: 'The activity log cannot be changed' },
    });
  });

  it('shows the newest first, page by page', async () => {
    await currentDb()
      .insert(auditLog)
      .values(
        Array.from({ length: HISTORY_PAGE + 5 }, (_, i) => ({
          userId: i ? admin.id : null,
          action: `Test ${i}`,
          tableName: 'tests',
          rowId: i,
        })),
      );
    const first = await listHistory(admin);
    expect(first).toHaveLength(HISTORY_PAGE);
    expect(first[0]).toMatchObject({ action: `Test ${HISTORY_PAGE + 4}`, who: admin.name });
    const next = await listHistory(admin, first.at(-1)!.id);
    expect(next.slice(0, 5).map(({ action, who }) => [action, who])).toEqual([
      ['Test 4', admin.name],
      ['Test 3', admin.name],
      ['Test 2', admin.name],
      ['Test 1', admin.name],
      ['Test 0', null],
    ]);
  });

  it('a change that cannot be recorded is not saved either', async () => {
    const stranger = { ...admin, id: 999_999 };
    const [person, brand] = [newPerson(), await addBrand()];
    const user = await addUser({ userType: 'operations' });
    const name = unique('Brand');
    const earlier = (await newLink(admin, user.id)).link!.split('/').at(-1)!;
    for (const attempt of [
      () => createUser(stranger, person),
      () => updateUser(stranger, user.id, person),
      () => setDisabled(stranger, user.id, true),
      () => newLink(stranger, user.id),
      () => saveCompany(stranger, 'brand', undefined, { name, country: 'X' }),
      () => saveCompany(stranger, 'brand', brand.id, { name, country: 'X' }),
    ])
      await expect(attempt()).rejects.toThrow();
    expect(await readLink(earlier), 'the earlier link still works').toBeDefined();
    expect(await byEmail(person.email)).toBeUndefined();
    expect(await findUser(admin, user.id)).toMatchObject({ name: user.name, disabledAt: null });
    expect(await currentDb().select().from(brands).where(eq(brands.name, name))).toEqual([]);
  });

  it('records who chose a password and who was invited first', async () => {
    const user = await addUser({ passwordHash: null });
    const token = (await newLink(admin, user.id)).link!.split('/').at(-1)!;
    await choosePassword(token, 'a new password');
    const entries = await historyOf('users', user.id);
    expect(entries.map(({ userId, action }) => [userId, action])).toEqual([
      [admin.id, `Made a new link for ${user.name}`],
      [user.id, 'Chose a new password'],
    ]);
    expect(JSON.stringify(entries)).not.toContain(token);
  });

  it('recognises duplicates only', () => {
    expect(isDuplicate({ cause: { code: '23505' } })).toBe(true);
    expect(isDuplicate({ code: '23503' })).toBe(false);
    expect(isDuplicate(undefined)).toBe(false);
  });
});
