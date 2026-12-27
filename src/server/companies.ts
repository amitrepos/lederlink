import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { FormState } from '@/domain/form';
import { allow, type SessionUser } from './access/allow';
import { currentDb, isDuplicate } from './db/client';
import { brands, factories, suppliers } from './db/schema';
import { record } from './history';

const needed = (what: string) => z.string().trim().min(1, `Enter ${what}`).max(100, 'Too long');
const optional = z.string().trim().max(200, 'Too long').default('');
const company = {
  name: needed('a name'),
  country: needed('a country'),
  active: z.literal('on').optional().transform(Boolean),
};

const KINDS = {
  brand: {
    table: brands,
    tableName: 'brands',
    input: z.object({
      ...company,
      contactName: optional,
      contactEmail: z.union([z.literal(''), z.email('Enter a valid email address')]).default(''),
    }),
  },
  supplier: {
    table: suppliers,
    tableName: 'suppliers',
    input: z.object({ ...company, contactName: optional, contactPhone: optional }),
  },
  factory: {
    table: factories,
    tableName: 'factories',
    input: z.object({
      ...company,
      city: needed('a city'),
      supplierId: z.coerce.number().int().positive(),
    }),
  },
};
export type CompanyKind = keyof typeof KINDS;
export const isCompanyKind = (kind: string): kind is CompanyKind => Object.hasOwn(KINDS, kind);

export async function listCompanies(admin: SessionUser) {
  allow(admin, 'manageCompanies');
  const db = currentDb();
  const [allBrands, allSuppliers, allFactories] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.name)),
    db.select().from(suppliers).orderBy(asc(suppliers.name)),
    db.select().from(factories).orderBy(asc(factories.name)),
  ]);
  return {
    brands: allBrands,
    suppliers: allSuppliers.map((supplier) => ({
      ...supplier,
      factories: allFactories.filter(({ supplierId }) => supplierId === supplier.id),
    })),
  };
}
export type Companies = Awaited<ReturnType<typeof listCompanies>>;

/** Adds a company, or changes one when it has an id. Companies are switched off, never deleted. */
export async function saveCompany(
  admin: SessionUser,
  kind: CompanyKind,
  id: number | undefined,
  form: unknown,
): Promise<FormState> {
  allow(admin, 'manageCompanies');
  const { tableName, input } = KINDS[kind];
  const { success, data, error } = input.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };

  // The three tables share the columns used here. The input above fits the chosen table.
  const table = KINDS[kind].table as typeof brands;
  const values = data as typeof brands.$inferInsert;
  try {
    return await currentDb().transaction(async (tx) => {
      const [before] =
        id === undefined ? [] : await tx.select().from(table).where(eq(table.id, id)).for('update');
      if (id !== undefined && !before) return { error: 'This entry no longer exists' };
      // Its orders and their updates would move along to the new supplier [P1].
      if (before && 'supplierId' in before && 'supplierId' in data)
        if (before.supplierId !== data.supplierId)
          return { error: 'A factory cannot move to another supplier. Add a new factory instead' };
      const [after] = before
        ? await tx.update(table).set(values).where(eq(table.id, before.id)).returning()
        : await tx.insert(table).values(values).returning();
      await record(tx, {
        userId: admin.id,
        action: `${before ? 'Changed' : 'Added'} ${kind} ${after!.name}`,
        tableName,
        rowId: after!.id,
        before,
        after,
      });
      return { done: before ? 'Saved' : `${after!.name} was added` };
    });
  } catch (problem) {
    if (isDuplicate(problem)) return { error: 'This name already exists' };
    throw problem;
  }
}
