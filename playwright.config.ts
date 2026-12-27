import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: url, channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    // Built with one name and started with another: settings must not be baked in [W6].
    command:
      'COMPANY_NAME="Name at build" npm run build && COMPANY_NAME="Name at start" npm run start -- -p 3100 -H 127.0.0.1',
    url: `${url}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
