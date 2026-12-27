import { expect, test } from '@playwright/test';

// These pages have a fixed address, so Next.js would build them in advance if it could.
for (const path of ['/about', '/contact', '/economics']) {
  test(`${path}: a changed setting needs only a restart [W6]`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('footer')).toContainText('Name at start');
  });
}

test('health check answers', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(await response.json()).toEqual({ ok: true });
});
