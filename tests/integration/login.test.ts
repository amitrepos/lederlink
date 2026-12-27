import { setTimeout } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { choosePasswordAction, logInAction, logOutAction } from '@/app/actions';
import { currentDb, database } from '@/server/db/client';
import {
  brands,
  loginAttempts,
  oneTimeLinks,
  sessions,
  suppliers,
  users,
} from '@/server/db/schema';
import { cleanUp, startCleaning } from '@/server/cleaning';
import { choosePassword, readLink } from '@/server/links';
import { checkLogin, LIMITS } from '@/server/login';
import { checkPassword, hashPassword } from '@/server/passwords';
import { currentUser, requireUser, requireUserWho, startSession } from '@/server/session';
import { fingerprint, inHours, scramble } from '@/server/tokens';
import { newLink, setDisabled } from '@/server/users';
import { browser } from './browser';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addSupplier, addUser, enter, PASSWORD, unique } from './people';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);

beforeEach(() => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
  browser.cookies.clear();
  browser.headers = { 'x-forwarded-for': unique('address') };
});
afterAll(() => database(TEST_DATABASE_URL).close());

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const logIn = (email: string, password = PASSWORD) => logInAction({}, form({ email, password }));
const leadsTo = (path: string) => ({ digest: expect.stringContaining(`;${path};`) });
const wrong = { error: 'The email or password is wrong.' };
const blocked = { error: 'Too many attempts. Try again in 15 minutes.' };

describe('passwords [L2]', () => {
  it('are stored scrambled, each time differently', async () => {
    const [one, two] = [await hashPassword('secret words'), await hashPassword('secret words')];
    expect(one).toMatch(/^argon2id\$19456\$2\$/);
    expect(one).not.toContain('secret');
    expect(one).not.toBe(two);
    expect(await checkPassword('secret words', one)).toBe(true);
    expect(await checkPassword('Secret words', one)).toBe(false);
    expect(await checkPassword('secret words', null)).toBe(false);
  });

  it('accept the same letters typed on another keyboard', async () => {
    expect(await checkPassword('u\u0308ber', await hashPassword('\u00fcber'))).toBe(true);
  });
});

