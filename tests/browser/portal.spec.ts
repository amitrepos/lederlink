import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Users and orders come from scripts/demo.mjs, in a database only for these tests.
const PASSWORD = readFileSync('scripts/demo.mjs', 'utf8').match(/PASSWORD = '(.+)'/)![1]!;

async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/connect');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}
const logInAs = async (page: Page, who: string) => {
  await logIn(page, `${who}@demo.example`);
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();
};
const visitor = async (browser: Browser) => (await browser.newContext()).newPage();

const PEOPLE = [
  { who: 'admin', sees: ['LL-2038', 'LL-2041', 'LL-2044'], hidden: [] },
  { who: 'operations', sees: ['LL-2038', 'LL-2041', 'LL-2044'], hidden: [] },
  { who: 'nord', sees: ['LL-2038', 'LL-2041'], hidden: ['Factory', 'Supplier', 'Sued'] },
  { who: 'sued', sees: ['LL-2044'], hidden: ['Factory', 'Supplier', 'Nord'] },
  { who: 'chennai', sees: ['LL-2038', 'LL-2044'], hidden: ['Brand', 'N-1001', 'S-77', 'Hanoi'] },
  { who: 'hanoi', sees: ['LL-2041'], hidden: ['Brand', 'N-1002', 'Chennai'] },
];

for (const { who, sees, hidden } of PEOPLE) {
  test(`${who} sees only their own orders [P1, P2, P4]`, async ({ page }) => {
    await logInAs(page, who);
    for (const number of ['LL-2038', 'LL-2041', 'LL-2044']) {
      const own = sees.includes(number);
      await page.goto('/portal/orders');
      await expect(page.getByText(number)).toHaveCount(own ? 1 : 0);
      const list = await page.content();
      await page.goto(`/portal/orders/${number}`);
      if (own) await expect(page.getByText('Made in')).toBeVisible();
      else await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
      // Everything the browser received, also what is not visible on screen.
      const received = `${list}${await page.content()}`;
      for (const name of hidden) expect(received, `${number}: ${name}`).not.toContain(name);
    }
    if (who === 'admin') return;
    for (const path of ['users', 'users/1', 'companies', 'history']) {
      await page.goto(`/portal/${path}`);
      await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
    }
  });
}

test('an admin invites a brand user, who can then log in, until disabled [L1, L3, L5]', async ({
  page,
  browser,
}, { project }) => {
  const name = `Kim ${project.name} ${Date.now()}`;
  const email = `${name.replaceAll(' ', '.')}@demo.example`.toLowerCase();
  const password = 'a password chosen by Kim';
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Users' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('combobox', { name: 'Brand' }).selectOption('Brand Nord');
  await page.getByRole('button', { name: 'Add user' }).click();
  const link = new URL(await page.getByLabel(/Copy this link now/).inputValue()).pathname;

  const kim = await visitor(browser);
  await kim.goto(link);
  expect((await new AxeBuilder({ page: kim }).analyze()).violations).toEqual([]);
  await kim.getByLabel('New password').fill(password);
  await kim.getByLabel('The same password again').fill(`${password}!`);
  await kim.getByRole('button', { name: 'Save password' }).click();
  await expect(kim.getByText('The two passwords are different.')).toBeVisible();
  await kim.getByLabel('The same password again').fill(password);
  await kim.getByRole('button', { name: 'Save password' }).click();
  await expect(kim.getByText('Your password is saved')).toBeVisible();
  await logIn(kim, email, password);
  await expect(kim.getByText('LL-2038')).toBeVisible();

  const second = await visitor(browser);
  await second.goto(link);
  await expect(second.getByText('This link no longer works')).toBeVisible();

  await page.getByRole('link', { name }).click();
  await page.getByRole('button', { name: 'Disable account' }).click();
  await expect(page.getByRole('button', { name: 'Enable account' })).toBeVisible();
  await kim.goto('/portal/orders');
  await expect(kim.getByRole('button', { name: 'Log in' })).toBeVisible();

  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByText(`Disabled user ${name}`)).toBeVisible();
  await expect(page.getByText(`Created user ${name}`)).toBeVisible();
});

