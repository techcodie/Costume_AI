/**
 * A picture of one of the teacher's component types, passed through as an
 * ATTACHMENT with nosniff — his card's Download. The API sets the same headers;
 * they are set again here because this response is the one the browser receives.
 */
import { API_BASE } from '../../../../lib/api';
import { readSession } from '../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return new Response('no session', { status: 401 });
  const { id } = await context.params;
  const upstream = await fetch(`${API_BASE}/v1/component-pictures/${encodeURIComponent(id)}/file`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
    cache: 'no-store',
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'content-security-policy': "default-src 'none'; sandbox",
      'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
      'x-content-type-options': 'nosniff',
    },
  });
}
