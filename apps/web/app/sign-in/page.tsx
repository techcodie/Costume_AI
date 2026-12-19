/**
 * /sign-in — the way in (Update 5, Prompt 6; laid out by Prompt 18): the role
 * grid on a glass panel beside the navy brand panel, then the chosen role's
 * Sign in or Create account. Every signed-out page links here with `?next=`
 * its own path. The help pill's details are the public care read (no session).
 */
import type { Metadata } from 'next';

import { AccountForm } from '../../components/AccountForm';
import { AccountPage } from '../../components/AccountPage';
import { SignedInNote } from '../../components/SignedInNote';
import { readRoles } from '../../lib/account-roles';
import { sameSitePath } from '../../lib/next-path';
import { readPublicCare } from '../../lib/care-server';
import { apiFetch, readSession } from '../../lib/proxy';

export const metadata: Metadata = { title: 'Sign in — CostumeAI Studio' };
export const dynamic = 'force-dynamic';

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; tab?: string }> }): Promise<React.ReactElement> {
  const q = await searchParams;
  const next = sameSitePath(q.next);
  const [roles, care, who] = await Promise.all([readRoles(), readPublicCare(), signedInAs()]);
  return (
    <AccountPage title={roles === null ? 'Sign in to CostumeAI' : undefined}>
      {who === null ? null : <SignedInNote who={who} />}
      {/*
        Signed in and sent here to open a page: say the way on. A page reached from a mail link can arrive without
        the session (sameSite strict cookies) and send a person who IS signed in here; signing in again is not the
        only way back. A plain <a>: a real page load, with the session.
      */}
      {who === null || next === null ? null : (
        <p className="acct__note" data-testid="sign-in-continue">
          <a className="link" href={next}>Continue to the page you were opening</a>
        </p>
      )}
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached, so you cannot sign in just now. Refresh to try again.</p>
        : <AccountForm roles={roles} tab={q.tab === 'signup' ? 'signup' : 'signin'} persona={null} next={q.next ?? null} care={care} />}
    </AccountPage>
  );
}

/** Who this browser is signed in as, if anyone: the name and email the account carries, or null. */
async function signedInAs(): Promise<string | null> {
  const session = await readSession();
  if (session === null) return null;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  if (me === null || !me.ok) return null;
  const name = me.body.displayName?.trim() ?? '';
  return name === '' || name.toLowerCase() === me.body.email.toLowerCase() ? me.body.email : `${name} (${me.body.email})`;
}