describe('logging in and out [L2]', () => {
  it('opens the portal, with a cookie that scripts cannot read', async () => {
    const user = await addUser({ userType: 'operations' });
    await expect(logIn(` ${user.email.toUpperCase()} `)).rejects.toMatchObject(leadsTo('/portal'));
    expect(browser.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false,
    });
    const days = (Number(browser.options.expires) - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);
    expect(await currentUser()).toEqual({
      id: user.id,
      name: user.name,
      userType: 'operations',
      brandId: null,
      supplierId: null,
    });
    // The database holds only a fingerprint of the cookie.
    const token = browser.cookies.get('lederlink')!;
    const [stored] = await currentDb().select().from(sessions).where(eq(sessions.userId, user.id));
    expect(stored!.idHash).toBe(fingerprint(token));
    expect((stored!.expiresAt.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 2);
    expect(token).toHaveLength(43);
  });

  it('uses a safe-connection cookie on the live site', async () => {
    vi.stubEnv('SITE_URL', 'https://lederlink.example');
    vi.stubEnv('SECRET_KEY', 'x'.repeat(32));
    const user = await addUser();
    await enter(user.id);
    expect([...browser.cookies.keys()]).toEqual(['__Host-lederlink']);
    expect(browser.options).toMatchObject({ secure: true });
    expect((await currentUser())?.id).toBe(user.id);
  });

  it('logging out ends the session, also for a copied cookie', async () => {
    const user = await addUser();
    await enter(user.id);
    const copy = browser.cookies.get('lederlink')!;
    await expect(logOutAction()).rejects.toMatchObject(leadsTo('/connect'));
    expect(browser.cookies.size).toBe(0);
    browser.cookies.set('lederlink', copy);
    expect(await currentUser()).toBeUndefined();
    browser.cookies.clear();
    await expect(logOutAction()).rejects.toMatchObject(leadsTo('/connect'));
  });

  it('refuses a missing, made-up or old login', async () => {
    await expect(requireUser()).rejects.toMatchObject(leadsTo('/connect'));
    browser.cookies.set('lederlink', 'made-up');
    expect(await currentUser()).toBeUndefined();

    const user = await addUser();
    await enter(user.id);
    await currentDb()
      .update(sessions)
      .set({ expiresAt: inHours(-1) })
      .where(eq(sessions.userId, user.id));
    expect(await currentUser()).toBeUndefined();
    await enter((await addUser()).id); // cleans up old ones
    expect(await currentDb().select().from(sessions).where(eq(sessions.userId, user.id))).toEqual(
      [],
    );
  });

  it('pages for admins do not exist for others [A2]', async () => {
    await enter((await addUser({ userType: 'operations' })).id);
    await expect(requireUserWho('manageUsers')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    const admin = await addUser();
    await enter(admin.id);
    expect((await requireUserWho('manageUsers')).id).toBe(admin.id);
  });
});

describe('failed logins', () => {
  it('a wrong password, an unknown email and an unused invitation get the same answer', async () => {
    const user = await addUser();
    const invited = await addUser({ passwordHash: null });
    expect(await logIn(user.email, 'wrong')).toEqual(wrong);
    expect(await logIn('nobody@test.example')).toEqual(wrong);
    expect(await logIn(invited.email)).toEqual(wrong);
    expect(await logInAction({}, new FormData())).toEqual(wrong);
    expect(browser.cookies.size).toBe(0);
  });

  it('blocks an account after 5 failures from one address, even with the right password [L4]', async () => {
    const user = await addUser();
    for (let i = 0; i < LIMITS.accountFromAddress; i++)
      expect(await logIn(user.email, 'wrong')).toEqual(wrong);
    expect(await logIn(user.email)).toEqual(blocked);
    // The owner of the account can still log in from elsewhere.
    browser.headers = { 'x-forwarded-for': unique('address') };
    await expect(logIn(user.email)).rejects.toMatchObject(leadsTo('/portal'));
  });

  it('has the limits from the requirements [L4]', () => {
    expect(LIMITS).toEqual({ accountFromAddress: 5, address: 30, account: 50 });
  });

  it('does not count blocked attempts, so they cannot lock out the owner elsewhere', async () => {
    const [user, attacker] = [await addUser(), unique('address')];
    for (let i = 0; i < 5; i++) await checkLogin(user.email, 'wrong', attacker);
    for (let i = 0; i < 50; i++)
      expect(await checkLogin(user.email, 'wrong', attacker)).toBe('blocked');
    const mine = eq(loginAttempts.emailHash, scramble(user.email));
    expect(await currentDb().select().from(loginAttempts).where(mine)).toHaveLength(5);
    expect(await checkLogin(user.email, PASSWORD, unique('home'))).toMatchObject({
      userId: user.id,
    });
  });

  it('counts by the address our own server saw, not one the visitor made up', async () => {
    const user = await addUser();
    const real = unique('address');
    for (let i = 0; i < LIMITS.accountFromAddress; i++) {
      browser.headers = { 'x-forwarded-for': `made-up-${i}, ${real}` };
      await logIn(user.email, 'wrong');
    }
    browser.headers = { 'x-forwarded-for': `another, ${real}` };
    expect(await logIn(user.email)).toEqual(blocked);
  });

  it('works without a known address', async () => {
    browser.headers = {};
    expect(await logIn(unique('nobody'), 'wrong')).toEqual(wrong);
  });

  const failures = (
    count: number,
    values: { emailHash: string; addressHash: string },
    hoursAgo = 0,
  ) =>
    currentDb()
      .insert(loginAttempts)
      .values(
        Array.from({ length: count }, () => ({ ...values, attemptedAt: inHours(-hoursAgo) })),
      );

  it('blocks an address that tries many accounts', async () => {
    const [user, address] = [await addUser(), unique('address')];
    const values = { emailHash: 'others', addressHash: scramble(address) };
    await failures(LIMITS.address - 1, values);
    expect(await checkLogin(user.email, PASSWORD, address)).toMatchObject({ userId: user.id });
    await failures(1, values);
    expect(await checkLogin(user.email, PASSWORD, address)).toBe('blocked');
  });

  it('counts all IPv6 addresses of one connection together, and stores none readable', async () => {
    const user = await addUser();
    const group = Math.floor(Math.random() * 65_000 + 1).toString(16);
    for (let i = 1; i <= LIMITS.accountFromAddress; i++)
      expect(await checkLogin(user.email, 'wrong', `2001:db8:1:${group}::${i}`)).toBe('wrong');
    expect(await checkLogin(user.email, PASSWORD, `2001:db8:1:${group}:9::9`)).toBe('blocked');
    const mine = eq(loginAttempts.emailHash, scramble(user.email));
    const [stored] = await currentDb().select().from(loginAttempts).where(mine);
    expect(stored!.emailHash).not.toBe(fingerprint(user.email));
    expect(stored!.addressHash).toBe(scramble(`2001:db8:1:${group}::/64`));
    vi.stubEnv('SECRET_KEY', 'another secret');
    expect(scramble(user.email)).not.toBe(stored!.emailHash);
  });

  it('forgets attempts after a day, even when nobody logs in', async () => {
    const name = unique('old');
    await failures(1, { emailHash: name, addressHash: 'yesterday' }, 24.1);
    await failures(1, { emailHash: name, addressHash: 'today' }, 23.9);
    const every = vi.spyOn(globalThis, 'setInterval');
    await startCleaning();
    clearInterval(every.mock.results[0]!.value);
    expect(every).toHaveBeenCalledExactlyOnceWith(cleanUp, 3_600_000);
    const left = await currentDb()
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.emailHash, name));
    expect(left.map(({ addressHash }) => addressHash)).toEqual(['today']);
  });

  it('keeps running when old attempts cannot be deleted', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(currentDb(), 'delete').mockImplementation(() => {
      throw new Error('no connection');
    });
    await cleanUp();
    expect(log).toHaveBeenCalledWith('Old login attempts were not deleted:', 'no connection');
  });

  it('blocks an account that is tried from many addresses', async () => {
    const user = await addUser();
    const values = { emailHash: scramble(user.email), addressHash: 'others' };
    await failures(LIMITS.account - 1, values);
    expect(await checkLogin(user.email, PASSWORD, unique('a'))).toMatchObject({ userId: user.id });
    await failures(1, values);
    expect(await checkLogin(user.email, PASSWORD, unique('a'))).toBe('blocked');
  });

  it('ends the block after 15 minutes', async () => {
    const [user, address] = [await addUser(), unique('address')];
    const values = { emailHash: scramble(user.email), addressHash: scramble(address) };
    await failures(LIMITS.accountFromAddress, values, 0.24);
    expect(await checkLogin(user.email, PASSWORD, address)).toBe('blocked');
    await currentDb()
      .update(loginAttempts)
      .set({ attemptedAt: inHours(-0.26) })
      .where(eq(loginAttempts.addressHash, values.addressHash));
    expect(await checkLogin(user.email, PASSWORD, address)).toMatchObject({ userId: user.id });
    const left = await currentDb()
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.emailHash, values.emailHash));
    expect(left.map(({ successful }) => successful)).toEqual([true]);
  });

  it('a success clears the earlier typing mistakes', async () => {
    const [user, address] = [await addUser(), unique('address')];
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < LIMITS.accountFromAddress - 1; i++)
        expect(await checkLogin(user.email, 'wrong', address)).toBe('wrong');
      expect(await checkLogin(user.email, PASSWORD, address)).toMatchObject({ userId: user.id });
    }
  });

  it('many attempts at the same moment do not slip through', async () => {
    const [user, address] = [await addUser(), unique('address')];
    const results = await Promise.all(
      Array.from({ length: 20 }, () => checkLogin(user.email, 'wrong', address)),
    );
    expect(results.filter((result) => result === 'wrong').length).toBeLessThanOrEqual(
      LIMITS.accountFromAddress,
    );
  });
});

