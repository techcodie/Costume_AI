/**
 * A PRODUCTION'S FIRST PAGE — the teacher's project view (2 December 2026,
 * components/pc/ProjectView.tsx). Its team and hierarchy, the first tab
 * before, are /projects/<id>/team; every other tab is where it was.
 *
 * Each read stands alone: one that fails leaves its card saying so, never an
 * empty card that reads as "none".
 */
import { PageShell } from '../../../components/PageShell';
import { ProjectFrame } from '../../../components/ProjectFrame';
import { NoSession } from '../../../components/StatePanels';
import { ProjectView, type PvDetails, type PvMember, type PvStar } from '../../../components/pc/ProjectView';
import type { PcCharacter, PcPlan } from '../../../components/pc/CharacterCard';
import { loadProject } from '../../../lib/project-profile';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { ScheduleSummary } from '../../../lib/schedule';
import type { Workspace } from '../../../lib/budget-workspace';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="projects" title={<>Pro<em>ject</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const loaded = await loadProject(session, id);
  if (!loaded.ok) {
    /* Not found, not open to you (a guest: led to their portal), or unreadable — said exactly as every other
       tab of a production says it, by the production frame itself. */
    return <ProjectFrame projectId={id} tab="overview" render={() => null} />;
  }
  const p = loaded.value;
  const rec = (c: string): string => `/v1/projects/${id}/records/${c}`;
  const [details, stars, team, chars, ws, schedule] = await Promise.all([
    apiFetch<PvDetails>(session, rec('details')).catch(() => null),
    apiFetch<{ items?: PvStar[] }>(session, rec('star-cast')).catch(() => null),
    apiFetch<{ items?: PvMember[] }>(session, rec('team')).catch(() => null),
    apiFetch<{ characters?: PcCharacter[]; measureTotal?: number }>(session, `/v1/studio/characters?projectId=${encodeURIComponent(id)}`).catch(() => null),
    apiFetch<Workspace>(session, `/v1/projects/${id}/budget-workspace`).catch(() => null),
    apiFetch<ScheduleSummary>(session, `/v1/schedule/summary?projectId=${encodeURIComponent(id)}`).catch(() => null),
  ]);
  /* The plan's priced costumes, summed per character; the unpriced counted. */
  let budget: { targetMinor: number | null; currency: string | null; byCharacter: Map<string, PcPlan> } | null = null;
  if (ws !== null && ws.ok) {
    const byCharacter = new Map<string, PcPlan>();
    for (const ch of ws.body.characters) {
      const mine = ws.body.costumes.filter((c) => c.character === ch.name);
      byCharacter.set(ch.name.toUpperCase(), {
        standing: ch.standing, costumes: mine.length,
        plannedMinor: mine.filter((c) => c.price.source !== 'unpriced').reduce((a, c) => a + c.price.totalMinor, 0),
        unpriced: mine.filter((c) => c.price.source === 'unpriced').length,
      });
    }
    budget = { targetMinor: ws.body.target.minor, currency: ws.body.currency, byCharacter };
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (
    <PageShell active="projects" title={<>Pro<em>ject</em></>} crumb={p.title} bare keepCrumbs>
      <div className="pc-root pc-own">
        <div className="pc-wrap">
          <ProjectView
            p={{ id: p.id, title: p.title, status: p.status, director: p.director, contentType: p.contentType, contentLabel: p.contentLabel, houseName: p.houseName, scenes: p.scenes, scripts: p.scripts, coverUrl: p.coverUrl }}
            details={details !== null && details.ok ? details.body : null}
            stars={stars !== null && stars.ok ? stars.body.items ?? [] : null}
            members={team !== null && team.ok ? team.body.items ?? [] : null}
            characters={chars !== null && chars.ok ? chars.body.characters ?? [] : null}
            measureTotal={chars !== null && chars.ok ? chars.body.measureTotal ?? 21 : 21}
            budget={budget}
            current={session.projectId === p.id}
            currentProjectId={session.projectId}
            today={today}
            schedule={schedule !== null && schedule.ok ? schedule.body : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
