import { createHash, randomBytes } from 'node:crypto';

export const newToken = () => randomBytes(32).toString('base64url');
export const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex');

export const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
