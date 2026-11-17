/**
 * The server half of a production's setup page: reads what the setup needs —
 * houses and types for the pickers, and for an existing production its
 * scripts, cast and scenes — and hands it to `ProjectSetup`.
 */
import Link from 'next/link';

import {
  loadActors, loadContentTypes, loadHouses, loadProject, loadReferenceNames, loadScripts,
} from '../lib/project-profile';
import { isSetupTab } from '../lib/project-tabs';
import { readSession } from '../lib/proxy';
import { emphasisedTitle } from './ProjectFrame';
import { PageShell } from './PageShell';
import { ProjectSetup } from './ProjectSetup';
import { ApiUnreachable, NoSession } from './StatePanels';

export async function ProjectSetupPage({ projectId, tab, house }: {
  projectId: string | null;
  tab: string | undefined;
  /** `?house=<id>` on a new production: the house it is started from. */
  house?: string | undefined;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const heading = projectId === null ? <>New <em>production</em></> : <>Project <em>setup</em></>;
  if (session === null) return <PageShell active="project-setup" title={heading} crumb="Not signed in"><NoSession /></PageShell>;

  const [houses, types] = await Promise.all([loadHouses(session), loadContentTypes(session)]);
  const houseOptions = houses.ok
    ? houses.value.filter((h) => !h.retired).map((h) => ({ id: h.id, name: h.name, city: h.place?.city ?? null }))
    : null;
  const typeOptions = types.ok ? types.value : null;
  const initialTab = isSetupTab(tab) ? tab : 'overview';

  if (projectId === null) {
    return (
      <PageShell active="project-setup" title={heading} crumb="Only its name is needed to start" item="New production">
        <ProjectSetup mode="new" project={null} houses={houseOptions} contentTypes={typeOptions}
          characters={[]} scenes={[]} scripts={[]} current={false} initialTab={initialTab} initialHouseId={house ?? null} />
      </PageShell>
    );
  }

  const loaded = await loadProject(session, projectId);
  if (!loaded.ok) {
    return (
      <PageShell active="project-setup" title={heading} crumb={loaded.status === 404 ? 'Not found' : 'Could not be read'}>
        {loaded.status === 404 ? (
          <section className="panel panel--empty" data-testid="project-not-found">
            <div className="panel__eyebrow">NOT FOUND</div>
            <h2 className="panel__headline">No production here has that address</h2>
            <p><Link href="/projects">See every production</Link></p>
          </section>
        ) : <ApiUnreachable what="This production" />}
      </PageShell>
    );
  }
  const p = loaded.value;
  const [scripts, names, actors] = await Promise.all([loadScripts(session, p.id), loadReferenceNames(session, p.id), loadActors(session)]);
  /* Who plays whom, by the character's id. */
  const actorOf = new Map<string, string>();
  if (actors.ok) for (const a of actors.value) for (const c of a.castAs) if (c.projectId === p.id) actorOf.set(c.characterId, a.name);

  return (
    <PageShell active="project-setup" title={emphasisedTitle(p.title)} crumb="Editing the production’s details" item={p.title}>
      <ProjectSetup
        mode="edit"
        project={{ id: p.id, title: p.title, contentType: p.contentType, houseId: p.houseId, director: p.director, coverUrl: p.coverUrl }}
        houses={houseOptions}
        contentTypes={typeOptions}
        characters={names.characters.map((c) => ({ id: c.id, name: c.name, actor: actorOf.get(c.id) ?? null }))}
        scenes={names.scenes}
        scripts={scripts.ok ? scripts.value.map((s) => ({ id: s.id, filename: s.filename, status: s.status, sceneCount: s.sceneCount })) : null}
        current={session.projectId === p.id}
        initialTab={initialTab}
      />
    </PageShell>
  );
}
