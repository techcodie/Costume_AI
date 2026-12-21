/**
 * GET /api/breakdown-approval-pdf/<id> — one sent version of the breakdown, as
 * a PDF file, for a signed-in reader (0233). Who may have it is the API's
 * decision alone (GET /v1/portal/breakdown-approvals/:id): the studio, the
 * production's director or producer, and the people it was sent to. Anybody
 * else gets the same words as for an id that holds nothing.
 *
 * Not beside the JSON forwarder (/api/breakdown-approvals/[[...rest]]): an
 * optional catch-all cannot share its folder with a fixed segment.
 */
import { approvalPdfResponse } from '../../../../lib/approval-pdf-response';
import { readDocument, type OneVersion } from '../../../../lib/breakdown-approval';
import { apiFetch, readSession, unreadable } from '../../../../lib/proxy';

const NOT_HERE = 'No breakdown version here, or not one you can open.';
const text = (body: string, status: number): Response =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return text('Sign in to download this breakdown.', 401);
  const { id } = await context.params;
  let read: { ok: boolean; status: number; body: unknown };
  try {
    read = await apiFetch<unknown>(session, `/v1/portal/breakdown-approvals/${encodeURIComponent(id)}`);
  } catch {
    return text('The breakdown could not be read, so no PDF was made. Try again.', 502);
  }
  if (!read.ok) {
    if (unreadable(read)) return text('The breakdown could not be read, so no PDF was made. Try again.', 502);
    return text(NOT_HERE, 404);
  }
  const one = read.body as OneVersion;
  const doc = readDocument(one.document);
  if (doc === null) return text('This version was saved in a format this server does not print, so no PDF was made rather than part of one.', 422);
  return approvalPdfResponse(one, doc);
}
