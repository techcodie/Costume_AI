/**
 * Keep the desk a studio's link opens on the signed-in tailor's own account,
 * then open it (D34; preview36 completion). The link's token goes to POST
 * /v1/me/workshop-desks as the member; on success the account opens the desk
 * and the desk's cookie is set, as the link's way in sets it. Every refusal is
 * passed on as the API said it.
 */
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';
import { openKeptDesk } from '../../../../lib/workshop-account';

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'Sign in to your own account to keep this desk on it.' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  // The API's throttle and its Secure decision read these, as the link's way in passes them on (api/tailor-enter).
  const forwarded: Record<string, string> = {};
  for (const h of ['x-forwarded-for', 'x-forwarded-proto']) {
    const v = request.headers.get(h);
    if (v !== null) forwarded[h] = v;
  }
  const kept = await apiFetch<{ linkId?: string; workshop?: string; error?: string; retryAfterSeconds?: number }>(
    session, '/v1/me/workshop-desks', { method: 'POST', body: JSON.stringify({ token: input['token'] }), headers: forwarded },
  ).catch(() => null);
  if (kept === null) return NextResponse.json({ error: 'The desk could not be reached. Nothing changed — try again.' }, { status: 503 });
  const answer = kept.body ?? {};
  if (!kept.ok || typeof answer.linkId !== 'string') {
    const wait = kept.status === 429 && typeof answer.retryAfterSeconds === 'number' ? { retryAfterSeconds: answer.retryAfterSeconds } : {};
    return NextResponse.json({ error: answer.error ?? 'This link does not open a workshop desk. Ask for a new one.', ...wait }, { status: kept.status });
  }
  const workshop = answer.workshop ?? null;
  const opened = await openKeptDesk(session, answer.linkId, request.headers.get('x-forwarded-proto'), () => NextResponse.json({ ok: true, workshop }));
  return opened instanceof NextResponse ? opened : NextResponse.json({ error: opened.error }, { status: opened.status });
}
