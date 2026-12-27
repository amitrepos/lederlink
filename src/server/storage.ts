import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { loadConfig } from '@/config';
import type { FormState } from '@/domain/form';

/** The private folder from the settings. Its files are served only after a permission check [R3]. */
const place = (key: string) => join(resolve(loadConfig().UPLOAD_DIR), key);

export const readStored = (key: string) => readFile(place(key));

/**
 * Keeps the files under random names while something is saved about them in the database. If that
 * does not work, the files are removed again.
 */
export async function withStored<T extends FormState>(
  contents: Uint8Array[],
  save: (keys: string[]) => Promise<T>,
): Promise<T> {
  await mkdir(resolve(loadConfig().UPLOAD_DIR), { recursive: true, mode: 0o700 });
  const keys = contents.map(() => randomUUID());
  let kept = false;
  try {
    // One after the other, so a failed one leaves no other still being written.
    for (const [i, content] of contents.entries())
      await writeFile(place(keys[i]!), content, { flag: 'wx', mode: 0o600 });
    const result = await save(keys);
    kept = !result.error;
    return result;
  } finally {
    if (!kept) await Promise.all(keys.map((key) => rm(place(key), { force: true })));
  }
}

const LARGEST_SIDE = 2000;
/** Enough for the largest usual phone photo of 50 megapixels. */
const MOST_PIXELS = 60_000_000;

let queue: Promise<unknown> = Promise.resolve();

/** One picture at a time on the whole server, because a large one needs a lot of memory. */
export function cleanPicture(bytes: Uint8Array): Promise<Buffer | undefined> {
  const picture = queue.then(() => redraw(bytes));
  queue = picture;
  return picture;
}

/**
 * Draws the picture again. The new file has no location, camera or other hidden data [P5].
 * Undefined when it is not a readable picture.
 */
async function redraw(bytes: Uint8Array): Promise<Buffer | undefined> {
  try {
    return await sharp(bytes, { limitInputPixels: MOST_PIXELS })
      .rotate() // Turned the way the camera was held, because that note is removed too.
      .resize({
        width: LARGEST_SIDE,
        height: LARGEST_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#fff' })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    return undefined;
  }
}
