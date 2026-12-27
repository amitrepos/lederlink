import { loadConfig } from '@/config';

/** With a wrong setting the server stops at once, instead of showing an error on every page. */
export function checkSettings(): void {
  try {
    loadConfig();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
