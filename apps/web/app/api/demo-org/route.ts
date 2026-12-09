/**
 * Is the signed-in org a DEMO org? Asked of the server, never guessed.
 *
 * `DemoBanner` fetches this on every page. It proxies `/v1/orgs/current`, which
 * returns `orgs.source` (migration 0077): 'demo' only after
 * scripts/seed-demo.mts has run on the org. A production org and every e2e org
 * answer 'user', and the banner renders nothing.
 *
 * Same shape as the other proxy routes here — `readSession` then `apiFetch` —
 * and deliberately a route of its own rather than a field bolted onto
 * `/api/dev-login`: that route answers 404 when the dev shim is off, and a demo
 * org is a fact about the DATA, not about how you signed in.
 */
import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

export async function GET(): Promise<Response> {
  const session = await readSession();
  /* Nobody signed in is in no studio, so in no demo one: said, not refused, or every visitor to a public page (About,
     sign-in, plans) logged a 401 in the browser on every page (the UI sweep, 9 December 2026). */
  if (session === null) return NextResponse.json({ demo: false, name: null });
  const result = await apiFetch<{ id: string; name: string; source?: string }>(
    session, '/v1/orgs/current',
  );
  if (!result.ok || result.body === null) {
    return NextResponse.json({ demo: false, name: null }, { status: result.status });
  }
  return NextResponse.json({
    demo: result.body.source === 'demo',
    name: result.body.name,
    source: result.body.source ?? 'user',
  });
}
