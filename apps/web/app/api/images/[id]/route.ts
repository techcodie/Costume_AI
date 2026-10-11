import { readSession } from '../../../../lib/proxy';

/**
 * The image bytes, proxied.
 *
 * `apiFetch` parses JSON, so this goes direct: the body is a PNG and running it
 * through a JSON reader would corrupt it silently.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { id } = await context.params;
  const base = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
  const upstream = await fetch(`${base}/v1/images/${id}?projectId=${session.projectId}`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': 'image/png',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  });
}
