/**
 * /sign-in — the way in (Update 5, Prompt 6): the role grid, then Sign in or
 * Create account. Every signed-out page links here with `?next=` its own path.
 */
import type { Metadata } from 'next';

import { AccountForm } from '../../components/AccountForm';
import { AccountPage } from '../../components/AccountPage';
import { readRoles } from '../../lib/account-roles';

export const metadata: Metadata = { title: 'Sign in — Costume AI' };
export const dynamic = 'force-dynamic';

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; tab?: string }> }): Promise<React.ReactElement> {
  const q = await searchParams;
  const roles = await readRoles();
  return (
    <AccountPage title="Sign in to Costume AI">
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached, so you cannot sign in just now. Refresh to try again.</p>
        : <AccountForm roles={roles} tab={q.tab === 'signup' ? 'signup' : 'signin'} persona={null} next={q.next ?? null} />}
    </AccountPage>
  );
}
