/**
 * GET /api/breakdown-links/<token>/pdf — the version a director's link opens,
 * as a PDF file (0233). The token is the whole credential, exactly as for the
 * page: the API's public /v1/breakdown-links/:token decides what it opens, and
 * no session is read or sent on. Downloading is not opening: only the page
 * reports that (../opened).
 */
import { API_BASE } from '../../../../../lib/api';
import { approvalPdfResponse } from '../../../../../lib/approval-pdf-response';
import { LINK_TOKEN, readDocument, type OneVersion } from '../../../../../lib/breakdown-approval';

const NOT_HERE = 'No breakdown version here, or not one you can open.';
const text = (body: string, status: number): Response =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await context.params;
  if (!LINK_TOKEN.test(token)) return text(NOT_HERE, 404);
  const r = await fetch(`${API_BASE}/v1/breakdown-links/${token}`, { cache: 'no-store' }).catch(() => null);
  if (r === null) return text('The breakdown could not be read, so no PDF was made. Try again.', 502);
  const body = (await r.json().catch(() => null)) as (OneVersion & { error?: unknown }) | null;
  if (r.status === 404) return text(NOT_HERE, 404);
  // Expired, or withdrawn by the costume team: the API's own words say which.
  if (r.status === 410) return text(typeof body?.error === 'string' ? body.error : 'This link no longer opens the breakdown.', 410);
  if (!r.ok || body === null) return text('The breakdown could not be read, so no PDF was made. Try again.', 502);
  const doc = readDocument(body.document);
  if (doc === null) return text('This version was saved in a format this server does not print, so no PDF was made rather than part of one.', 422);
  return approvalPdfResponse(body, doc);
}
