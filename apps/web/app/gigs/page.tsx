/**
 * FREELANCE GIGS — THE LEADS BOARD (preview36 layer 34): every studio's
 * leads, shared since Update 5, Prompt 9 (D15). Posting publishes at once
 * (components/GigsBoard.tsx). Your name and email start the contact, which
 * stays with your studio. `?post=1` — the care strip's "Post a lead" (Update 5,
 * Prompt 12) — opens the form.
 */
import { GigsBoard } from '../../components/GigsBoard';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Gigs({ searchParams }: { searchParams: Promise<{ post?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Freelance <em>gigs</em></>;
  if (session === null) return <PageShell active="gigs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="gigs" title={title} crumb="Post what you need">
      <GigsBoard orgId={session.orgId} me={who} startPosting={(await searchParams).post === '1'} />
    </PageShell>
  );
}
