import { writeCsv } from '@/domain/csv';
import { FILE_TYPES } from '@/domain/files';
import { todayInBerlin } from '@/domain/progress';
import { exportOrders } from '@/server/reports';
import { currentUser } from '@/server/session';
import { writeSpreadsheet } from '@/server/spreadsheets';

type Props = { params: Promise<{ format: string }> };

/** All orders this user sees on screen, as Excel or CSV [E1]. */
export async function GET(_: Request, { params }: Props): Promise<Response> {
  const { format } = await params;
  const user = await currentUser();
  if (!user || (format !== 'xlsx' && format !== 'csv'))
    return new Response('Not found', { status: 404 });
  const rows = await exportOrders(user);
  const content = format === 'csv' ? writeCsv(rows) : new Uint8Array(await writeSpreadsheet(rows));
  return new Response(content, {
    headers: {
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : FILE_TYPES.xlsx,
      'Content-Disposition': `attachment; filename="lederlink-orders-${todayInBerlin()}.${format}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
