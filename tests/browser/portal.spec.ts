import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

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
  // Checking a password is slow on purpose, and slower still while other tests run.
  const orders = page.getByRole('heading', { level: 1, name: 'Orders' });
  await expect(orders).toBeVisible({ timeout: 15_000 });
};
const visitor = async (browser: Browser) => (await browser.newContext()).newPage();

/** For Brand Sued at the factory in Hanoi, starting today. */
async function addOrder(page: Page, item: string) {
  await page.getByRole('link', { name: 'New order', exact: true }).click();
  await page.getByRole('combobox', { name: 'Brand' }).selectOption('Brand Sued');
  await page
    .getByLabel('Factory')
    .selectOption({ label: 'Factory Hanoi 1, Hanoi (Supplier Hanoi)' });
  await page.getByLabel('Product type').selectOption('Small leather goods');
  await page.getByLabel('Item').fill(item);
  await page.getByLabel('Quantity').fill('250');
  const today = new Date().toISOString().slice(0, 10);
  await page.getByLabel('Start date').fill(today);
  await page.getByRole('button', { name: 'Create order' }).click();
  await expect(page.getByRole('heading', { level: 1, name: item })).toBeVisible();
}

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
      await expect(page.locator('.orders').getByText(number)).toHaveCount(own ? 1 : 0);
      if (!own) await expect(page.getByText(number)).toHaveCount(0);
      const list = await page.content();
      await page.goto(`/portal/orders/${number}`);
      if (own) await expect(page.getByText('Made in')).toBeVisible();
      else await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
      // Everything the browser received, also what is not visible on screen.
      const received = `${list}${await page.content()}`;
      for (const name of hidden) expect(received, `${number}: ${name}`).not.toContain(name);
    }
    if (who === 'admin') return;
    const setup = ['updates', 'orders/new', 'orders/LL-2041/edit', 'import', 'attention'];
    const staff = who === 'operations' ? [] : setup;
    const report = ['chennai', 'hanoi'].includes(who) ? ['report'] : [];
    const admin = ['users', 'users/1', 'companies', 'history', 'stages', 'rates'];
    for (const path of [...admin, ...staff, ...report]) {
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
  await page.getByRole('link', { name: 'Users', exact: true }).click();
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

  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByText(`Disabled user ${name}`)).toBeVisible();
  await expect(page.getByText(`Created user ${name}`)).toBeVisible();
});

