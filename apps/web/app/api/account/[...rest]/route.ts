// Node runtime: forwards to the API and sets or clears the session cookies.
export const runtime = 'nodejs';

/**
 * EVERY ACCOUNT ACTION FROM THE BROWSER — Update 5, Prompt 6.
 *
 *   POST   /api/account/signup                  → /v1/auth/signup, then the session's cookies
 *   POST   /api/account/logout                  → /v1/auth/logout, then the cookies cleared
 *   POST   /api/account/verify | forgot | reset → passed through (no session needed)
 *   POST   /api/account/verify-resend           → /v1/auth/verify/resend
 *   POST   /api/account/password                → /v1/auth/password, then the new session's cookies
 *   GET    /api/account/sessions                DELETE /api/account/sessions/<id>
 *   PATCH  /api/account/me                      → /v1/me/account (name, answers)
 *   POST   /api/account/invitations/<token>/accept → the invited organisation's session
 *   POST   /api/account/student-invites/<token>/accept → a class join link (0191): the class studio's session
 *   GET    /api/account/studios                 → /v1/me/studios (0191): every studio the person belongs to
 *   POST   /api/account/studios/<orgId>/switch  → a session in one of them (0191), replacing this one's cookies
 *   POST   /api/account/demo                    → /v1/auth/demo (DEMO_MODE only)
 *
 * The password is in scope for one fetch and is never logged or returned; the
 * token goes into an httpOnly cookie, never to page script.
 */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../../lib/api';
import { readSession } from '../../../../lib/proxy';
import { clearSessionCookies, forwardedHeaders, setSessionCookies, type IssuedSession } from '../../../../lib/session-cookies';

type Params = { params: Promise<{ rest: string[] }> };

const PUBLIC: Record<string, string> = { signup: '/v1/auth/signup', verify: '/v1/auth/verify', forgot: '/v1/auth/forgot', reset: '/v1/auth/reset', demo: '/v1/auth/demo' };
const SETS_SESSION = new Set(['signup', 'password', 'demo', 'accept']);

async function forward(request: Request, method: string, path: string, authed: boolean, sets: boolean): Promise<Response> {
  const session = authed ? await readSession() : null;
  if (authed && session === null) return NextResponse.json({ error: 'You are signed out. Sign in again.' }, { status: 401 });
  const body = method === 'GET' || method === 'DELETE' ? undefined : await request.text();
  const upstream = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...forwardedHeaders(request), ...(session === null ? {} : { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId }) },
    ...(body === undefined ? {} : { body: body === '' ? '{}' : body }),
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The studio could not be reached. Try again.' }, { status: 503 });
  if (upstream.status === 204) return new NextResponse(null, { status: 204 });
  const answer = await upstream.json().catch(() => ({})) as IssuedSession & { error?: string; persona?: string | null; pending?: boolean; message?: string };
  if (!upstream.ok || !sets) return NextResponse.json(answer, { status: upstream.status });
  /* Sir's approval queue (0165): a sign-up that waits for an admin issues no session, so no cookie is set from it. */
  if (answer.pending === true) return NextResponse.json({ pending: true, message: answer.message ?? '' }, { status: upstream.status });
  const response = NextResponse.json({ ok: true, persona: answer.persona ?? null, orgId: answer.orgId, projectId: answer.projectId }, { status: upstream.status });
  setSessionCookies(response, answer);
  return response;
}

export async function POST(request: Request, { params }: Params): Promise<Response> {
  const { rest } = await params;
  const [action, a, b] = rest;
  if (action === undefined) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (action === 'logout') {
    const session = await readSession();
    if (session !== null) {
      await fetch(`${API_BASE}/v1/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId, 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    }
    const response = NextResponse.json({ ok: true });
    clearSessionCookies(response);
    return response;
  }
  if (PUBLIC[action] !== undefined) return forward(request, 'POST', PUBLIC[action] as string, false, SETS_SESSION.has(action));
  if (action === 'verify-resend') return forward(request, 'POST', '/v1/auth/verify/resend', true, false);
  if (action === 'password') return forward(request, 'POST', '/v1/auth/password', true, true);
  if (action === 'invitations' && a !== undefined && b === 'accept') return forward(request, 'POST', `/v1/invitations/${encodeURIComponent(a)}/accept`, true, true);
  if (action === 'student-invites' && a !== undefined && b === 'accept') return forward(request, 'POST', `/v1/students/invites/${encodeURIComponent(a)}/accept`, true, true);
  if (action === 'studios' && a !== undefined && b === 'switch') return forward(request, 'POST', `/v1/me/studios/${encodeURIComponent(a)}/switch`, true, true);
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const { rest } = await params;
  if (rest[0] === 'sessions') return forward(request, 'GET', '/v1/auth/sessions', true, false);
  if (rest[0] === 'studios' && rest.length === 1) return forward(request, 'GET', '/v1/me/studios', true, false);
  if (rest[0] === 'invitation' && rest[1] !== undefined) return forward(request, 'GET', `/v1/invitations/${encodeURIComponent(rest[1])}`, false, false);
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}

export async function DELETE(request: Request, { params }: Params): Promise<Response> {
  const { rest } = await params;
  if (rest[0] === 'sessions' && rest[1] !== undefined) return forward(request, 'DELETE', `/v1/auth/sessions/${encodeURIComponent(rest[1])}`, true, false);
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  const { rest } = await params;
  if (rest[0] === 'me') return forward(request, 'PATCH', '/v1/me/account', true, false);
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}
