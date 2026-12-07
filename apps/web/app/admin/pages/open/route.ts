/**
 * /admin/pages/open?title=<title> — his ensurePage (design/uploads/costume-cms-7dec.html),
 * as an address other pages link to: his "Edit "<page>" page content" bars
 * (Marketplace, Shop, Consult us…) and the menu items' Edit page. It opens the
 * page with that title, else the first whose title contains it, else a new
 * DRAFT with his default sections (POST /v1/admin/cms/pages/open), and goes to
 * its editor.
 *
 * Making a draft is a write, so a prefetch — the browser guessing a link might
 * be followed — never makes one: only a person following the link does.
 */
import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get('next-router-prefetch') !== null || request.headers.get('purpose') === 'prefetch'
    || request.headers.get('sec-purpose')?.includes('prefetch') === true) {
    return new Response(null, { status: 204 });
  }
  const session = await readSession();
  if (session === null) return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`, url.origin));
  const title = (url.searchParams.get('title') ?? '').slice(0, 120);
  const r = await apiFetch<{ id?: string; error?: string }>(session, '/v1/admin/cms/pages/open', { method: 'POST', body: JSON.stringify({ title }) });
  if (!r.ok || typeof r.body.id !== 'string') {
    return new Response(r.body.error ?? 'The page could not be opened.', { status: r.ok ? 500 : r.status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return NextResponse.redirect(new URL(`/admin/pages/${r.body.id}`, url.origin), 303);
}
