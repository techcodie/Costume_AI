/**
 * A LOOK STUDIO PICTURE'S BYTES, from our own origin: a drawn look, the actor photo a try-on kept, or a character's
 * current headshot. Served here rather than as a presigned storage link because a presigned link expires in a minute
 * and the try-on lays two of these over each other long after the page loaded.
 */
import { readSession } from '../../../../../lib/proxy';

const KINDS = new Set(['render', 'tryon', 'photo']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string; id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { kind, id } = await context.params;
  if (!KINDS.has(kind) || !UUID.test(id)) return new Response('not found', { status: 404 });
  const base = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
  const upstream = await fetch(`${base}/v1/look-studio/media/${kind}/${id}?projectId=${session.projectId}`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'cache-control': upstream.headers.get('cache-control') ?? 'private, no-cache',
    },
  });
}
