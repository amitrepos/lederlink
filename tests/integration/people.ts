import { randomBytes } from 'node:crypto';
import { expect } from 'vitest';
import { eq } from 'drizzle-orm';
import type { SessionUser } from '@/server/access/allow';
import { currentDb } from '@/server/db/client';
import { brands, factories, orders, productTypes, suppliers, users } from '@/server/db/schema';
import { hashPassword } from '@/server/passwords';
import { startSession } from '@/server/session';

export const PASSWORD = 'made-up-password';
let hash: Promise<string> | undefined;

/** A name nobody else uses, so test files do not disturb each other. */
export const unique = (what: string) => `${what} ${randomBytes(4).toString('hex')}`;
export const emailFor = (name: string) => `${name.toLowerCase().replaceAll(' ', '.')}@test.example`;

export async function addBrand(values: Partial<typeof brands.$inferInsert> = {}) {
  const [row] = await currentDb()
    .insert(brands)
    .values({ name: unique('Brand'), country: 'Germany', ...values })
    .returning();
  return row!;
}

export async function addSupplier(values: Partial<typeof suppliers.$inferInsert> = {}) {
  const [supplier] = await currentDb()
    .insert(suppliers)
    .values({ name: unique('Supplier'), country: 'India', ...values })
    .returning();
  const [factory] = await currentDb()
    .insert(factories)
    .values({
      supplierId: supplier!.id,
      name: unique('Factory'),
      city: 'Chennai',
      country: 'India',
    })
    .returning();
  return { ...supplier!, factory: factory! };
}

type Person = SessionUser & { email: string };

export async function addUser(values: Partial<typeof users.$inferInsert> = {}): Promise<Person> {
  hash ??= hashPassword(PASSWORD);
  const name = unique('Person');
  const [user] = await currentDb()
    .insert(users)
    .values({ name, email: emailFor(name), userType: 'admin', passwordHash: await hash, ...values })
    .returning();
  const { id, email, userType, brandId, supplierId } = user!;
  return { id, name: user!.name, email, userType, brandId, supplierId };
}

export async function addOrder(brandId: number, factoryId: number, createdBy: number) {
  const [type] = await currentDb()
    .insert(productTypes)
    .values({ name: unique('Bags') })
    .returning();
  const [order] = await currentDb()
    .insert(orders)
    .values({
      orderNumber: unique('LL').replace(' ', '-'),
      brandId,
      factoryId,
      productTypeId: type!.id,
      brandPoNumber: unique('PO'),
      item: unique('City tote'),
      quantity: 900,
      startDate: '2026-11-02',
      createdBy,
    })
    .returning();
  return order!;
}

/** Logs in without the login form. */
export async function enter(userId: number) {
  const [user] = await currentDb().select().from(users).where(eq(users.id, userId));
  expect(await startSession({ userId, passwordHash: user!.passwordHash! })).toBe(true);
}
