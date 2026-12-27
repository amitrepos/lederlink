import { createHash, randomBytes } from 'node:crypto';

export const newToken = () => randomBytes(32).toString('base64url');
/** Changes when the values change: shows whether a form was opened before someone else's save. */
export const stamp = (values: unknown) => fingerprint(JSON.stringify(values));
export const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex');

export const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
