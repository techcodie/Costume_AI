/**
 * A research document, opened: a book on the shelf or a file attached to a
 * question, as a citation links to it — `/research/documents/<id>?page=12`.
 *
 * The bytes are where every kept file's are; this asks the API for a
 * 60-second link (GET /v1/research/documents/:id/open) and sends the browser
 * there, at the cited page for a PDF (`#page=`, which browsers' PDF viewers
 * read). Signed out, or a document this studio does not hold, is the sign-in
 * page or a 404 — never another studio's file.
 */
import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return NextResponse.redirect(new URL('/sign-in', request.url));
  if (!UUID.test(id)) return new NextResponse('Document not found.', { status: 404 });
  const r = await apiFetch<{ url?: string; contentType?: string }>(session, `/v1/research/documents/${id}/open`).catch(() => null);
  if (r === null) return new NextResponse('The studio could not be reached. Try again.', { status: 502 });
  if (!r.ok || typeof r.body.url !== 'string') return new NextResponse('Document not found.', { status: r.status === 404 ? 404 : 502 });
  const page = Number(new URL(request.url).searchParams.get('page'));
  const at = r.body.contentType === 'application/pdf' && Number.isInteger(page) && page >= 1 ? `#page=${page}` : '';
  return NextResponse.redirect(`${r.body.url}${at}`);
}
