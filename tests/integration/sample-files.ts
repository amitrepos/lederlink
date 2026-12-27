import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { vi } from 'vitest';
import { TEST_DATABASE_URL } from './database';

const folder = mkdtempSync(join(tmpdir(), 'lederlink-test-'));

/** Test settings with a folder of their own, so tests never touch the real uploads. */
export function testSettings() {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
  vi.stubEnv('UPLOAD_DIR', join(folder, 'uploads'));
  return join(folder, 'uploads');
}

export const fileOf = (content: Uint8Array | string, name: string) =>
  new File([typeof content === 'string' ? content : new Uint8Array(content)], name);

/** A photo as a phone makes it: turned on its side, with camera and location inside. */
export const phonePhoto = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#8a5a33' } })
    .withExif({
      IFD0: { Make: 'Factory camera' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '13/1 4/1 0/1' },
    })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
