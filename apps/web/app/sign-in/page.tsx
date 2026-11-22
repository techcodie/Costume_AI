/**
 * /sign-in — the way in (Update 5, Prompt 6; laid out by Prompt 18): the role
 * grid on a glass panel beside the navy brand panel, then the chosen role's
 * Sign in or Create account. Every signed-out page links here with `?next=`
 * its own path. The help pill's details are the public care read (no session).
 */
import type { Metadata } from 'next';

import { AccountForm } from '../../components/AccountForm';
import { AccountPage } from '../../components/AccountPage';
import { readRoles } from '../../lib/account-roles';
import { readPublicCare } from '../../lib/care-server';

export const metadata: Metadata = { title: 'Sign in — CostumeAI Studio' };
export const dynamic = 'force-dynamic';

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; tab?: string }> }): Promise<React.ReactElement> {
  const q = await searchParams;
  const [roles, care] = await Promise.all([readRoles(), readPublicCare()]);
  return (
    <AccountPage title={roles === null ? 'Sign in to CostumeAI' : undefined}>
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached, so you cannot sign in just now. Refresh to try again.</p>
        : <AccountForm roles={roles} tab={q.tab === 'signup' ? 'signup' : 'signin'} persona={null} next={q.next ?? null} care={care} />}
    </AccountPage>
  );
}
