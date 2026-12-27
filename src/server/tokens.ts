import { createHash, createHmac, randomBytes } from 'node:crypto';
import { loadConfig } from '@/config';

export const newToken = () => randomBytes(32).toString('base64url');
/** Changes when the values change: shows whether a form was opened before someone else's save. */
export const stamp = (values: unknown) => fingerprint(JSON.stringify(values));
export const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * For emails and addresses. There are so few of them that a stolen list could be guessed from
 * plain fingerprints. Without the secret from the settings that is not possible [L4].
 */
export const scramble = (text: string) =>
  createHmac('sha256', loadConfig().SECRET_KEY ?? 'this computer only')
    .update(text)
    .digest('hex');

export const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