describe('lost access works at once', () => {
  it('a login that was checked just before a change does not survive it [L5, L6]', async () => {
    for (const change of [{ passwordHash: 'new' }, { disabledAt: new Date() }]) {
      const user = await addUser();
      const checked = await checkLogin(user.email, PASSWORD, unique('a'));
      if (typeof checked === 'string') throw new Error(checked);
      await currentDb().update(users).set(change).where(eq(users.id, user.id));
      expect(await startSession(checked)).toBe(false);
      expect(browser.cookies.size).toBe(0);
      expect(await currentDb().select().from(sessions).where(eq(sessions.userId, user.id))).toEqual(
        [],
      );
    }
  });

  it('a login waits for a password change that is being saved, and is then refused', async () => {
    const user = await addUser();
    const checked = await checkLogin(user.email, PASSWORD, unique('a'));
    if (typeof checked === 'string') throw new Error(checked);
    let login: Promise<boolean> | undefined;
    await currentDb().transaction(async (tx) => {
      await tx.update(users).set({ passwordHash: 'new' }).where(eq(users.id, user.id));
      login = startSession(checked);
      const first = await Promise.race([login, setTimeout(300, 'waiting')]);
      expect(first).toBe('waiting');
    });
    expect(await login).toBe(false);
    expect(await currentDb().select().from(sessions).where(eq(sessions.userId, user.id))).toEqual(
      [],
    );
  });

  it('logging in while the password changes ends without a login', async () => {
    const user = await addUser();
    const { link } = await newLink(await addUser(), user.id);
    const checked = await checkLogin(user.email, PASSWORD, unique('a'));
    if (typeof checked === 'string') throw new Error(checked);
    await Promise.all([
      choosePassword(link!.split('/').at(-1)!, 'a brand new password'),
      startSession(checked),
    ]);
    expect(await currentUser()).toBeUndefined();
  });

  it('disabling a user [L5]', async () => {
    const [admin, user] = [await addUser(), await addUser()];
    await enter(user.id);
    const cookie = browser.cookies.get('lederlink')!;
    await setDisabled(admin, user.id, true);
    expect(await currentUser()).toBeUndefined();
    expect(await logIn(user.email)).toEqual(wrong);
    await setDisabled(admin, user.id, false);
    browser.cookies.set('lederlink', cookie);
    expect(await currentUser(), 'the old session stays ended').toBeUndefined();
    await expect(logIn(user.email)).rejects.toMatchObject(leadsTo('/portal'));
  });

  it('switching off a brand or supplier [A4]', async () => {
    const [brand, supplier] = [await addBrand(), await addSupplier()];
    for (const [table, company, values] of [
      [brands, brand, { userType: 'brand', brandId: brand.id }],
      [suppliers, supplier, { userType: 'supplier', supplierId: supplier.id }],
    ] as const) {
      const user = await addUser(values);
      await enter(user.id);
      expect((await currentUser())?.id).toBe(user.id);
      await currentDb().update(table).set({ active: false }).where(eq(table.id, company.id));
      expect(await currentUser()).toBeUndefined();
      expect(await logIn(user.email)).toEqual(wrong);
    }
  });
});

