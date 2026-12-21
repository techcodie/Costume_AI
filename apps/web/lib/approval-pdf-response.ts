/**
 * THE APPROVAL PDF AS A DOWNLOAD (0233): one version of the breakdown, drawn on
 * the server, handed back as a file named for the production, the version and
 * the day it was sent.
 *
 * Both the signed-in route and the director's link route answer through here,
 * so what a director downloads and what the costume team downloads are the same
 * file for the same version. The read — who may have it — is the API's alone,
 * done by the route before this is called.
 */
import { approvalPdfModel, contentDisposition } from './approval-pdf';
import { renderApprovalPdf } from './approval-pdf-render';
import type { FrozenBreakdown, OneVersion } from './breakdown-approval';
import { logLine } from './log';

export async function approvalPdfResponse(one: OneVersion, doc: FrozenBreakdown, now: Date = new Date()): Promise<Response> {
  const model = approvalPdfModel(one, doc, now.toISOString());
  const started = performance.now();
  let bytes: Buffer;
  try {
    const r = await renderApprovalPdf(model, { now });
    bytes = r.bytes;
    logLine('info', 'approval PDF drawn', {
      version: one.summary.version, scenes: doc.scenes.length, pages: r.pages, bytes: r.bytes.length,
      unprintable: r.unprintable.length, unshaped: r.unshaped, ms: Math.round(performance.now() - started),
    });
  } catch (error) {
    // The message names the cause (a missing font file, say); the address, which may hold a link's secret, is never logged.
    logLine('error', 'approval PDF failed', { version: one.summary.version, error: error instanceof Error ? error.message : String(error) });
    return new Response('The PDF could not be made. The page itself is unaffected: print it, or try again.', {
      status: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': contentDisposition(model.fileName, 'attachment'),
      'content-length': String(bytes.length),
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}
