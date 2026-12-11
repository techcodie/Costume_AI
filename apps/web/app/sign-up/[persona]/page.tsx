/** /sign-up/<role> — the same form as /sign-in, opened on Create account with the role chosen (Update 5, Prompt 6; Prompt 18's layout). */
import type { Metadata } from 'next';

import { AccountForm } from '../../../components/AccountForm';
import { AccountPage } from '../../../components/AccountPage';
import { readRoles } from '../../../lib/account-roles';
import { readPublicCare } from '../../../lib/care-server';

export const metadata: Metadata = { title: 'Create an account — CostumeAI Studio' };
export const dynamic = 'force-dynamic';

export default async function SignUp({ params, searchParams }: { params: Promise<{ persona: string }>; searchParams: Promise<{ next?: string }> }): Promise<React.ReactElement> {
  const { persona } = await params;
  // Where to go once the account exists — a class join link (0191) sends a new student back to itself. AccountForm
  // follows only a path on this site.
  const { next } = await searchParams;
  const [roles, care] = await Promise.all([readRoles(), readPublicCare()]);
  return (
    // The form names itself: the chosen role's name, or "Sign in to CostumeAI" over the roles.
    <AccountPage title={roles === null ? 'Create your CostumeAI account' : undefined}>
      {roles === null
        ? <p className="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached. Refresh to try again.</p>
        : <AccountForm roles={roles} tab="signup" persona={roles.some((r) => r.key === persona) ? persona : null} next={next ?? null} care={care} />}
    </AccountPage>
  );
}
