import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { loadConfig } from '@/config';
import { currentDb } from './db/client';
import { brands, factories, orders, suppliers, users } from './db/schema';
import { accountWorks } from './session';

const SERVICE = 'https://api.brevo.com/v3/smtp/email';

/** What happened, and who wants to know. The texts name no company and quote nothing. */
const ALERTS = {
  sent: {
    to: 'staff',
    subject: (order: string) => `${order}: a supplier update waits for a check`,
  },
  returned: { to: 'supplier', subject: (order: string) => `${order}: please correct your update` },
  verified: { to: 'brand', subject: (order: string) => `${order}: there is a new update` },
} as const;
export type Alert = keyof typeof ALERTS;

async function recipients(to: 'staff' | 'supplier' | 'brand', orderNumber: string) {
  const db = currentDb();
  const works = and(accountWorks, isNotNull(users.passwordHash));
  const people = db
    .select({ email: users.email })
    .from(users)
    .leftJoin(brands, eq(users.brandId, brands.id))
    .leftJoin(suppliers, eq(users.supplierId, suppliers.id));
  if (to === 'staff')
    return people.where(and(works, inArray(users.userType, ['admin', 'operations'])));
  const [order] = await db
    .select({ brand: orders.brandId, supplier: factories.supplierId })
    .from(orders)
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .where(eq(orders.orderNumber, orderNumber));
  const theirs =
    to === 'brand' ? eq(users.brandId, order!.brand) : eq(users.supplierId, order!.supplier);
  return people.where(and(works, theirs));
}

/**
 * Off unless EMAIL_ENABLED is true [N1]. The change it is about is saved already, so a problem
 * with the email is only written to the log. The log never names a person.
 */
export async function sendAlert(alert: Alert, orderNumber: string): Promise<void> {
  const { EMAIL_ENABLED, EMAIL_API_KEY, SITE_URL, CONTACT_EMAIL, COMPANY_NAME } = loadConfig();
  if (!EMAIL_ENABLED) return;
  const { to, subject } = ALERTS[alert];
  const text = subject(orderNumber);
  try {
    const link = new URL(`/portal/orders/${orderNumber}`, SITE_URL).href;
    // One email per person, so nobody sees who else gets it.
    const sendTo = async (email: string) => {
      const response = await fetch(SERVICE, {
        method: 'POST',
        redirect: 'error',
        headers: { 'api-key': EMAIL_API_KEY!, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: { email: CONTACT_EMAIL, name: COMPANY_NAME },
          to: [{ email }],
          subject: text,
          textContent: `${text}.\n\nOpen the order: ${link}\n`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`the service answered ${response.status}`);
    };
    // A refused address must not stop the others.
    const people = await recipients(to, orderNumber);
    const results = await Promise.allSettled(people.map(({ email }) => sendTo(email)));
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  } catch (problem) {
    console.error(`Email alert "${alert}" was not sent:`, (problem as Error).message);
  }
}
