import { z } from 'zod';

const required = z.string().trim().min(1);
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

/** The key file from Google, as text or in Base64, which fits on one line. */
const googleKey = z.object({ client_email: z.email(), private_key: z.string().min(1) });
function readKey(text: string | undefined, context: z.RefinementCtx) {
  if (text === undefined) return undefined;
  try {
    const json = text.startsWith('{') ? text : Buffer.from(text, 'base64').toString();
    return googleKey.parse(JSON.parse(json));
  } catch {
    context.addIssue('is not a key file from Google');
    return z.NEVER;
  }
}

const HERE = ['localhost', '127.0.0.1', '[::1]'];
/** An unreadable address counts as local, because it already has an error of its own. */
const isHere = (address: string) =>
  !URL.canParse(address) || HERE.includes(new URL(address).hostname);

const schema = z
  .object({
    SITE_URL: z.url({ protocol: /^https?$/ }),
    COMPANY_NAME: required,
    COMPANY_ADDRESS: required,
    CONTACT_EMAIL: z.email(),
    CONTACT_WHATSAPP: z.string().regex(/^\+[\d ]{6,20}$/, 'use the form +49 000 000000'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    UPLOAD_DIR: required,
    SECRET_KEY: optional,
    EMAIL_ENABLED: z.enum(['true', 'false']).transform((value) => value === 'true'),
    EMAIL_API_KEY: optional,
    GOOGLE_SHEETS_KEY: optional.transform(readKey),
    FIRST_ADMIN_EMAIL: z
      .union([z.literal(''), z.email().toLowerCase()])
      .optional()
      .transform((value) => value || undefined),
  })
  .refine((settings) => !settings.EMAIL_ENABLED || settings.EMAIL_API_KEY, {
    path: ['EMAIL_API_KEY'],
    message: 'needed when EMAIL_ENABLED is true',
  })
  .refine(({ SITE_URL }) => SITE_URL.startsWith('https:') || isHere(SITE_URL), {
    path: ['SITE_URL'],
    message: 'must start with https:// on a real server',
  })
  .refine(
    ({ SITE_URL, SECRET_KEY = '' }) => SITE_URL.startsWith('http:') || SECRET_KEY.length >= 32,
    { path: ['SECRET_KEY'], message: 'needs at least 32 characters on a real server' },
  );

export type Config = z.infer<typeof schema>;

/**
 * Reads the settings each time it is called, so a restart is enough to apply a change.
 * The error names each wrong setting but never shows its value, which could be a secret.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map(
    (issue) => `- ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(`Settings are missing or wrong. Check the .env file:\n${problems.join('\n')}`);
}
