import { readSession } from '../../../../lib/proxy';

/**
 * A picture on a ray of the design map, proxied (GET /v1/scene-research/design/map/image/:sha).
 *
 * Direct rather than through `catchAll`, which reads JSON: the body is an image. The API answers only for a picture
 * a ray of the session's production shows, and names its type; that type is passed on, never guessed here.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ sha: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { sha } = await context.params;
  if (!/^[0-9a-f]{64}$/i.test(sha)) return new Response('name the picture by its sha256', { status: 400 });
  const base = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
  const upstream = await fetch(`${base}/v1/scene-research/design/map/image/${sha.toLowerCase()}?projectId=${session.projectId}`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  });
}
