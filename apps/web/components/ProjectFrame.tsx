/**
 * ONE PRODUCTION'S PROFILE FRAME (preview36 layer 23 `projectProfile`, with
 * layer 27's banner, metadata and cast carousel).
 *
 * The banner's stored facts — cover, type, house, genre, director, scripts and
 * the parser's scene count — are read here, on the server. The details a
 * production has no column for yet (logline, language, shoot dates and the
 * rest) are `ProjectBannerDetails`, read from this browser. The cast strip is
 * the parser's characters with the actors your team linked to them.
 *
 * A production that is not in this organisation is a 404 panel, one the API
 * refuses this person (a guest of the studio) says it is not open to their
 * role, and one that could not be read says so; none renders the tab underneath.
 */
import Link from 'next/link';

import {
  PROJECT_STATUS_LABEL, currentScript, loadActors, loadCharacters, loadProject, loadResearchCount, loadScripts,
  type CastActor, type Loaded, type ProjectScript, type ProjectSummary, type RosterCharacter,
} from '../lib/project-profile';
import type { Session } from '../lib/api';
import { hierarchyHref } from '../lib/designer-hierarchy';
import { projectTabs } from '../lib/project-tabs';
import { researchHref } from '../lib/research-tags';
import { apiFetch, readSession } from '../lib/proxy';
import { ProjectBannerDetails, SwitchAndOpen } from './ProjectBannerDetails';
import { PageShell } from './PageShell';
import { SectionTabs } from './SectionTabs';
import { ApiUnreachable, NoSession } from './StatePanels';
import { ConnectedLayout } from './ConnectedPanel';
import { NextStep } from './NextStep';
import { hrefFor } from '../lib/entities';

/** The design's title: the last word emphasised, as every page title here is. */
export function emphasisedTitle(title: string): React.ReactNode {
  const at = title.trimEnd().lastIndexOf(' ');
  if (at <= 0) return <em>{title}</em>;
  return <>{title.slice(0, at + 1)}<em>{title.slice(at + 1)}</em></>;
}

/** What a tab is given: the production, read once here, and whether it is the session's. */
export interface ProjectContext { project: ProjectSummary; current: boolean }

