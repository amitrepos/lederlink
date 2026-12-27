import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The photos are not in the public repository until their rights are confirmed [P6].
 * Without the file this returns undefined, and the page shows a placeholder.
 */
export function photoUrl(file: string): string | undefined {
  return existsSync(join(process.cwd(), 'public', 'photos', file)) ? `/photos/${file}` : undefined;
}
