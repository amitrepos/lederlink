import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { type Config, loadConfig } from '@/config';

type Props = { params: Promise<{ page: string }> };
type LegalPage = { title: string; body: (settings: Config) => ReactNode };

// Drafts. A lawyer reviews them before launch, see section 10 of the requirements.
const PAGES = new Map<string, LegalPage>([
  [
    'notice',
    {
      title: 'Legal notice',
      body: ({ COMPANY_NAME, COMPANY_ADDRESS, CONTACT_EMAIL, CONTACT_WHATSAPP }) => (
        <>
          <h2>Company</h2>
          <address>
            {COMPANY_NAME}
            <br />
            {COMPANY_ADDRESS}
          </address>
          <h2>Contact</h2>
          <p>
            Email: {CONTACT_EMAIL}
            <br />
            Phone: {CONTACT_WHATSAPP}
          </p>
          <p>
            Representative, register entry and VAT number follow once the company is registered.
          </p>
        </>
      ),
    },
  ],
  [
    'privacy',
    {
      title: 'Privacy policy',
      body: ({ COMPANY_NAME, COMPANY_ADDRESS, CONTACT_EMAIL }) => (
        <>
          <h2>Who is responsible</h2>
          <p>
            {COMPANY_NAME}, {COMPANY_ADDRESS}. Email: {CONTACT_EMAIL}
          </p>
          <h2>Visiting this website</h2>
          <p>
            We do not track visitors and do not use advertising or analytics tools. Fonts and images
            come from our own server. What you enter in the cost simulator stays in your browser.
          </p>
          <h2>Lederlink Connect</h2>
          <p>
            For people with a login we store the name, the email address and what they do in the
            portal. To stop password guessing, we keep a scrambled form of the email and internet
            address of each login attempt for 24 hours.
          </p>
          <h2>Contacting us</h2>
          <p>
            If you write to us by email or WhatsApp, we use your details to answer you. WhatsApp
            also processes your data under its own terms.
          </p>
          <h2>Your rights</h2>
          <p>
            You can ask what we store about you, and ask us to correct or delete it. You can also
            complain to a data protection authority.
          </p>
        </>
      ),
    },
  ],
  [
    'cookies',
    {
      title: 'Cookie policy',
      body: () => (
        <p>
          The public pages of this website do not set cookies. After you log in to Lederlink
          Connect, one necessary cookie keeps you logged in for up to 7 days. It is removed when you
          log out.
        </p>
      ),
    },
  ],
  [
    'terms',
    {
      title: 'Terms of use',
      body: () => (
        <>
          <p>
            The information on this website is general and is not an offer. The cost simulator gives
            indicative figures only. Please confirm duty rates with a customs expert before you
            decide.
          </p>
          <p>Text and images may not be reused without permission.</p>
        </>
      ),
    },
  ],
]);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: PAGES.get((await params).page)?.title };
}

export default async function LegalPage({ params }: Props) {
  const page = PAGES.get((await params).page);
  if (!page) notFound();
  return (
    <article className="wrap legal">
      <h1 className="headline">{page.title}</h1>
      <p className="draft">Draft. This page is reviewed before the website opens.</p>
      {page.body(loadConfig())}
    </article>
  );
}
