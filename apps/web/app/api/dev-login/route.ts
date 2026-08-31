// Node runtime: mintDevToken uses node:crypto.
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { SESSION_COOKIE } from '../../../lib/api';
import { DEV_LOGIN_ENABLED } from '../../../lib/dev-login';
import { mintDevToken } from '../../../lib/dev-token';
import { devServerIdentity } from '../../../lib/dev-server-identity';

/**
 * Sign in as the seeded development user.
 *
 * 404 — not 403 — when disabled. An endpoint that says "forbidden" confirms it
 * exists, and a route that does not exist in production should not be
 * discoverable from production.
 */
export async function POST(): Promise<Response> {
  if (!DEV_LOGIN_ENABLED) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const userId = process.env['DEV_USER_ID'];
  const orgId = process.env['DEV_ORG_ID'];
  const projectId = process.env['DEV_PROJECT_ID'];
  const secret = process.env['JWT_SECRET'];
  if (!userId || !orgId || !projectId || !secret) {
    return NextResponse.json({
      error: 'the development shim is enabled but not configured',
      detail: 'DEV_USER_ID, DEV_ORG_ID, DEV_PROJECT_ID and JWT_SECRET must all be set. ' +
        '`pnpm dev` sets them; running `next dev` alone does not.',
    }, { status: 500 });
  }

  const response = NextResponse.json({ ok: true, signedInAs: userId });
  const shared = { httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 60 * 60 * 12 };
  response.cookies.set(SESSION_COOKIE.token, mintDevToken(userId, secret), shared);
  response.cookies.set(SESSION_COOKIE.org, orgId, shared);
  response.cookies.set(SESSION_COOKIE.project, projectId, shared);
  return response;
}

/**
 * The probe the banner already makes, now carrying WHICH SERVER answered it.
 *
 * Deliberately this route rather than a new one: the banner fetches it on every
 * mount anyway, so the identity costs no extra request, and it stays behind the
 * same 404 in production. A separate `/api/version` would be a second endpoint
 * to keep disabled.
 */
export async function GET(): Promise<Response> {
  return DEV_LOGIN_ENABLED
    ? NextResponse.json({ enabled: true, server: devServerIdentity() })
    : NextResponse.json({ error: 'not found' }, { status: 404 });
}
