/**
 * "EDIT THE BRIEF" — the teacher's wizard opened on a production that exists
 * (components/pc/NewProjectWizard.tsx, edit mode). It reads the production's
 * row, its brief, its team, its planned star cast and its wardrobe target,
 * and a save changes only what the wizard asks: the brief's other fields
 * (fees, season, banner) and every team member's other details go back as
 * they were.
 */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { NewProjectWizard, type WizardHouse } from '../../../../components/pc/NewProjectWizard';
import { draftFromSaved } from '../../../../lib/pc-brief';
import { loadProject } from '../../../../lib/project-profile';
import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function EditBrief({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return <PageShell active="projects" title={<>Edit <em>the brief</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  const loaded = await loadProject(session, id);
  const rec = (c: string): string => `/v1/projects/${id}/records/${c}`;
  const [details, team, stars, ws, dir] = await Promise.all([
    apiFetch<Record<string, unknown>>(session, rec('details')).catch(() => null),
    apiFetch<{ items?: Record<string, unknown>[] }>(session, rec('team')).catch(() => null),
    apiFetch<{ items?: Record<string, unknown>[] }>(session, rec('star-cast')).catch(() => null),
    apiFetch<{ target?: { minor: number | null } }>(session, `/v1/projects/${id}/budget-workspace`).catch(() => null),
    apiFetch<{ houses?: WizardHouse[] }>(session, '/v1/production-houses/directory').catch(() => null),
  ]);
  /* Editing over a read that failed would save blanks over what is there, so a failed read stops here. */
  const failed = !loaded.ok || details === null || !details.ok || team === null || !team.ok || stars === null || !stars.ok || ws === null || !ws.ok;
  if (failed) {
    const missing = !loaded.ok && loaded.status === 404;
    return (
      <PageShell active="projects" title={<>Edit <em>the brief</em></>} crumb={missing ? 'Not found' : 'Could not be read'}>
        <section className="panel panel--empty" data-testid={missing ? 'project-not-found' : 'brief-unreadable'}>
          <h2 className="panel__headline">{missing ? 'This production is not in this organisation' : 'The brief could not be read just now'}</h2>
          <p className="panel__detail">{missing ? 'It may have been archived, or the link belongs to another studio.' : 'Nothing is opened for editing over a read that failed — saving it would write blanks over what is there. Reload in a moment.'}</p>
        </section>
      </PageShell>
    );
  }
  const p = loaded.value;
  const houses = dir !== null && dir.ok ? (dir.body.houses ?? []).map((h) => ({ id: h.id, name: h.name, city: h.city })) : null;
  const targetMinor = ws.body.target?.minor ?? null;
  const initial = draftFromSaved({
    contentType: p.contentType, title: p.title, houseName: p.houseName, houseCity: houses?.find((h) => h.id === p.houseId)?.city ?? null,
    director: p.director, details: details.body, team: team.body.items ?? [], stars: stars.body.items ?? [], targetMinor,
  });
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  return (
    <PageShell active="projects" title={<>Edit <em>the brief</em></>} crumb={p.title} bare keepCrumbs>
      <div className="pc-root pc-own" data-testid="pc-edit-brief-page">
        <div className="pc-wrap">
          <div className="pc-row" style={{ marginBottom: 16 }}>
            <h1 style={{ fontSize: 34 }}>{p.title} · the brief</h1>
          </div>
          <NewProjectWizard houses={houses} initialType={p.contentType} initialHouseId={p.houseId} today={today}
            edit={{ projectId: p.id, initial, houseId: p.houseId, contentType: p.contentType, title: p.title, director: p.director, details: details.body, targetMinor }} />
        </div>
      </div>
    </PageShell>
  );
}
