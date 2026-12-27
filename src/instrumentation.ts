/** Next.js runs this once at start. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkSettings } = await import('@/check-settings');
    checkSettings();
    const { welcomeFirstAdmin } = await import('@/server/first-admin');
    await welcomeFirstAdmin();
    const { startCleaning } = await import('@/server/cleaning');
    await startCleaning();
  }
}