export async function ProjectFrame({ projectId, tab, render }: {
  projectId: string;
  /** The profile tab this page is (`lib/project-tabs.ts`). */
  tab: string;
  /** The tab's content. Called only once the production has been read; it may read more itself. */
  render: (ctx: ProjectContext) => React.ReactNode | Promise<React.ReactNode>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return <PageShell active="project" title={<>Pro<em>ject</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const loaded = await loadProject(session, projectId);
  if (!loaded.ok) {
    const refused = loaded.status === 403;
    return (
      <PageShell active="project" title={<>Pro<em>ject</em></>} crumb={loaded.status === 404 ? 'Not found' : refused ? 'Not open to you' : 'Could not be read'}>
        {loaded.status === 404 ? (
          <section className="panel panel--empty" data-testid="project-not-found">
            <div className="panel__eyebrow">NOT FOUND</div>
            <h2 className="panel__headline">No production here has that address</h2>
            <p><Link href="/projects">See every production</Link></p>
          </section>
        ) : refused ? <NoAccess session={session} projectId={projectId} /> : <ApiUnreachable what="This production" />}
      </PageShell>
    );
  }
  const p = loaded.value;
  const [scripts, characters, actors, research] = await Promise.all([
    loadScripts(session, p.id), loadCharacters(session, p.id), loadActors(session), loadResearchCount(session, p.id),
  ]);
  const script = scripts.ok ? currentScript(scripts.value) : undefined;
  const current = session.projectId === p.id;
  const body = await render({ project: p, current });

  return (
    <PageShell
      active="project"
      title={emphasisedTitle(p.title)}
      crumb={[p.contentLabel, p.houseName].filter((x) => x !== null).join(' · ') || 'No type or production house set'}
      item={p.title}
      action={<Link className="button button--primary" href={hrefFor('production', p.id, { view: 'edit' })} data-testid="project-edit">Edit project details</Link>}
    >
      {/* Update 5, Prompt 15b: the production's Connected rail, beside every tab. */}
      <ConnectedLayout kind="production" id={p.id}>
        <ProjectBanner project={p} script={script} scripts={scripts} current={current} research={research} />
        <CastStrip projectId={p.id} characters={characters} actors={actors} />
        <SectionTabs tabs={projectTabs(p.id)} active={tab} label={`${p.title}: parts`} testid="project-tab" variant="profile" />
        <div className="prj__body" data-testid={`project-body-${tab}`}>{body}</div>
        {/* Update 5, Prompt 15f: the production's next step, from the record. */}
        <NextStep kind="production" id={p.id} />
      </ConnectedLayout>
    </PageShell>
  );
}

/**
 * A REFUSAL, SAID AS ONE (before the deploy, 23 November 2026).
 *
 * A production house, an actor, a director or crew invited to a production is
 * a guest of its studio, and a production's own pages are the costume team's:
 * the API refuses a guest here (403, apps/api/src/auth/guests.ts). That answer
 * used to be drawn as "Cannot reach the breakdown service" — an outage that
 * was not one, sending them to start an API that was running. The way to this
 * production that IS theirs is their portal, by the account's role; anyone
 * else is sent Home.
 */
const PORTAL_FOR: Readonly<Record<string, (id: string) => { href: string; label: string }>> = {
  production: (id) => ({ href: `/portal/house/${encodeURIComponent(id)}`, label: 'Open it in your production house portal' }),
  cast: (id) => ({ href: `/portal/cast/${encodeURIComponent(id)}`, label: 'Open it in your projects' }),
  director: () => ({ href: '/portal/reviews', label: 'See the looks awaiting your notes' }),
  crew: () => ({ href: '/portal/reviews', label: 'See the looks awaiting your notes' }),
};

async function NoAccess({ session, projectId }: { session: Session; projectId: string }): Promise<React.ReactElement> {
  const me = await apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null);
  const persona = me !== null && me.ok ? me.body.persona ?? null : null;
  const way = (persona === null ? undefined : PORTAL_FOR[persona])?.(projectId) ?? { href: '/home', label: 'Back to Home' };
  return (
    <section className="panel panel--empty" data-testid="project-no-access">
      <div className="panel__eyebrow">NOT OPEN TO YOUR ROLE</div>
      <h2 className="panel__headline">This production&rsquo;s own pages are for its costume team</h2>
      <p><Link href={way.href} data-testid="project-no-access-way">{way.label}</Link></p>
    </section>
  );
}

function ProjectBanner({ project: p, script, scripts, current, research }: {
  project: ProjectSummary;
  script: ProjectScript | undefined;
  scripts: Loaded<ProjectScript[]>;
  current: boolean;
  /** Research saved and tagged to this production (Update 5, Prompt 13a). */
  research: Loaded<number>;
}): React.ReactElement {
  const facts: [string, string][] = [];
  if (p.status !== null) facts.push(['Status', PROJECT_STATUS_LABEL[p.status] ?? p.status]);
  if (p.genre.length > 0) facts.push(['Genre', p.genre.join(', ')]);
  if (p.director !== null && p.director !== '') facts.push(['Director', p.director]);
  if (script !== undefined) {
    facts.push(['Scenes', script.sceneCount === null ? '—' : `${script.sceneCount}, as the parser read them`]);
    facts.push(['Script', script.filename]);
  }
  return (
    <section className="prj__banner" data-testid="project-banner" data-project={p.id}>
      <ProjectBannerDetails projectId={p.id} title={p.title} cover={p.coverUrl} typeLabel={p.contentLabel} houseName={p.houseName}>
        <dl className="prj__facts" data-testid="project-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="prj__acts">
          {/* preview36's banner action: this production's team hierarchy. */}
          <Link className="button button--ghost button--sm" href={hierarchyHref(p.id)} data-testid="project-team-hierarchy">Team hierarchy →</Link>
          {script === undefined ? (
            <span className="tprof__muted" data-testid="project-no-script">
              {!scripts.ok ? 'Its scripts could not be read.' : scripts.value.length === 0 ? 'No script yet.' : 'Its script is still being read.'}
            </span>
          ) : (
            <Link className="button button--ghost button--sm" href={hrefFor('script', script.id)} data-testid="project-view-script">View script</Link>
          )}
          <SwitchAndOpen projectId={p.id} current={current} href="/scene" label="Open in Scene Studio" testid="project-open-studio" />
          {/* Update 5, Prompt 13a: the research saved and tagged to this production, in the knowledge base. */}
          {research.ok ? (
            <Link className="button button--ghost button--sm" href={researchHref({ kind: 'project', ref: p.id })} data-testid="project-research" data-count={research.value}>
              Research · {research.value}
            </Link>
          ) : <span className="tprof__muted" role="status" data-testid="project-research-unread">Its research could not be read.</span>}
        </div>
      </ProjectBannerDetails>
    </section>
  );
}

function CastStrip({ projectId, characters, actors }: {
  projectId: string;
  characters: Loaded<RosterCharacter[]>;
  actors: Loaded<CastActor[]>;
}): React.ReactElement | null {
  if (!characters.ok) {
    return <p className="tprof__muted" data-testid="project-cast-unreadable">The cast could not be read.</p>;
  }
  if (characters.value.length === 0) return null;
  /* Who plays whom, by the character's id: the link your team made. */
  const actorOf = new Map<string, string>();
  if (actors.ok) {
    for (const a of actors.value) {
      for (const c of a.castAs) if (c.projectId === projectId) actorOf.set(c.characterId, a.name);
    }
  }
  return (
    <section className="prj__cast" aria-label="Cast" data-testid="project-cast-strip">
      <div className="prj__strip-head">
        <span className="prj__kicker">Cast · {characters.value.length}</span>
        <Link className="prj__more" href={hrefFor('production', projectId, { view: 'cast' })}>All cast</Link>
      </div>
      <ul className="prj__carousel">
        {characters.value.map((c) => (
          <li key={c.id}>
            <Link className="prj__cast-card" href={hrefFor('character', c.id)} data-testid="project-cast-card" data-character={c.id}>
              <b>{actorOf.get(c.id) ?? (actors.ok ? 'No actor yet' : 'Actor not read')}</b>
              <small title={`as ${c.canonicalName}`}>as {c.canonicalName}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
