import { findFile } from '@/server/access/files';
import { currentUser } from '@/server/session';
import { readStored } from '@/server/storage';

type Props = { params: Promise<{ key: string }> };

/** Photos open in the page, all other files are saved, so nothing in them can run here [R3]. */
export async function GET(_: Request, { params }: Props): Promise<Response> {
  const user = await currentUser();
  const file = user && (await findFile(user, (await params).key));
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(await readStored(file.key)), {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': `${file.isPhoto ? 'inline' : 'attachment'}; filename="${file.name}"`,
      // Access can end at any time, so browsers must not keep a copy.
      'Cache-Control': 'private, no-store',
    },
  });
}
