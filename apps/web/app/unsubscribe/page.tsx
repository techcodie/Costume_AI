/**
 * /unsubscribe?t=<token> — the link at the foot of every newsletter, offer and
 * welcome email (0215, apps/api/src/marketing/render.ts). No sign-in: the
 * token in the link is the credential, and it only ever names one address.
 *
 * Opening the page changes nothing: mail programs open links to check them,
 * so the address is unsubscribed only when the button is pressed.
 */
import type { Metadata } from 'next';

import { AccountPage } from '../../components/AccountPage';
import { UnsubscribeChoice } from '../../components/marketing/Unsubscribe';
import { API_BASE } from '../../lib/api';

export const metadata: Metadata = { title: 'Email preferences — Costume AI' };
export const dynamic = 'force-dynamic';

/** The address a "Send a test" mail carries: it names nobody, so it is answered here. */
const TEST_TOKEN = '0'.repeat(32);

export default async function Unsubscribe({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const q = await searchParams;
  const t = typeof q['t'] === 'string' ? q['t'] : '';
  if (t === TEST_TOKEN) {
    return <AccountPage title="Email preferences"><div className="acct" data-testid="unsub-test"><p>This was a test email, so its link names nobody. In the real email, this link unsubscribes the person it was sent to.</p></div></AccountPage>;
  }
  const view = /^[0-9a-f]{32}$/.test(t)
    ? await fetch(`${API_BASE}/v1/marketing/unsubscribe/${t}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? (await r.json()) as { email: string; state: string } : null)).catch(() => null)
    : null;
  if (view === null) {
    return <AccountPage title="Email preferences"><div className="acct" data-testid="unsub-unknown"><p>This link is not one of ours, or it was cut short. Open it again from the email.</p></div></AccountPage>;
  }
  return (
    <AccountPage title="Email preferences">
      <UnsubscribeChoice token={t} email={view.email} state={view.state === 'subscribed' ? 'subscribed' : view.state === 'unsubscribed' ? 'unsubscribed' : 'not_subscribed'} />
    </AccountPage>
  );
}
