/**
 * THE DISCUSSION ROOM (preview36 layer 29): groups for the production the
 * session is in, with messages and shared pictures to approve, reject and
 * comment on. A preview: what it holds is kept in this browser and reaches
 * nobody, and the page says so (components/DiscussionRoom.tsx).
 *
 * Who can be in a group is read here: you, the actors linked to the
 * production's characters, and the workshops it has sent work to. Its team is
 * the one the setup keeps in this browser, read by the room itself.
 */
import { DiscussionRoom } from '../../components/DiscussionRoom';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { loadActors, loadProject } from '../../lib/project-profile';
import { apiFetch, readSession } from '../../lib/proxy';
import type { RequestCard } from '../../lib/tailor-requests';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const title = <>Discussion <em>room</em></>;
  const session = await readSession();
  if (session === null) return <PageShell active="discussion" title={title} crumb="Not signed in"><NoSession /></PageShell>;

  const [project, me, actors, requests] = await Promise.all([
    loadProject(session, session.projectId),
    apiFetch<{ userId: string; displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
    loadActors(session),
    apiFetch<{ requests?: RequestCard[] }>(session, `/v1/projects/${session.projectId}/tailor-requests`).catch(() => null),
  ]);
  if (!project.ok || me === null || !me.ok) {
    return <PageShell active="discussion" title={title} crumb="Could not be read"><ApiUnreachable what="The discussion room" /></PageShell>;
  }
  const p = project.value;

  /* An actor once, with every character of this production they play. */
  const cast = new Map<string, { id: string; name: string; plays: string[] }>();
  if (actors.ok) {
    for (const a of actors.value) {
      for (const c of a.castAs) {
        if (c.projectId !== p.id) continue;
        const at = cast.get(a.id) ?? { id: a.id, name: a.name, plays: [] };
        at.plays.push(c.characterName);
        cast.set(a.id, at);
      }
    }
  }
  /* A workshop once, however many requests it has had. */
  const workshops = requests?.ok === true
    ? [...new Map((requests.body.requests ?? []).map((q) => [q.vendor.id, { id: q.vendor.id, name: q.vendor.name }])).values()]
    : null;

  return (
    <PageShell active="discussion" title={title} crumb={`Groups for ${p.title}`}>
      <DiscussionRoom
        projectId={p.id}
        projectTitle={p.title}
        me={{ userId: me.body.userId, name: me.body.displayName ?? me.body.email }}
        actors={actors.ok ? [...cast.values()] : null}
        workshops={workshops}
      />
    </PageShell>
  );
}
