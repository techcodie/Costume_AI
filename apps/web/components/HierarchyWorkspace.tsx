/**
 * THE TEAM-HIERARCHY WORKSPACE (preview36 `hierPW`, design 16714–16720, over
 * the project workspace `renderPW`, 15632–15660): a hierarchy card opens one
 * place for a production — its poster, name, type and house, "Project
 * profile", "Chat" and "Open in Scene Studio", then the design's tabs: Team ·
 * Scenes & Characters · Looks · Review · Script · Chat.
 *
 * JOINED, NOT REBUILT. Each tab is a page that already exists, rendered here:
 *   Team                 the production profile's team and hierarchy (ProjectTeam)
 *   Scenes & Characters  the profile's Scenes and Cast tabs (ProjectScenes, ProjectCast)
 *   Looks, Review        the look reviews the team saves (HierarchyLooks), opening the review desk
 *   Script               My Canvas's book reader (ScriptReader), every scene read page by page
 *   Chat                 the Discussion room for this production (DiscussionRoom)
 *
 * A tab's count is shown only where a real one was read: the team kept for
 * the production, the parser's scenes, the looks, and the looks waiting for
 * review (the API's verdict). Script and Chat carry none — the design's chat
 * count is of messages, which no read here returns, so no number stands in.
 *
 * A production outside the organisation is the 404 panel; one that could not
 * be read says so; neither draws the tabs.
 */
import Link from 'next/link';

import { HIERARCHY_TABS, hierarchyHref, type HierarchyTab } from '../lib/designer-hierarchy';
import { hrefFor } from '../lib/entities';
import { currentScript, loadProject, loadScenes, loadScripts, type ProjectSummary } from '../lib/project-profile';
import type { Session } from '../lib/api';
import { apiFetch, readSession } from '../lib/proxy';
import { ProjectPoster } from './DesignerHouse';
import { DiscussionRoom } from './DiscussionRoom';
import { HierarchyLooks, HierarchyReview, type WorkspaceLook } from './HierarchyLooks';
import { PageShell } from './PageShell';
import { SwitchAndOpen } from './ProjectBannerDetails';
import { ProjectTeam } from './ProjectKept';
import { ProjectCast, ProjectScenes } from './ProjectRecords';
import { ScriptReader, type StudioScript } from './Sections';
import { SectionTabs } from './SectionTabs';
import { ApiUnreachable, NoSession } from './StatePanels';

const TITLE = <>Team <em>hierarchy</em></>;
/*
 * The trail is Designer House, whose tabs hold every production's hierarchy. "Team hierarchy" is passed as the item
 * so the shell does not fall back to the side menu's "Designer House · Team hierarchy"; the breadcrumb leaves it out
 * because the head line says it, and the hero names the production (named once, the client, 20 December).
 */
const BACK = { name: 'Designer House', href: '/designer' };
const HERE = 'Team hierarchy';

/** The team kept for the production, counted; null when it could not be read. */
async function teamCount(session: Session, projectId: string): Promise<number | null> {
  try {
    const r = await apiFetch<{ items?: unknown[] }>(session, `/v1/projects/${projectId}/records/team`);
    return r.ok && Array.isArray(r.body.items) ? r.body.items.length : null;
  } catch {
    return null;
  }
}

/** Every look of the production with its review, as the review desk reads them; null when unread. */
async function looksOf(session: Session, projectId: string): Promise<WorkspaceLook[] | null> {
  try {
    const r = await apiFetch<{ reviews?: (Omit<WorkspaceLook, 'sketch' | 'awaitingNotes'> & { sketch?: WorkspaceLook['sketch']; awaitingNotes?: boolean })[] }>(
      session, `/v1/look-reviews/projects/${projectId}`);
    if (!r.ok || !Array.isArray(r.body.reviews)) return null;
    return r.body.reviews.map((l) => ({ ...l, sketch: l.sketch ?? null, awaitingNotes: l.awaitingNotes === true }));
  } catch {
    return null;
  }
}

function Unread({ what }: { what: string }): React.ReactElement {
  return <p className="tprof__error" role="alert" data-testid="hws-unread">{what} could not be read. Nothing here is guessed; reload to try again.</p>;
}

async function ScriptTab({ session, project }: { session: Session; project: ProjectSummary }): Promise<React.ReactElement> {
  const scripts = await loadScripts(session, project.id);
  if (!scripts.ok) return <Unread what="Its scripts" />;
  const current = currentScript(scripts.value);
  if (current === undefined) {
    return <p className="prj__empty" data-testid="hws-no-script"><b>No script yet.</b> Upload it in Scene Studio and it reads here as a book.</p>;
  }
  try {
    const [list, scenes] = await Promise.all([
      apiFetch<{ scripts?: StudioScript[] }>(session, '/v1/content-studio/scripts'),
      loadScenes(session, project.id, current.id),
    ]);
    const script = list.ok ? (list.body.scripts ?? []).find((s) => s.id === current.id) : undefined;
    if (script === undefined || !scenes.ok) return <Unread what="The script" />;
    return <ScriptReader script={script} scenes={scenes.value} houseName={project.houseName} current={session.projectId === project.id} />;
  } catch {
    return <Unread what="The script" />;
  }
}

