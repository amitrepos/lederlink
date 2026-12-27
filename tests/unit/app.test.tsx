import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/(home)/page';
import AboutPage from '@/app/(site)/about/page';
import ApproachPage from '@/app/(site)/approach/page';
import ContactPage from '@/app/(site)/contact/page';
import SiteLayout from '@/app/(site)/layout';
import LegalPage, { generateMetadata as legalMetadata } from '@/app/(site)/legal/[page]/page';
import ProductsPage from '@/app/(site)/products/page';
import RootLayout, { generateMetadata } from '@/app/layout';
import NotFound from '@/app/not-found';
import { register } from '@/instrumentation';
import * as cleaning from '@/server/cleaning';
import * as firstAdmin from '@/server/first-admin';
import * as photos from '@/server/photos';

vi.mock('next/font/google', () => ({
  DM_Sans: () => ({ variable: 'text' }),
  Inter_Tight: () => ({ variable: 'display' }),
}));

beforeEach(() => {
  process.loadEnvFile('.env.example');
});

const legal = (page: string) => ({ params: Promise.resolve({ page }) });

describe('settings on the pages [W6]', () => {
  beforeEach(() => {
    vi.stubEnv('COMPANY_NAME', 'Test & Co');
    vi.stubEnv('COMPANY_ADDRESS', 'Teststrasse 1, Berlin');
    vi.stubEnv('CONTACT_EMAIL', 'team@test.example');
    vi.stubEnv('CONTACT_WHATSAPP', '+49 30 123456');
    vi.stubEnv('SITE_URL', 'https://test.example');
    vi.stubEnv('SECRET_KEY', 'x'.repeat(32));
  });

  it('contact page links to email and WhatsApp [W3]', () => {
    const html = renderToStaticMarkup(<ContactPage />);
    expect(html).toContain('href="mailto:team@test.example"');
    expect(html).toContain('href="https://wa.me/4930123456"');
    expect(html).not.toContain('<form');
  });

  it('legal notice and privacy policy name the company', async () => {
    for (const page of ['notice', 'privacy']) {
      const html = renderToStaticMarkup(await LegalPage(legal(page)));
      expect(html).toContain('Test &amp; Co');
      expect(html).toContain('Teststrasse 1, Berlin');
      expect(html).toContain('team@test.example');
    }
  });

  it('footer names the company and links all legal pages', () => {
    const html = renderToStaticMarkup(<SiteLayout>content</SiteLayout>);
    expect(html).toContain('<small>Test &amp; Co</small>');
    for (const page of ['notice', 'privacy', 'cookies', 'terms'])
      expect(html).toContain(`href="/legal/${page}"`);
    expect(html).toContain('<main id="content">content</main>');
  });

  it('page addresses use the site address', () => {
    expect(generateMetadata().metadataBase).toEqual(new URL('https://test.example'));
  });
});

describe('pages [W1]', () => {
  it.each([
    [<HomePage key="home" />, 'Product </span><span>development.'],
    [<AboutPage key="about" />, 'European eyes, on the ground in Asia.'],
    [<ProductsPage key="products" />, 'Leather products, and everything they are made of.'],
    [<ApproachPage key="approach" />, 'One plan, from brief to delivery.'],
    [<NotFound key="missing" />, 'This page does not exist'],
  ])('page %# has one main heading', (page, title) => {
    const html = renderToStaticMarkup(page);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(title);
  });

  it('about page mentions Berlin and the experience [W7]', () => {
    const html = renderToStaticMarkup(<AboutPage />);
    expect(html).toContain('More than 20 years of experience in material sourcing');
    expect(html).toContain('Berlin');
  });

  it.each([
    ['notice', 'Legal notice'],
    ['privacy', 'Privacy policy'],
    ['cookies', 'Cookie policy'],
    ['terms', 'Terms of use'],
  ])('legal page %s is marked as a draft', async (page, title) => {
    const html = renderToStaticMarkup(await LegalPage(legal(page)));
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain('Draft.');
    expect(await legalMetadata(legal(page))).toEqual({ title });
  });

  it('unknown legal pages do not exist', async () => {
    await expect(LegalPage(legal('nothing'))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(await legalMetadata(legal('nothing'))).toEqual({ title: undefined });
  });

  it('is marked as English [W4]', () => {
    const html = renderToStaticMarkup(<RootLayout>content</RootLayout>);
    expect(html).toContain('<html lang="en" class="text display">');
    expect(html).toContain('<body>content</body>');
  });
});

describe('photos without confirmed rights [P6]', () => {
  it('finds a photo only when the file is there', () => {
    const folder = mkdtempSync(join(tmpdir(), 'photos-'));
    mkdirSync(join(folder, 'public', 'photos'), { recursive: true });
    writeFileSync(join(folder, 'public', 'photos', 'bag.jpg'), '');
    vi.spyOn(process, 'cwd').mockReturnValue(folder);
    expect(photos.photoUrl('bag.jpg')).toBe('/photos/bag.jpg');
    expect(photos.photoUrl('shoe.jpg')).toBeUndefined();
    rmSync(folder, { recursive: true });
  });

  it('shows a placeholder and a plain list without them', () => {
    vi.spyOn(photos, 'photoUrl').mockReturnValue(undefined);
    expect(renderToStaticMarkup(<ProductsPage />)).toContain('src="/placeholder.svg"');
    const contact = renderToStaticMarkup(<ContactPage />);
    expect(contact).not.toContain('<img');
    expect(contact).toContain('<li>Berlin</li>');
  });

  it('shows them, with a description, when they are there', () => {
    vi.spyOn(photos, 'photoUrl').mockImplementation((file) => `/photos/${file}`);
    const html = renderToStaticMarkup(<ProductsPage />);
    expect(html).toContain('sourcing.jpg');
    expect(html).toContain('alt="Tan leather handbag on a stone block"');
    expect(renderToStaticMarkup(<ContactPage />)).toContain('map.png');
  });
});

describe('server start', () => {
  it('stops the server when a setting is wrong', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const welcome = vi.spyOn(firstAdmin, 'welcomeFirstAdmin').mockResolvedValue();
    const clean = vi.spyOn(cleaning, 'startCleaning').mockResolvedValue();
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await register();
    expect(clean).toHaveBeenCalledOnce();
    expect(welcome).toHaveBeenCalledOnce();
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
