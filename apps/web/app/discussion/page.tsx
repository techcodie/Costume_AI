/**
 * THE DISCUSSION ROOM — sir's 7 December Community page (components/people/
 * DiscussionStudio.tsx): the Global forum or My team rooms, and a room as a
 * chat with its Queries. Before it, preview36's groups with pictures to
 * approve (components/DiscussionRoom.tsx, still in the tree); the rooms are
 * the same groups, on the server since Update 5, Prompt 7, and a picture's
 * approve and reject stay under it. A notification's link opens a room by
 * `?group=<id>`.
 *
 * `?view=groups` keeps preview36's room as it was — Create New Group with its
 * five types and Quick add, and every group's pictures to approve — for the
 * work the chat does not draw; the room's info links to it.
 *
 * EVERY ROLE'S (preview36 completion). A guest — cast, crew, a director, a
 * production house invited to a production — cannot read the studio's list of
 * productions, so the production is found among the ones they are on
 * (`/v1/portal/productions`): the one `?project=` names, else the session's
 * own if it is one of theirs, else the first of theirs by title. They see the
 * rooms that include them and are not offered "Create a room", which the API
 * refuses them.
 */
import Link from 'next/link';

import { DiscussionRoom } from '../../components/DiscussionRoom';
import { PageShell } from '../../components/PageShell';
import { DiscussionStudio } from '../../components/people/DiscussionStudio';
import { PublishedWords } from '../../components/site/PublishedWords';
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

export default async function Page({ searchParams }: { searchParams: Promise<{ group?: string; project?: string; view?: string }> }): Promise<React.ReactElement> {
  const title = <>Discussion <em>room</em></>;
  const { group, project: asked, view } = await searchParams;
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
  if (view === 'groups') {
    return (
      <PageShell active="discussion" title={title} crumb={`Groups for ${here.title}`}>
        {theirs.length > 1 ? (
          <nav className="ptabs" aria-label="Your productions" data-testid="room-productions">
            {theirs.map((x) => (
              <Link key={x.id} href={`/discussion?project=${encodeURIComponent(x.id)}&view=groups`} className={`ptabs__tab${x.id === here.id ? ' is-current' : ''}`}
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
  // Where the people are: a message's name line shows a city and a flag from it (0165's place).
  const place = await apiFetch<{ city?: string | null; country?: string | null }>(session, '/v1/me/place').catch(() => null);
  const where = place !== null && place.ok ? place.body : {};
  return (
    <PageShell active="discussion" title={title} crumb={`Rooms for ${here.title}`} bare keepCrumbs>
      {/* Its Community heading is Community's text (/graphic-designers): it reads the words Community published. */}
      <PublishedWords page="community">
      <DiscussionStudio key={here.id} projectId={here.id} projectTitle={here.title}
        me={{ userId: me.body.userId, name: me.body.displayName ?? me.body.email, city: where.city ?? null, country: where.country ?? null }}
        role={me.body.role ?? 'member'}
        initialGroup={typeof group === 'string' && UUID.test(group) ? group : null}
        // A guest on more than one production switches here; a studio member, in the Menu bar.
        productions={theirs.length > 1 ? theirs : []} />
      </PublishedWords>
    </PageShell>
  );
}
