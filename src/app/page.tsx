import { loadConfig } from '@/config';

/** Temporary page that proves the setup works. Phase 1 replaces it. */
export default function HomePage() {
  const { COMPANY_NAME, CONTACT_EMAIL } = loadConfig();
  return (
    <main>
      <h1>{COMPANY_NAME}</h1>
      <p>The website is being built.</p>
      <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    </main>
  );
}
