import { may } from '@/domain/access';
import { FILE_TYPES } from '@/domain/files';
import { readId } from '@/domain/format';
import { readOriginal } from '@/server/imports';
import { currentUser } from '@/server/session';

type Props = { params: Promise<{ id: string }> };

/** The file an import came from, only for staff [I5]. */
export async function GET(_: Request, { params }: Props): Promise<Response> {
  const user = await currentUser();
  const id = readId((await params).id);
  const original =
    user && id && may(user.userType, 'importOrders') ? await readOriginal(user, id) : undefined;
  if (!original) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(original.content), {
    headers: {
      'Content-Type': original.ending === 'csv' ? 'text/csv; charset=utf-8' : FILE_TYPES.xlsx,
      'Content-Disposition': `attachment; filename="import-${id}.${original.ending}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
