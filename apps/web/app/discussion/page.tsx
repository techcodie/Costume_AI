/**
 * THE DISCUSSION ROOM (preview36 layer 29): groups for the production the
 * session is in, with messages and shared pictures to approve, reject and
 * comment on — on the server since Update 5, Prompt 7, reaching the people in
 * each group (components/DiscussionRoom.tsx). A notification's link opens a
 * group by `?group=<id>`.
 *
 * EVERY ROLE'S (preview36 completion). A guest — cast, crew, a director, a
 * production house invited to a production — cannot read the studio's list of
 * productions, so the production is found among the ones they are on
 * (`/v1/portal/productions`): the one `?project=` names, else the session's
 * own if it is one of theirs, else the first of theirs by title. They see the
 * groups that include them and are not offered "+ New Group", which the API
 * refuses them.
 */
import Link from 'next/link';

import { DiscussionRoom } from '../../components/DiscussionRoom';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { Session } from '../../lib/api';
import { loadProject } from '../../lib/project-profile';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/;

/** A guest's productions, by title then id: the portal's read of their own memberships. Null when unread. */
async function guestProductions(session: Session): Promise<{ id: string; title: string }[] | null> {
  const r = await apiFetch<{ productions?: { id: string; title: string }[] }>(session, '/v1/portal/productions').catch(() => null);
  return r !== null && r.ok ? r.body.productions ?? [] : null;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ group?: string; project?: string }> }): Promise<React.ReactElement> {
  const title = <>Discussion <em>room</em></>;
  const { group, project: asked } = await searchParams;
  const session = await readSession();
  if (session === null) return <PageShell active="discussion" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ userId: string; displayName: string | null; email: string; role?: string }>(session, '/v1/me').catch(() => null);
  if (me === null || !me.ok) {
    return <PageShell active="discussion" title={title} crumb="Could not be read"><ApiUnreachable what="The discussion room" /></PageShell>;
  }
  const guest = me.body.role === 'guest';
  let production: { id: string; title: string } | null = null;
  let theirs: { id: string; title: string }[] = [];
  if (guest) {
    const mine = await guestProductions(session);
    if (mine === null) return <PageShell active="discussion" title={title} crumb="Could not be read"><ApiUnreachable what="The discussion room" /></PageShell>;
    theirs = mine;
    production = mine.find((x) => typeof asked === 'string' && x.id === asked)
      ?? mine.find((x) => x.id === session.projectId) ?? mine[0] ?? null;
    if (production === null) {
      return (
        <PageShell active="discussion" title={title} crumb="No production yet">
          <p className="tlib__empty" data-testid="room-no-production">You are not on a production in this studio yet, so there is no group to show.</p>
        </PageShell>
      );
    }
  } else {
    const p = await loadProject(session, session.projectId);
    if (!p.ok) return <PageShell active="discussion" title={title} crumb="Could not be read"><ApiUnreachable what="The discussion room" /></PageShell>;
    production = { id: p.value.id, title: p.value.title };
  }
  const here = production;
  return (
    <PageShell active="discussion" title={title} crumb={`Groups for ${here.title}`}>
      {theirs.length > 1 ? (
        <nav className="ptabs" aria-label="Your productions" data-testid="room-productions">
          {theirs.map((x) => (
            <Link key={x.id} href={`/discussion?project=${encodeURIComponent(x.id)}`} className={`ptabs__tab${x.id === here.id ? ' is-current' : ''}`}
              aria-current={x.id === here.id ? 'page' : undefined} data-testid="room-production" data-project={x.id}>{x.title}</Link>
          ))}
        </nav>
      ) : null}
      <DiscussionRoom projectId={here.id} projectTitle={here.title} me={{ userId: me.body.userId, name: me.body.displayName ?? me.body.email }}
        initialGroup={typeof group === 'string' && UUID.test(group) ? group : null}
        canMakeGroups={!guest && me.body.role !== 'viewer'}
        // A guest has no production switch in the bar: their others are the row above, when they have any.
        otherProductions={!guest ? 'menu-bar' : theirs.length > 1 ? 'listed-above' : 'none'} />
    </PageShell>
  );
}