describe('one-time links [L3, L6]', () => {
  const NEW = 'a brand new password';
  const tokenFor = async (userId: number) => {
    const { link } = await newLink(await addUser(), userId);
    expect(link).toMatch(/^http:\/\/localhost:3000\/connect\/password\/[\w-]{43}$/);
    return link!.split('/').at(-1)!;
  };
  const choose = (token: string, password = NEW, repeat = password) =>
    choosePasswordAction(token, {}, form({ password, repeat }));
  const gone = { error: 'This link no longer works. Ask us for a new one.' };

  it('an invitation lets a new user choose a password, once', async () => {
    const user = await addUser({ passwordHash: null });
    const token = await tokenFor(user.id);
    expect(await readLink(token)).toEqual({
      name: user.name,
      email: user.email,
      purpose: 'invitation',
    });
    await expect(choose(token)).rejects.toMatchObject(leadsTo('/connect?saved=1'));
    expect(await checkLogin(user.email, NEW, unique('a'))).toMatchObject({ userId: user.id });
    expect(await choose(token, 'another password')).toEqual(gone);
    expect(await readLink(token)).toBeUndefined();
    expect(await checkLogin(user.email, NEW, unique('a'))).toMatchObject({ userId: user.id });
  });

  it('a reset ends all earlier logins', async () => {
    const user = await addUser();
    await enter(user.id);
    const token = await tokenFor(user.id);
    expect((await readLink(token))?.purpose).toBe('reset');
    expect(await choosePassword(token, NEW)).toBe(true);
    expect(await currentUser()).toBeUndefined();
    expect(await checkLogin(user.email, PASSWORD, unique('a'))).toBe('wrong');
  });

  it('is valid for 7 days as an invitation and 24 hours as a reset', async () => {
    for (const [passwordHash, hours] of [
      [null, 168],
      ['unused', 24],
    ] as const) {
      const user = await addUser({ passwordHash });
      const token = await tokenFor(user.id);
      const mine = eq(oneTimeLinks.tokenHash, fingerprint(token));
      const [link] = await currentDb().select().from(oneTimeLinks).where(mine);
      expect((link!.expiresAt.getTime() - Date.now()) / 3_600_000).toBeCloseTo(hours, 1);
      await currentDb().update(oneTimeLinks).set({ expiresAt: new Date() }).where(mine);
      expect(await readLink(token)).toBeUndefined();
      expect(await choose(token)).toEqual(gone);
    }
  });

  it('a new link cancels the earlier one, and disabling cancels all', async () => {
    const user = await addUser();
    const [first, second] = [await tokenFor(user.id), await tokenFor(user.id)];
    expect(await readLink(first)).toBeUndefined();
    expect(await readLink(second)).toBeDefined();
    const admin = await addUser();
    await setDisabled(admin, user.id, true);
    await setDisabled(admin, user.id, false);
    expect(await readLink(second)).toBeUndefined();
  });

  it('does not work for a disabled user', async () => {
    const user = await addUser();
    const token = await tokenFor(user.id);
    await currentDb().update(users).set({ disabledAt: new Date() }).where(eq(users.id, user.id));
    expect(await choosePassword(token, NEW)).toBe(false);
  });

  it('used twice at the same moment, only one password wins', async () => {
    const token = await tokenFor((await addUser()).id);
    const results = await Promise.all([
      choosePassword(token, NEW),
      choosePassword(token, `${NEW} 2`),
    ]);
    expect(results.sort()).toEqual([false, true]);
  });

  it('refuses short, long or different passwords and keeps the link', async () => {
    const token = await tokenFor((await addUser()).id);
    const length = { error: 'Use 12 to 200 characters.' };
    expect(await choose(token, 'x'.repeat(11))).toEqual(length);
    expect(await choose(token, 'x'.repeat(201))).toEqual(length);
    expect(await choosePasswordAction(token, {}, new FormData())).toEqual(length);
    expect(await choose(token, NEW, `${NEW}.`)).toEqual({
      error: 'The two passwords are different.',
    });
    expect(await readLink(token)).toBeDefined();
    await expect(choose(token, 'x'.repeat(12))).rejects.toMatchObject(leadsTo('/connect?saved=1'));
  });
});
