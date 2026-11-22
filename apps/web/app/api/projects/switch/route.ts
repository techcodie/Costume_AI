// Node runtime: this sets a cookie.
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { SESSION_COOKIE } from '../../../../lib/api';
import { loadProjectTitles } from '../../../../lib/project-profile';
import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * SWITCHING PRODUCTION — the one place the selection changes.
 *
 * ── WHERE THE SELECTION LIVES, AND WHY NOT THE URL ──
 *
 * In the session cookie `costume_project`, which `readSession()` already reads
 * and which every one of the twenty-three routes already derives
 * `session.projectId` from. So EVERY ROUTE HONOURS IT BY CONSTRUCTION — there
 * is no list to keep.
 *
 * A `?project=` parameter was the alternative and it is the wrong shape here.
 * `Sidebar.tsx` keeps a `CARRIES_SCRIPT` set naming only the routes that READ
 * `?script=`, because appending it to routes that ignore it "is a URL that
 * implies a selection the page is not honouring, the same class of lie in a
 * different place". A script selection affects a handful of routes; a PRODUCTION
 * selection affects all of them, so a parameter would have to be appended
 * everywhere and would be half-honoured the moment one was missed. Half-
 * honouring it is worse than not building it.
 *
 * The cost of a cookie, stated: the selection is per-browser rather than
 * per-tab, so two tabs cannot sit on two productions. That is a real
 * limitation and it is the honest one — a URL that looked per-tab while the
 * server read a cookie would be worse.
 *
 * ── THE PROJECT IS VERIFIED BEFORE IT IS WRITTEN ──
 *
 * The cookie is the authority on which production the whole product shows, so
 * it is not set from an unchecked id. The API is asked for the list and the id
 * must be in it — which means RLS has already scoped it to the caller's org,
 * so another tenant's project cannot be selected even with a valid session.
 *
 * MATCHED ON THE ID, never on a position in that list.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) {
    return NextResponse.json({ error: 'no session' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const wanted = (body as { projectId?: unknown } | null)?.projectId;
  if (typeof wanted !== 'string' || wanted === '') {
    return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
  }

  /*
   * A FAILED READ IS NOT "THAT PROJECT DOES NOT EXIST". If the list cannot be
   * read, the switch is refused and says so, rather than being applied
   * optimistically or silently declined.
   */
  // Every page of the list: one read stops at 200, and the 201st production could not be switched to.
  const listed = await loadProjectTitles(session);
  if (!listed.ok) {
    return NextResponse.json(
      { error: 'the productions could not be read, so nothing was switched' },
      { status: 502 },
    );
  }
  const found = listed.value.some((p) => p.id === wanted);
  if (!found) {
    /* Not yours and does not exist read alike, as everywhere else in this API. */
    return NextResponse.json({ error: 'production not found' }, { status: 404 });
  }

  /*
   * REMEMBERED PER PERSON, NOT PER BROWSER (Update 5, Prompt 15g): the next
   * sign-in, on any device, opens on this production. The cookie below is what
   * this browser shows now; a failed write leaves the switch made here and the
   * previous choice remembered, and says nothing — it is a convenience.
   */
  await apiFetch(session, '/v1/me/preferences/context.project', {
    method: 'PUT', body: JSON.stringify({ value: { projectId: wanted } }),
  }).catch(() => null);

  const response = NextResponse.json({ projectId: wanted });
  /*
   * THE SAME ATTRIBUTES THE LOGIN USES, deliberately — a second spelling of a
   * cookie's security properties is a second chance to get one wrong. `secure`
   * is inherited from the request rather than decided from NODE_ENV, matching
   * the reasoning in app/api/login/route.ts.
   */
  response.cookies.set(SESSION_COOKIE.project, wanted, {
    httpOnly: true,
    sameSite: 'strict' as const,
    path: '/',
    secure: new URL(request.url).protocol === 'https:',
  });
  return response;
}
