import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const PAGES = [
  '/',
  '/about',
  '/products',
  '/approach',
  '/economics',
  '/contact',
  '/connect',
  '/legal/notice',
  '/legal/privacy',
  '/legal/cookies',
  '/legal/terms',
  '/missing',
];
const slide = (page: Page, name: string) =>
  expect(page.locator('.slide.shown')).toContainText(name);

for (const path of PAGES) {
  test(`${path} is accessible, fits the screen and sets no cookies [W5, W8]`, async ({
    page,
    context,
    baseURL,
  }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (/Content Security Policy/i.test(message.text())) problems.push(message.text());
    });
    page.on('request', (request) => {
      if (!request.url().startsWith(baseURL!) && !request.url().startsWith('data:'))
        problems.push(`outside request: ${request.url()}`);
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await context.cookies()).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('home page changes on scroll, keys and buttons [W2]', async ({ page, isMobile }) => {
  await page.goto('/');
  await slide(page, 'Product');
  if (!isMobile) {
    await page.mouse.move(300, 300);
    await page.mouse.wheel(0, 120);
    await slide(page, 'Strategic');
  } else {
    await page.getByRole('button', { name: 'Next slide' }).click();
    await slide(page, 'Strategic');
  }
  await page.keyboard.press('ArrowDown');
  await slide(page, 'traceability');
  await page.getByRole('button', { name: 'Responsible sourcing' }).click();
  await slide(page, 'Responsible');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('home page buttons and text do not overlap', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Product', 'Strategic', 'traceability', 'excellence', 'Responsible']) {
    await slide(page, name);
    await page.waitForTimeout(1000); // the text moves into place
    const [text, explore, enquiry] = await Promise.all(
      ['.slide.shown .slide-copy', '.explore', '.enquiry'].map((part) =>
        page.locator(part).boundingBox(),
      ),
    );
    expect(text!.y + text!.height, `${name}: text above button`).toBeLessThanOrEqual(explore!.y);
    expect(enquiry!.y + enquiry!.height, `${name}: link above text`).toBeLessThanOrEqual(text!.y);
    await page.keyboard.press('ArrowDown');
  }
});

test('menu opens, traps Escape and leads to a page [W1]', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await menu.getByRole('link', { name: 'About us' }).click();
  await expect(page).toHaveURL('/about');
  await expect(page).toHaveTitle('About us | Lederlink');
  await expect(menu).toBeHidden();
});

test('panel details can be opened and read', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More about product development' }).click();
  await expect(
    page.getByRole('dialog').getByText('Ideas become successful products through'),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations).toEqual([]);
});

test('simulator compares countries [S1, S4, S5]', async ({ page }) => {
  await page.goto('/economics');
  const result = page.locator('.answer h2');
  await expect(result).toHaveText('India lands €1.20 per unit below China');
  await page.getByRole('button', { name: 'With EU-India deal' }).click();
  await expect(result).toHaveText('India lands €2.74 per unit below China');
  await page
    .getByRole('combobox', { name: 'Product' })
    .selectOption({ label: 'Leather jacket (HS 4203 10)' });
  await expect(result).toHaveText('India lands €3.96 per unit below China');
  await page.getByLabel('Same production cost in every country').uncheck();
  await page.getByLabel('India, cost per unit (€)').fill('80');
  await expect(result).toHaveText('India lands €18.96 per unit below China');
});

test('pages are sent with the security headers', async ({ request }) => {
  for (const path of ['/', '/economics', '/missing']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
  }
});

