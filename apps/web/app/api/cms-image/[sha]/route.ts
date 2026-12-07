/**
 * /api/cms-image/<sha256> — a CMS picture's permanent address (0174). A page
 * keeps this address; each time it is shown, the API answers with a fresh
 * storage link and the browser is sent there. No session is needed: the pages
 * that show these pictures are public.
 */
import { API_BASE } from '../../../../lib/api';

export async function GET(_request: Request, context: { params: Promise<{ sha: string }> }): Promise<Response> {
  const { sha } = await context.params;
  if (!/^[0-9a-f]{64}$/.test(sha)) return new Response('Not found', { status: 404 });
  const r = await fetch(`${API_BASE}/v1/site/images/${sha}`, { cache: 'no-store' }).catch(() => null);
  const body = r !== null && r.ok ? ((await r.json().catch(() => null)) as { url?: string } | null) : null;
  if (typeof body?.url !== 'string') return new Response('Not found', { status: 404 });
  return Response.redirect(body.url, 302);
}
