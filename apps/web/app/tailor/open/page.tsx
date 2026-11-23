/**
 * THE DESK A TAILOR'S OWN ACCOUNT KEEPS (D34) — preview36 completion. The
 * Workshop group's links land here, with `?next=` naming the desk's page.
 *
 *   one desk kept   it opens at once, on that page
 *   several         each with the studio it came from, to choose
 *   none            how to keep one: open the studio's link while signed in
 *
 * A member's page (the member's sign-in), not the desk's: the desk itself is
 * the workshop's own frame at /tailor, opened with its own cookie.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import { deskNext, type KeptDesk } from '../../../lib/workshop-account';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your workshop desk' };

const TITLE = <>Tailor <em>Desk</em></>;

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const q = await searchParams;
  const next = deskNext(typeof q['next'] === 'string' ? q['next'] : null);
  const closed = q['closed'] === '1';
  const session = await readSession();
  if (session === null) return <PageShell active="tailor-desk" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [me, kept] = await Promise.all([
    apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null),
    apiFetch<{ desks?: KeptDesk[] }>(session, '/v1/me/workshop-desks').catch(() => null),
  ]);
  if (me === null || !me.ok || kept === null || !kept.ok || !Array.isArray(kept.body.desks)) {
    return <PageShell active="tailor-desk" title={TITLE} crumb="Could not be read"><ApiUnreachable what="Your workshop desk" /></PageShell>;
  }
  const desks = kept.body.desks;
  const open = (d: KeptDesk): string => `/api/workshop-desks/open?desk=${encodeURIComponent(d.linkId)}&next=${encodeURIComponent(next)}`;
  // One desk, and nothing went wrong opening it: straight there.
  if (desks.length === 1 && !closed && desks[0] !== undefined) redirect(open(desks[0]));
  return (
    <PageShell active="tailor-desk" title={TITLE} crumb="Your workshop desk">
      <div className="hws__stack" data-testid="desk-open">
        {closed ? <p className="prj__note" role="alert" data-testid="desk-open-closed">That desk could not be opened: its link was revoked, or the workshop is no longer active. Ask the production for a new link.</p> : null}
        {me.body.persona !== 'tailor' ? (
          <p className="prj__empty" data-testid="desk-open-not-tailor"><b>A workshop desk opens for a tailor&rsquo;s own account.</b> This account is not one.</p>
        ) : desks.length === 0 ? (
          <p className="prj__empty" data-testid="desk-open-none">
            <b>No desk is kept on your account yet.</b> When a production sends you its desk link, open it while signed in here and choose &ldquo;Open and keep on my account&rdquo;.
          </p>
        ) : (
          <ul className="phw__grid" data-testid="desk-open-list">
            {desks.map((d) => (
              <li key={d.linkId}>
                <div className="phw__card is-static" data-testid="desk-open-desk" data-link={d.linkId}>
                  <span className="phw__av" aria-hidden="true">{d.workshop.charAt(0)}</span>
                  <b className="phw__title">{d.workshop}</b>
                  <span className="phw__sub">From {d.studio}</span>
                  {/* A plain link: it leaves through a route that sets the desk's cookie. */}
                  <a className="button button--primary button--sm" href={open(d)} data-testid="desk-open-go">Open the desk</a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PageShell>
  );
}
