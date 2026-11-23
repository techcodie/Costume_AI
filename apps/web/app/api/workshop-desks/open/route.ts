/**
 * Open a desk the signed-in tailor's account keeps, and go to it (D34;
 * preview36 completion): `?desk=<link id>&next=<a /tailor page>`. The desk's
 * cookie is set as the link's way in sets it, then the browser lands on
 * `next`. Without a member's sign-in, or for a desk the account does not keep,
 * it lands on /tailor/open, which says why.
 */
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { readSession } from '../../../../lib/proxy';
import { deskNext, openKeptDesk } from '../../../../lib/workshop-account';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const next = deskNext(url.searchParams.get('next'));
  const back = (closed: boolean): Response => NextResponse.redirect(
    new URL(`/tailor/open?next=${encodeURIComponent(next)}${closed ? '&closed=1' : ''}`, url.origin), 303);
  const session = await readSession();
  if (session === null) return back(false);
  const opened = await openKeptDesk(session, url.searchParams.get('desk') ?? '', request.headers.get('x-forwarded-proto'),
    () => NextResponse.redirect(new URL(next, url.origin), 303));
  return opened instanceof NextResponse ? opened : back(true);
}
