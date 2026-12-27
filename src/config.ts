import { z } from 'zod';

const required = z.string().trim().min(1);
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const schema = z
  .object({
    SITE_URL: z.url({ protocol: /^https?$/ }),
    COMPANY_NAME: required,
    COMPANY_ADDRESS: required,
    CONTACT_EMAIL: z.email(),
    CONTACT_WHATSAPP: z.string().regex(/^\+[\d ]{6,20}$/, 'use the form +49 000 000000'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    UPLOAD_DIR: required,
    EMAIL_ENABLED: z.enum(['true', 'false']).transform((value) => value === 'true'),
    EMAIL_API_KEY: optional,
    GOOGLE_SHEETS_KEY: optional,
    FIRST_ADMIN_EMAIL: z
      .union([z.literal(''), z.email().toLowerCase()])
      .optional()
      .transform((value) => value || undefined),
  })
  .refine((settings) => !settings.EMAIL_ENABLED || settings.EMAIL_API_KEY, {
    path: ['EMAIL_API_KEY'],
    message: 'needed when EMAIL_ENABLED is true',
  });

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
