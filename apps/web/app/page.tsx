import { redirect } from 'next/navigation';

import { apiFetch, readSession } from '../lib/proxy';
import { homeFor } from '../lib/role-nav';

export const dynamic = 'force-dynamic';

/**
 * `/` OPENS YOUR ROLE'S HOME (navigation as preview36, 23 November 2026):
 * preview36 sends each role to its own home (lib/role-nav.ts `homeFor`) — a
 * designer to Designer House, a production house to its portal, and so on.
 * Production Home (`/dashboard`) is Designer House's tab and nobody's
 * landing. Signing in comes here too, so the two agree.
 *
 * Signed out, or a session the API no longer accepts: the sign-in, with no
 * `next`, so that afterwards this page sends the person to their own home.
 * If who you are cannot be read for another reason, Home says so in words
 * rather than this page guessing a role.
 */
export default async function Root(): Promise<never> {
  const session = await readSession();
  if (session === null) redirect('/sign-in');
  const me = await apiFetch<{ persona?: string | null; role?: string | null }>(session, '/v1/me').catch(() => null);
  if (me !== null && me.status === 401) redirect('/sign-in');
  redirect(me !== null && me.ok ? homeFor(me.body.persona, me.body.role ?? null) : '/home');
}
