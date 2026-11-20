/** /sign-up/<role> — the same form as /sign-in, opened on Create account with the role chosen (Update 5, Prompt 6). */
import type { Metadata } from 'next';

import { AccountForm } from '../../../components/AccountForm';
import { AccountPage } from '../../../components/AccountPage';
import { readRoles } from '../../../lib/account-roles';

export const metadata: Metadata = { title: 'Create an account — Costume AI' };
export const dynamic = 'force-dynamic';

export default async function SignUp({ params }: { params: Promise<{ persona: string }> }): Promise<React.ReactElement> {
  const { persona } = await params;
  const roles = await readRoles();
  return (
    <AccountPage title="Create your Costume AI account">
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached. Refresh to try again.</p>
        : <AccountForm roles={roles} tab="signup" persona={roles.some((r) => r.key === persona) ? persona : null} next={null} />}
    </AccountPage>
  );
}
