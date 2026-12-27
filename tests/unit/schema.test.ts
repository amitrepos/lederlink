import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';
import * as schema from '@/server/db/schema';

it('every link between tables leads to the right table', () => {
  const links = Object.values(schema)
    .filter((table) => is(table, PgTable))
    .flatMap((table) => {
      const { name, foreignKeys } = getTableConfig(table);
      return foreignKeys.map((key) => {
        const { columns, foreignTable, foreignColumns } = key.reference();
        const [column, target] = [columns[0]!.name, foreignColumns[0]!.name];
        return `${name}.${column} > ${getTableConfig(foreignTable).name}.${target}`;
      });
    });
  expect(links.sort()).toEqual([
    'audit_log.userId > users.id',
    'duty_rates.simProductId > sim_products.id',
    'factories.supplierId > suppliers.id',
    'one_time_links.userId > users.id',
    'orders.brandId > brands.id',
    'orders.createdBy > users.id',
    'orders.factoryId > factories.id',
    'orders.productTypeId > product_types.id',
    'sessions.userId > users.id',
    'users.brandId > brands.id',
    'users.supplierId > suppliers.id',
  ]);
});