test('adding a supplier user and then a brand user gives each the right access [A1]', async ({
  page,
}, { project }) => {
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Users', exact: true }).click();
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
  await page.getByRole('link', { name: 'Brands and suppliers', exact: true }).click();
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

for (const path of [
  'orders',
  'orders?show=finished',
  'orders/LL-2038',
  'orders/LL-2038/edit',
  'orders/new',
  'updates',
  'import',
  'report',
  'report?brand=1',
  'attention',
  'stages',
  'rates',
  'users',
  'users/1',
  'companies',
  'history',
  'missing',
])
  test(`portal page ${path} is accessible and fits the screen [W5]`, async ({ page }) => {
    await logInAs(page, 'admin');
    await page.goto(`/portal/${path}`);
    for (const entry of await page.locator('details > summary:visible').all()) await entry.click();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

test('an order goes from staff to supplier, through the check, to the brand [O1, U1-U4, P3]', async ({
  page: staff,
  browser,
}, { project }) => {
  const item = `Belt ${project.name} ${Date.now()}`;
  await logInAs(staff, 'operations');
  await addOrder(staff, item);
  const path = new URL(staff.url()).pathname;
  const number = path.split('/').at(-1)!;

  const supplier = await visitor(browser);
  await logInAs(supplier, 'hanoi');
  await supplier.getByRole('link', { name: item }).click();
  await supplier.getByLabel('What happened?').fill('Confirmed at Factory Hanoi 1');
  await supplier.getByLabel(/is complete/).check();
  await supplier.getByRole('button', { name: 'Send for checking' }).click();
  await expect(supplier.getByText('Being checked by Lederlink')).toBeVisible();
  await expect(supplier.getByLabel('What happened?')).toHaveValue('');

  const brand = await visitor(browser);
  await logInAs(brand, 'sued');
  await brand.goto(path);
  await expect(brand.getByText('No updates yet.')).toBeVisible();

  await staff.goto('/portal/updates');
  const entry = staff.getByRole('region', { name: `Update for ${number}` });
  await entry.getByRole('button', { name: 'Verify' }).click();
  await expect(entry.getByText(/contains the name of the factory/)).toBeVisible();
  await entry.getByText('Send back', { exact: true }).click();
  await entry.getByLabel('What should be corrected?').fill('Leave out the name');
  await entry.getByRole('button', { name: 'Send back to the supplier' }).click();
  await expect(entry).toHaveCount(0);

  await supplier.reload();
  await expect(supplier.getByText('Sent back: Leave out the name')).toBeVisible();
  const correction = supplier.getByRole('region', { name: 'Correct and send again' });
  await expect(correction.getByLabel(/is complete/)).toBeChecked();
  await correction.getByLabel('What happened?').fill('Order confirmed');
  await correction.getByRole('button', { name: 'Send corrected update' }).click();
  await expect(correction).toHaveCount(0);

  await staff.reload();
  await entry.getByRole('button', { name: 'Verify' }).click();
  await expect(entry).toHaveCount(0);
  const confirmation = staff.getByText('Verified. The brand can see it now.');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toBeFocused();

  await brand.reload();
  await expect(brand.getByText('Order confirmed complete')).toBeVisible();
  await expect(brand.getByText('Now: Sample approved')).toHaveCount(0);
  await expect(brand.locator('[aria-current=step]')).toContainText('Sample approved');
  const received = await brand.content();
  for (const hidden of ['Factory Hanoi', 'Supplier Hanoi', 'Leave out', 'Sent back'])
    expect(received).not.toContain(hidden);
});

test('an admin cancels and reopens an order', async ({ page }, { project }) => {
  await logInAs(page, 'admin');
  await addOrder(page, `Bag to cancel ${project.name} ${Date.now()}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit order', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reopen order' }).click();
  await expect(page.getByRole('link', { name: 'Edit order', exact: true })).toBeVisible();
});

test('two people edit the same order: the later save does not undo the first', async ({
  page: first,
  browser,
}, { project }) => {
  await logInAs(first, 'operations');
  await addOrder(first, `Case ${project.name} ${Date.now()}`);
  await first.getByRole('link', { name: 'Edit order', exact: true }).click();
  await expect(first.getByRole('heading', { name: 'Edit order' })).toBeVisible();
  const second = await visitor(browser);
  await logInAs(second, 'admin');
  await second.goto(first.url());

  const save = async (page: Page, quantity: string) => {
    await page.getByLabel('Quantity').fill(quantity);
    await page.getByRole('button', { name: 'Save' }).click();
  };
  await save(first, '300');
  await expect(first.getByText('Saved', { exact: true })).toBeVisible();
  const warning = second.getByText('Someone changed this in the meantime');
  await save(second, '400');
  await expect(warning).toBeVisible();
  // Pressing again must not get past the warning, although the page has read its data again.
  const answer = second.waitForResponse((response) => response.request().method() === 'POST');
  await save(second, '400');
  await answer;
  await expect(second.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(warning).toBeVisible();

  // Someone's own next save is fine, without a reload.
  await save(first, '350');
  await expect(first.getByRole('button', { name: 'Save' })).toBeVisible();
  await first.reload();
  await expect(first.getByLabel('Quantity')).toHaveValue('350');
  await second.reload();
  await save(second, '400');
  await expect(second.getByText('Saved', { exact: true })).toBeVisible();
});

test('an admin adds a product type and changes its stages [O2, O3]', async ({ page }, {
  project,
}) => {
  const name = `Type ${project.name} ${Date.now()}`;
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Stages', exact: true }).click();
  await page.getByText('Add a product type').click();
  await page.locator('details[open]').getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Add product type' }).click();
  await expect(page.getByText(`${name} was added`)).toBeVisible();
  await page.reload();
  await page.getByText(name).click();
  const list = page.locator('details[open]');
  await list.getByRole('button', { name: 'Remove Finishing' }).click();
  await list.getByRole('button', { name: 'Move up Cutting' }).click();
  await list.getByLabel('Day').nth(2).fill('1');
  await list.getByRole('button', { name: 'Save stages' }).click();
  await expect(list.getByText(/“Cutting” \(day 1\) cannot be planned before/)).toBeVisible();
  await list.getByLabel('Day').nth(2).fill('30');
  await list.getByRole('button', { name: 'Save stages' }).click();
  await expect(list.getByText('Saved. New orders use this list.')).toBeVisible();
  await list.getByLabel('Day').nth(2).fill('31');
  await list.getByRole('button', { name: 'Save stages' }).click();
  await expect(list.getByRole('button', { name: 'Save stages' })).toBeVisible();
  await expect(list.getByText('Saved. New orders use this list.')).toBeVisible();
  await page.reload();
  await expect(page.locator('summary', { hasText: name })).toContainText('7 stages');
});

test('a changed duty rate shows on the website as not checked, until it is [S7]', async ({ page }, {
  project,
}) => {
  // Each project has its own country, because both run at the same time.
  const country = project.name === 'phone' ? 'Pakistan' : 'Bangladesh';
  await logInAs(page, 'admin');
  await page.getByRole('link', { name: 'Duty rates', exact: true }).click();
  const entry = page
    .locator('section', { has: page.getByRole('heading', { name: 'Leather wallet' }) })
    .locator('details', { hasText: country })
    .first();
  await entry.locator('summary').click();
  await entry.getByLabel('Duty today, in %').fill('1.5');
  await entry.getByRole('button', { name: 'Save rate' }).click();
  await expect(entry.locator('summary')).toContainText('1.5% today');
  await expect(entry.locator('summary')).toContainText('Not checked yet');
  await entry.getByLabel(/I have checked this rate/).check();
  await entry.getByRole('button', { name: 'Save rate' }).click();
  await expect(entry.locator('summary')).toContainText('Checked');
  await expect(entry.getByLabel(/I have checked this rate/)).not.toBeChecked();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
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

test('orders from a file of the brand are checked first, then saved [I1, I3, I4]', async ({
  page,
}, { project }) => {
  const item = `Import ${project.name} ${Date.now()}`;
  const lines = `Style;Pieces;PO\n${item};1.200;P-1\n${item} two;many;P-1\n`;
  await logInAs(page, 'operations');
  await page.getByRole('link', { name: 'Import', exact: true }).click();
  const form = page.getByRole('region', { name: 'From Excel or CSV' });
  await form.getByLabel('Brand').selectOption('Brand Sued');
  await form
    .getByLabel(/^File/)
    .setInputFiles({ name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from(lines) });
  await form.getByRole('button', { name: 'Show preview' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'orders.csv' })).toBeVisible();
  await expect(page.getByLabel('Quantity')).toHaveValue('Pieces');
  await page.getByLabel('Factory for these orders').selectOption({ index: 1 });
  await page.getByLabel('Product type, if the row has none').selectOption('Small leather goods');
  await page.getByRole('button', { name: 'Show preview' }).click();
  const check = page.getByRole('region', { name: 'Check and save' });
  await expect(check.getByText('The quantity is not a whole number')).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await check.getByRole('button', { name: 'Save 1 order' }).click();
  await expect(check.getByText(/choose to leave these rows out/)).toBeVisible();
  await check.getByLabel('Leave out the 1 row with errors').check();
  await check.getByRole('button', { name: 'Save 1 order' }).click();
  await expect(page.getByText('Saved: 1 new order, 0 changed, 1 left out.')).toBeVisible();
  await expect(page.getByText('The orders are saved')).toBeFocused();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByText(item, { exact: true })).toBeVisible();
  await expect(page.getByText(`${item} two`)).toHaveCount(0);
});

test('photos reach the brand only after the check, documents only when shared [U1, R1, P3]', async ({
  page: staff,
  browser,
}, { project }) => {
  const item = `Photo ${project.name} ${Date.now()}`;
  await logInAs(staff, 'operations');
  await addOrder(staff, item);
  const path = new URL(staff.url()).pathname;
  const buffer = await sharp({
    create: { width: 60, height: 40, channels: 3, background: '#8a5a33' },
  })
    .jpeg()
    .toBuffer();

  const supplier = await visitor(browser);
  await logInAs(supplier, 'hanoi');
  await supplier.goto(path);
  await supplier.getByLabel('What happened?').fill('Leather is cut');
  await supplier
    .getByLabel(/^Photos/)
    .setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
  await supplier.getByRole('button', { name: 'Send for checking' }).click();
  await expect(supplier.getByText('Being checked by Lederlink')).toBeVisible();
  const photo = supplier.locator('main img');
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  const address = (await photo.getAttribute('src'))!;

  const brand = await visitor(browser);
  await logInAs(brand, 'sued');
  expect((await brand.request.get(address)).status()).toBe(404);

  await staff.goto('/portal/updates');
  const entry = staff.getByRole('region', { name: `Update for ${path.split('/').at(-1)}` });
  await expect(entry.locator('img')).toHaveCount(1);
  await entry.getByRole('button', { name: 'Verify' }).click();
  await expect(entry).toHaveCount(0);
  expect((await brand.request.get(address)).status()).toBe(200);

  await staff.goto(path);
  await staff.getByText('Add a document').click();
  await staff.getByLabel('What is it?').selectOption('Sample report');
  await staff.getByLabel(/^File/).setInputFiles({
    name: 'Factory Hanoi 1.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 made up'),
  });
  await staff.getByRole('button', { name: 'Add document' }).click();
  await expect(staff.getByText('Sample report was added')).toBeVisible();
  await brand.goto(path);
  await expect(brand.locator('main img')).toHaveCount(1);
  await expect(brand.getByText('Sample report')).toHaveCount(0);
});

test('an export and a printed report contain only what the brand may see [E1, E2]', async ({
  page,
}) => {
  await logInAs(page, 'nord');
  const started = page.waitForEvent('download');
  await page.getByRole('link', { name: 'CSV', exact: true }).click();
  const text = readFileSync(await (await started).path(), 'utf8');
  expect(text).toContain('LL-2038');
  for (const hidden of ['Factory', 'LL-2044']) expect(text).not.toContain(hidden);
  await page.getByRole('link', { name: 'Status report', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Status report for Brand Nord' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
  expect(await page.content()).not.toContain('Factory');
});
