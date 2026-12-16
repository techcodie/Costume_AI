import { API_BASE } from '../../../../../lib/api';
import { readSession } from '../../../../../lib/proxy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A picture in a dossier sent for review, for the reviewer in sir's CMS (Consult us ▸ Design reviews), proxied
 * (GET /v1/admin/cms/consult/law-reviews/:id/images/:sha).
 *
 * Direct rather than through the admin JSON proxy: the body is an image. The API answers only for a picture that
 * review's dossier shows, and only to someone sir's CMS lets read reviews; its type is passed on, never guessed.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; sha: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { id, sha } = await context.params;
  if (!UUID.test(id)) return new Response('name the review by its id', { status: 400 });
  if (!/^[0-9a-f]{64}$/i.test(sha)) return new Response('name the picture by its sha256', { status: 400 });
  const upstream = await fetch(`${API_BASE}/v1/admin/cms/consult/law-reviews/${id.toLowerCase()}/images/${sha.toLowerCase()}`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
    cache: 'no-store',
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  });
}
