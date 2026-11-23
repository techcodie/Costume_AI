/**
 * A workshop's link lands here (Update 3, Prompt 4b, D8 = A): `/tailor/enter?t=…`.
 * The link carries a secret, so this page sends no referrer — nothing it loads
 * learns the address it was opened from.
 */
import type { Metadata } from 'next';

import { TailorEnter } from '../../../components/TailorEnter';
import { DeskGate } from '../../../components/TailorShell';
import { NavBrand } from '../../../components/Sidebar';
import { hasMemberCookie } from '../../../lib/tailor-session';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Open the workshop desk', referrer: 'no-referrer' };

export default async function TailorEnterPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const sp = await searchParams;
  const token = typeof sp['t'] === 'string' && sp['t'] !== '' ? sp['t'] : null;
  if (token === null) return <DeskGate closed={false} member={await hasMemberCookie()} signedOut={sp['out'] === '1'} />;
  // A tailor's own account signed in here may keep the desk on it (D34; preview36 completion).
  const session = await readSession();
  const me = session === null ? null : await apiFetch<{ persona?: string | null; displayName?: string | null; email?: string }>(session, '/v1/me').catch(() => null);
  const account = me?.ok === true && me.body.persona === 'tailor' ? { name: me.body.displayName ?? me.body.email ?? 'your account' } : null;
  return (
    <main className="desk__gate" id="main" data-testid="desk-enter">
      <NavBrand version="Studio · Workshop" />
      <h1 className="page-head__title">Tailor <em>Desk</em></h1>
      <p>
        A production has sent your workshop a link to its desk: the requests sent to you, your replies, your gallery,
        clientele, team, notes, proposals and costing.
      </p>
      <TailorEnter token={token} account={account} />
    </main>
  );
}
