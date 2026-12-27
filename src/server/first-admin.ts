import { loadConfig } from '@/config';
import { inviteFirstAdmin } from './users';

/** Prints a one-time link at start, until an admin can log in [L7]. */
export async function welcomeFirstAdmin(): Promise<void> {
  const { FIRST_ADMIN_EMAIL } = loadConfig();
  if (!FIRST_ADMIN_EMAIL) return;
  try {
    const link = await inviteFirstAdmin(FIRST_ADMIN_EMAIL);
    if (link) console.log(`Link for the first admin, valid once and for 7 days:\n${link}`);
  } catch (error) {
    // The public website still works without the database.
    console.error('Could not invite the first admin:', error);
  }
}