for (const [width, height] of [
  [375, 553],
  [360, 560],
  [320, 568],
  [412, 620],
  [700, 620],
  [568, 340],
  [667, 375],
  [640, 360],
  [844, 390],
  [932, 430],
  [720, 450],
] as const) {
  test(`home page works on small screens, ${width}x${height} [W5]`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    for (const name of ['Product', 'Strategic', 'traceability', 'excellence', 'Responsible']) {
      await slide(page, name);
      const box = async (part: string) => (await page.locator(part).boundingBox())!;
      const text = await box('.slide.shown .slide-copy');
      for (const part of ['.enquiry', '.burger', '.explore', '.cue', '.arrows', '.dots']) {
        const { x, y, width: wide, height: tall } = await box(part);
        expect(x, `${name}: ${part} starts on screen`).toBeGreaterThanOrEqual(0);
        expect(x + wide, `${name}: ${part} ends on screen`).toBeLessThanOrEqual(width);
        expect(y, `${name}: ${part} starts on screen`).toBeGreaterThanOrEqual(0);
        expect(y + tall, `${name}: ${part} ends on screen`).toBeLessThanOrEqual(height);
      }
      const [logo, link] = [await box('.stage-text .logo i'), await box('.enquiry')];
      expect(logo.x + logo.width, `${name}: logo beside link`).toBeLessThanOrEqual(link.x);
      const parts = ['.stage-top', '.dots', '.arrows'];
      for (const [one, other] of [
        [0, 1],
        [0, 2],
        [1, 2],
      ] as const) {
        const [a, b] = [await box(parts[one]!), await box(parts[other]!)];
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${name}: ${parts[one]} and ${parts[other]} do not overlap`).toBe(true);
      }
      const [enquiry, explore] = [await box('.enquiry'), await box('.explore')];
      expect(enquiry.y + enquiry.height, `${name}: link above text`).toBeLessThanOrEqual(text.y);
      expect(text.y + text.height, `${name}: text above button`).toBeLessThanOrEqual(explore.y);
      await page.keyboard.press('ArrowDown');
    }
  });
}

test('home page scrolls where it cannot fit [W5]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 }); // a computer at 400% zoom
  await page.goto('/');
  await page.keyboard.press('End');
  await expect(page.getByRole('button', { name: 'Next slide' })).toBeInViewport();
  await slide(page, 'Product');
});

test('nothing moves when the visitor asked for less motion [W5]', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const style = (part: string) =>
    page
      .locator(part)
      .first()
      .evaluate((element) => {
        const { transitionDuration, animationName } = getComputedStyle(element);
        return [transitionDuration, animationName];
      });
  for (const part of ['.slide-copy span', '.circle', '.photo', '.photo img']) {
    expect(await style(part), part).toEqual(['0s', 'none']);
  }
  await page.getByRole('button', { name: 'Open menu' }).click();
  expect(await style('dialog[open]')).toEqual(['0s', 'none']);
});

test('the answer of the simulator stays in view on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/economics');
  await page.getByRole('button', { name: 'With EU-India deal' }).click();
  await expect(page.getByText('India lands €2.74 per unit below China')).toBeInViewport();
});

test('a finger scrolls the home page exactly where it does not fit [W5]', async ({ page }) => {
  await page.goto('/');
  for (const [width, height, touch] of [
    [375, 500, 'pan-y pinch-zoom'],
    [320, 256, 'pan-y pinch-zoom'],
    [600, 330, 'pan-y pinch-zoom'],
    [375, 553, 'pinch-zoom'],
    [700, 620, 'pinch-zoom'],
    [390, 844, 'pinch-zoom'],
    [667, 375, 'pinch-zoom'],
    [1280, 720, 'pinch-zoom'],
  ] as const) {
    await page.setViewportSize({ width, height });
    const stage = await page.locator('.stage').evaluate((element) => ({
      fits: element.clientHeight <= window.innerHeight,
      touch: getComputedStyle(element).touchAction,
    }));
    expect(stage, `${width}x${height}`).toEqual({ fits: touch === 'pinch-zoom', touch });
  }
});

for (const [width, height] of [
  [390, 844],
  [320, 568],
  [844, 390],
] as const) {
  test(`the answer never covers the active field, ${width}x${height} [W5]`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/economics');
    await page.getByRole('combobox', { name: 'Product' }).focus();
    for (let step = 0; step < 7; step++) {
      const [active, answer] = await page.evaluate(() =>
        [document.activeElement!, document.querySelector('.answer')!].map((element) => {
          const { top, bottom } = element.getBoundingClientRect();
          return { top, bottom, name: element.outerHTML.slice(0, 80) };
        }),
      );
      expect(active!.bottom, active!.name).toBeLessThanOrEqual(answer!.top);
      expect(active!.top, active!.name).toBeGreaterThanOrEqual(0);
      if (
        await page
          .getByLabel('Production cost per unit (€)')
          .evaluate((e) => e === document.activeElement)
      )
        return;
      await page.keyboard.press('Tab');
    }
    throw new Error('The last field was never reached');
  });
}

test('logo and login do not touch on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/about');
  const logo = (await page.locator('header .logo i').boundingBox())!;
  const login = (await page.getByRole('link', { name: 'Client login' }).boundingBox())!;
  expect(logo.x + logo.width + 8).toBeLessThanOrEqual(login.x);
  expect(login.height).toBeLessThan(50); // one line
});

for (const [height, upChanges] of [
  [667, true],
  [553, true],
  [480, false],
] as const) {
  test(`swiping works on a phone of 375x${height} [W2, W5]`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height }, hasTouch: true });
    const page = await context.newPage();
    const finger = await context.newCDPSession(page);
    const drag = async (from: [number, number], to: [number, number]) => {
      const at = (part: number) => ({
        x: from[0] + (to[0] - from[0]) * part,
        y: from[1] + (to[1] - from[1]) * part,
      });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] });
      for (const part of [0.2, 0.4, 0.6, 0.8, 1]) {
        await finger.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [at(part)],
        });
      }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await page.goto('/');
    await slide(page, 'Product');
    await drag([300, 200], [100, 200]);
    await slide(page, 'Strategic');
    await drag([200, 300], [200, 120]);
    if (upChanges) {
      await slide(page, 'traceability');
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    } else {
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await slide(page, 'Strategic');
    }
    await context.close();
  });
}
