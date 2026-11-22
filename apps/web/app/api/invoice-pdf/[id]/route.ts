/**
 * One GST invoice's PDF (Update 5, Prompt 11), passed through as an ATTACHMENT
 * with nosniff. The JSON forwarder cannot carry a PDF, so this route fetches
 * the bytes itself, as vendor-document-file does.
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
  const upstream = await fetch(`${API_BASE}/v1/billing/invoices/${encodeURIComponent(id)}/pdf`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
    cache: 'no-store',
  });
  if (!upstream.ok) return new Response('not available', { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
      'x-content-type-options': 'nosniff',
    },
  });
}