async function ChatTab({ session, project }: { session: Session; project: ProjectSummary }): Promise<React.ReactElement> {
  const me = await apiFetch<{ userId: string; displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  if (me === null || !me.ok) return <Unread what="Who you are" />;
  return <DiscussionRoom projectId={project.id} projectTitle={project.title} me={{ userId: me.body.userId, name: me.body.displayName ?? me.body.email }} initialGroup={null} />;
}

export async function HierarchyWorkspace({ projectId, tab }: { projectId: string; tab: HierarchyTab }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return <PageShell active="designer-hierarchy" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const loaded = await loadProject(session, projectId);
  if (!loaded.ok) {
    return (
      <PageShell active="designer-hierarchy" title={TITLE} crumb={loaded.status === 404 ? 'Not found' : 'Could not be read'} section={BACK} item={HERE}>
        {loaded.status === 404 ? (
          <section className="panel panel--empty" data-testid="hierarchy-not-found">
            <div className="panel__eyebrow">NOT FOUND</div>
            <h2 className="panel__headline">No production here has that address</h2>
            <p><Link href="/designer/hierarchy">See every production&rsquo;s team</Link></p>
          </section>
        ) : <ApiUnreachable what="This production" />}
      </PageShell>
    );
  }
  const p = loaded.value;
  const current = session.projectId === p.id;
  const [team, looks] = await Promise.all([teamCount(session, p.id), looksOf(session, p.id)]);
  const counts: Partial<Record<HierarchyTab, number | null>> = {
    team, breakdown: p.scenes, looks: looks === null ? null : looks.length,
    review: looks === null ? null : looks.filter((l) => l.awaitingNotes).length,
  };
  const tabs = HIERARCHY_TABS.map((t) => ({ key: t.key, label: t.label, href: hierarchyHref(p.id, t.key), count: counts[t.key] ?? null }));

  let body: React.ReactNode;
  if (tab === 'team') body = <ProjectTeam projectId={p.id} />;
  else if (tab === 'breakdown') {
    body = (
      <div className="hws__stack">
        <section className="hws__panel" aria-label="Scenes"><h3 className="hws__panel-title">Scenes</h3><ProjectScenes projectId={p.id} current={current} /></section>
        <section className="hws__panel" aria-label="Characters"><h3 className="hws__panel-title">Characters</h3><ProjectCast projectId={p.id} /></section>
      </div>
    );
  } else if (tab === 'looks') body = looks === null ? <Unread what="The looks" /> : <HierarchyLooks projectId={p.id} looks={looks} />;
  else if (tab === 'review') body = looks === null ? <Unread what="The look reviews" /> : <HierarchyReview projectId={p.id} looks={looks} />;
  else if (tab === 'script') body = <ScriptTab session={session} project={p} />;
  else body = <ChatTab session={session} project={p} />;

  return (
    /* Named once (the client, 20 December): the head line says Team hierarchy and the hero names the production, so
       the head line's note says what is here rather than the title again, and no crumb repeats the hero's name. */
    <PageShell active="designer-hierarchy" title={TITLE} crumb="One production's team, scenes, looks, reviews, script and chat" section={BACK} item={HERE}>
      <div className="hws" data-testid="hierarchy-workspace" data-project={p.id} data-tab={tab}>
        <section className="hws__head">
          <ProjectPoster title={p.title} cover={p.coverUrl} size="lg" type={p.contentType} />
          <div className="hws__title">
            <h2 className="hws__name" data-testid="hierarchy-title">{p.title}</h2>
            <div className="hws__badges">
              {p.contentLabel === null ? null : <span className="prj__tag">{p.contentLabel}</span>}
              <span className="prj__tag is-quiet">{p.houseName ?? 'No production house set'}</span>
            </div>
          </div>
          <div className="hws__acts">
            <Link className="button button--ghost button--sm" href={hrefFor('production', p.id)} data-testid="hierarchy-profile">Project profile</Link>
            <Link className="button button--ghost button--sm" href={hierarchyHref(p.id, 'chat')} data-testid="hierarchy-chat">Chat</Link>
            <SwitchAndOpen projectId={p.id} current={current} href="/scene" label="Open in Scene Studio" testid="hierarchy-open-studio" />
          </div>
        </section>
        <SectionTabs tabs={tabs} active={tab} label={`${p.title}: team hierarchy`} testid="hierarchy-tab" variant="profile" />
        <div className="hws__body" data-testid={`hierarchy-body-${tab}`}>{body}</div>
      </div>
    </PageShell>
  );
}
