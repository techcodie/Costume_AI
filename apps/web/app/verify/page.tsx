/** /verify?token= — the link in the confirmation mail (Update 5, Prompt 6). */
import type { Metadata } from 'next';

import { VerifyEmail } from '../../components/AccountActions';
import { AccountPage } from '../../components/AccountPage';

export const metadata: Metadata = { title: 'Confirm your email — Costume AI' };
export const dynamic = 'force-dynamic';

export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string }> }): Promise<React.ReactElement> {
  const { token } = await searchParams;
  return <AccountPage title="Confirm your email"><VerifyEmail token={token ?? null} /></AccountPage>;
}
