import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: true,
  // Some tests log in three people. A busy computer must not look like a mistake in the code.
  timeout: 90_000,
  reporter: 'list',
  use: { baseURL: url, channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    // Built with one name and started with another: settings must not be baked in [W6].
    command:
      'node scripts/demo.mjs --fresh && COMPANY_NAME="Name at build" npm run build && COMPANY_NAME="Name at start" npm run start -- -p 3100 -H 127.0.0.1',
    // Its own database and folder, so tests never touch the data you work with.
    env: {
      DATABASE_URL: 'postgres://lederlink@127.0.0.1:5433/lederlink_browser_test',
      UPLOAD_DIR: './test-results/uploads',
    },
    url: `${url}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
