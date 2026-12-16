import { API_BASE } from '../../../../lib/api';
import { readSession } from '../../../../lib/proxy';

/**
 * A picture a person added to their law-library dossier or a matter, proxied (GET /v1/fashion-law/images/:sha).
 *
 * Direct rather than through `catchAll`, which reads JSON: the body is an image. The API answers only for one of
 * the signed-in person's own pictures, and names its type; that type is passed on, never guessed here.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ sha: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { sha } = await context.params;
  if (!/^[0-9a-f]{64}$/i.test(sha)) return new Response('name the picture by its sha256', { status: 400 });
  const upstream = await fetch(`${API_BASE}/v1/fashion-law/images/${sha.toLowerCase()}?projectId=${encodeURIComponent(session.projectId)}`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
    cache: 'no-store',
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      // One person's picture: kept by their browser only, and never shared by a cache between people.
      'cache-control': 'private, max-age=31536000, immutable',
    },
  });
}
