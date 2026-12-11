/**
 * /sign-up with no role — the same form, opened on Create account with the roles to choose from.
 *
 * The forum, the discussion page and the gigs page send a guest to `/sign-up` ("Sign in to post", "Sign in or
 * register"), and only `/sign-up/<role>` existed, so every one of those links ended on "This page could not be
 * found" (the UI audit, 11 December 2026).
 */
import type { Metadata } from 'next';

import { AccountForm } from '../../components/AccountForm';
import { AccountPage } from '../../components/AccountPage';
import { readRoles } from '../../lib/account-roles';
import { readPublicCare } from '../../lib/care-server';

export const metadata: Metadata = { title: 'Create an account — CostumeAI Studio' };
export const dynamic = 'force-dynamic';

export default async function SignUpAnyRole(): Promise<React.ReactElement> {
  const [roles, care] = await Promise.all([readRoles(), readPublicCare()]);
  return (
    <AccountPage title={roles === null ? 'Create your CostumeAI account' : undefined}>
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached. Refresh to try again.</p>
        : <AccountForm roles={roles} tab="signup" persona={null} next={null} care={care} />}
    </AccountPage>
  );
}