test('adding a supplier user and then a brand user gives each the right access [A1]', async ({
  page,
}, { project }) => {
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Users' }).click();
  const people = [
    { type: 'Supplier', company: 'Supplier Hanoi' },
    { type: 'Brand', company: 'Brand Sued' },
  ];
  for (const { type, company } of people) {
    const name = `${type} person ${project.name} ${Date.now()}`;
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Email').fill(`${name.replaceAll(' ', '.')}@demo.example`);
    // For the second person the list is left as it is: it must already say "Brand".
    if (type === 'Supplier') await page.getByLabel('User type').selectOption(type);
    await page.getByRole('combobox', { name: type, exact: true }).selectOption(company);
    await page.getByRole('button', { name: 'Add user' }).click();
    await expect(page.getByText(`${name} was added`)).toBeVisible();
    await expect(page.getByRole('row', { name })).toContainText(`${type}, ${company}`);
  }
});

test('a dropped connection keeps what was typed', async ({ page, context }) => {
  await page.goto('/connect');
  await page.getByLabel('Email').fill('nord@demo.example');
  await page.getByLabel('Password').fill(PASSWORD);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText(/Check your connection and try again/)).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('nord@demo.example');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeFocused();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();
});

test('an admin adds a supplier with a factory', async ({ page }, { project }) => {
  const name = `Supplier ${project.name} ${Date.now()}`;
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Brands and suppliers' }).click();
  await page.getByText('Add a supplier').click();
  const form = page.locator('details[open] form');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Country').fill('India');
  await form.getByRole('button', { name: 'Add supplier' }).click();
  await expect(page.getByText(`${name} was added`)).toBeVisible();
  await page.reload();
  const entry = page.locator('details', { hasText: name }).first();
  await entry.locator('summary').first().click();
  await entry.getByText('Add a factory').click();
  const factory = entry.locator('details.add form');
  await factory.getByLabel('Name').fill('Factory 1');
  await factory.getByLabel('City').fill('Kanpur');
  await factory.getByLabel('Country').fill('India');
  await factory.getByRole('button', { name: 'Add factory' }).click();
  await expect(entry.getByText('Kanpur, India')).toBeVisible();
});

test('wrong passwords are refused and then blocked [L4]', async ({ page }, { project }) => {
  const email = `nobody.${project.name}.${Date.now()}@demo.example`;
  await logIn(page, email, 'wrong');
  for (let i = 1; i < 5; i++) {
    await expect(page.getByText('The email or password is wrong.')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue(email);
    const answered = page.waitForResponse((response) => response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Log in' }).click();
    await answered;
  }
  await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Too many attempts. Try again in 15 minutes.')).toBeVisible();
});

test('logging out ends access, also with the back button', async ({ page }) => {
  await logInAs(page, 'nord');
  await page.goto('/portal/orders/LL-2038');
  const cookies = await page.context().cookies();
  expect(cookies).toMatchObject([{ httpOnly: true, sameSite: 'Lax' }]);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.goBack();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('portal pages are accessible and fit the screen [W5]', async ({ page }) => {
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Users' }).click();
  const user = await page.getByRole('link', { name: 'Demo Nord' }).getAttribute('href');
  for (const path of ['orders', 'orders/LL-2038', 'users', 'companies', 'history', 'missing']) {
    await check(`/portal/${path}`);
  }
  await check(user!);

  async function check(path: string) {
    await page.goto(path);
    for (const entry of await page.locator('details > summary:visible').all()) await entry.click();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, path).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect((await new AxeBuilder({ page }).analyze()).violations, path).toEqual([]);
  }
});

test('harmful code slipped into a page does not run', async ({ page }) => {
  await page.route('**/connect', async (route) => {
    const response = await route.fetch();
    const harmful = `<script>window.name += 'script'</script><img src="x:" onerror="window.name += 'image'">`;
    const body = (await response.text()).replace('</main>', `${harmful}</main>`);
    expect(body).toContain(harmful);
    await route.fulfill({ response, body });
  });
  const refused: string[] = [];
  page.on('console', (message) => refused.push(message.text()));
  await page.goto('/connect');
  await expect
    .poll(() => refused.filter((text) => /Content Security Policy/i.test(text)).length)
    .toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => window.name)).toBe('');
});
