/**
 * THE DISCUSSION ROOM (preview36 layer 29): groups for the production the
 * session is in, with messages and shared pictures to approve, reject and
 * comment on — on the server since Update 5, Prompt 7, reaching the people in
 * each group (components/DiscussionRoom.tsx). A notification's link opens a
 * group by `?group=<id>`.
 */
import { DiscussionRoom } from '../../components/DiscussionRoom';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { loadProject } from '../../lib/project-profile';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ group?: string }> }): Promise<React.ReactElement> {
  const title = <>Discussion <em>room</em></>;
  const { group } = await searchParams;
  const session = await readSession();
  if (session === null) return <PageShell active="discussion" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [project, me] = await Promise.all([
    loadProject(session, session.projectId),
    apiFetch<{ userId: string; displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
  ]);
  if (!project.ok || me === null || !me.ok) {
    return <PageShell active="discussion" title={title} crumb="Could not be read"><ApiUnreachable what="The discussion room" /></PageShell>;
  }
  const p = project.value;
  return (
    <PageShell active="discussion" title={title} crumb={`Groups for ${p.title}`}>
      <DiscussionRoom projectId={p.id} projectTitle={p.title} me={{ userId: me.body.userId, name: me.body.displayName ?? me.body.email }}
        initialGroup={typeof group === 'string' && /^[0-9a-f-]{36}$/.test(group) ? group : null} />
    </PageShell>
  );
}
