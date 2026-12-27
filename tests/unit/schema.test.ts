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
        const [column, target] = [columns, foreignColumns].map((list) =>
          list.map(({ name: field }) => field).join('+'),
        );
        return `${name}.${column} > ${getTableConfig(foreignTable).name}.${target}`;
      });
    });
  expect(links.sort()).toEqual([
    'audit_log.userId > users.id',
    'duty_rates.simProductId > sim_products.id',
    'factories.supplierId > suppliers.id',
    'files.orderId > orders.id',
    'files.updateId+orderId > updates.id+orderId',
    'files.uploadedBy > users.id',
    'import_mappings.brandId > brands.id',
    'imports.brandId > brands.id',
    'imports.confirmedBy > users.id',
    'imports.createdBy > users.id',
    'one_time_links.userId > users.id',
    'order_stages.orderId > orders.id',
    'orders.brandId > brands.id',
    'orders.createdBy > users.id',
    'orders.factoryId > factories.id',
    'orders.importId > imports.id',
    'orders.productTypeId > product_types.id',
    'sessions.userId > users.id',
    'stage_templates.productTypeId > product_types.id',
    'updates.orderStageId+orderId > order_stages.id+orderId',
    'updates.replacesUpdateId > updates.id',
    'updates.reviewedBy > users.id',
    'updates.submittedBy > users.id',
    'users.brandId > brands.id',
    'users.supplierId > suppliers.id',
  ]);
});
