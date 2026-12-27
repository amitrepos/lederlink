import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout from '@/app/layout';
import HomePage from '@/app/page';
import { register } from '@/instrumentation';

beforeEach(() => {
  process.loadEnvFile('.env.example');
});

describe('app shell', () => {
  it('shows the company name and email from the settings [W6]', () => {
    vi.stubEnv('COMPANY_NAME', 'Test & Co');
    vi.stubEnv('CONTACT_EMAIL', 'team@test.example');
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1>Test &amp; Co</h1>');
    expect(html).toContain('<a href="mailto:team@test.example">team@test.example</a>');
  });

  it('marks the page as English [W4]', () => {
    const html = renderToStaticMarkup(<RootLayout>content</RootLayout>);
    expect(html).toBe('<html lang="en"><head></head><body>content</body></html>');
  });

  it('stops the server when a setting is wrong', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await register();
    expect(exit).not.toHaveBeenCalled();

    vi.stubEnv('CONTACT_EMAIL', '');
    await register();
    expect(exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('- CONTACT_EMAIL: '));
  });

  it('checks the settings only in the server itself', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('CONTACT_EMAIL', '');
    await register();
    expect(exit).not.toHaveBeenCalled();
  });
});
