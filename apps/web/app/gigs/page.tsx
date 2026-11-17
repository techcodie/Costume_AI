/**
 * FREELANCE GIGS (preview36 layer 34, "Leads"): post what you need for
 * freelancers, tailors and studios. Not shared across organisations yet (D15):
 * the gigs you post are kept in this browser, and the board says so
 * (components/GigsBoard.tsx). Your name and email start the contact.
 */
import { GigsBoard } from '../../components/GigsBoard';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Gigs(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Freelance <em>gigs</em></>;
  if (session === null) return <PageShell active="gigs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="gigs" title={title} crumb="Post what you need">
      <GigsBoard orgId={session.orgId} me={who} />
    </PageShell>
  );
}
