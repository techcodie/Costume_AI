/** /reset/<token> — the link in the reset mail: a new password, and every session of that person ends (Update 5, Prompt 6). */
import type { Metadata } from 'next';

import { ResetPassword } from '../../../components/AccountActions';
import { AccountPage } from '../../../components/AccountPage';

export const metadata: Metadata = { title: 'Choose a new password — Costume AI' };
export const dynamic = 'force-dynamic';

export default async function Reset({ params }: { params: Promise<{ token: string }> }): Promise<React.ReactElement> {
  const { token } = await params;
  return <AccountPage title="Choose a new password"><ResetPassword token={token} /></AccountPage>;
}
