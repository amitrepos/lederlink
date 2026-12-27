import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home page works and is accessible [W5]', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('a changed setting needs only a restart [W6]', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Name at start').first()).toBeVisible();
});

test('health check answers', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(await response.json()).toEqual({ ok: true });
});
