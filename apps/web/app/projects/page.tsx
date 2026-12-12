/**
 * PRODUCTIONS. `GET /v1/projects` has existed since the beginning and no UI
 * ever called it, so the product looked single-production while the API was not.
 *
 * CREATE, LIST AND SWITCH. This page was read-only and said so, because the
 * session pinned one project id and there was no model to hold a selection.
 * There is one now — the `costume_project` cookie that `readSession()` already
 * reads on every route — so this is where a production is made and chosen.
 *
 * The selection is NOT in the address bar. See `ProductionSwitcher.tsx` and
 * `app/api/projects/switch/route.ts` for why a `?project=` parameter was the
 * wrong shape: it would have to be appended to all twenty-three routes and
 * would be half-honoured the moment one was missed.
 *
 * AS PREVIEW36 DRAWS IT (`renderProjects`; the designer's pages as preview36,
 * 24 November 2026): "All Projects", how many across how many houses, "+ New
 * project", and each production as preview36's project card with "Hierarchy"
 * and "Open studio" (which makes it the production you are in and opens Scene
 * Studio). Everything else this page did — the table, switching, renaming,
 * what a production is and who it is for, its status and cover, the current
 * production's scripts — is under "Manage productions", one line that opens,
 * so the screen is preview36's and nothing it did is lost.
 *
 * AS THE TEACHER DRAWS IT (2 December 2026, components/pc/ProjectsGrid.tsx):
 * his "What are you working on today?" row and his project cards replace
 * preview36's head and cards; the fold below is unchanged.
 */
import Link from 'next/link';

import { Why } from '../../components/Why';
import { NoSession } from '../../components/StatePanels';
import { ProjectsManageFold } from '../../components/ProjectsManageFold';
import { ProductionIdentity } from '../../components/ProductionIdentity';
import { ProductionSwitcher } from '../../components/ProductionSwitcher';
import { ProductionScripts, type ProductionScript } from '../../components/ProductionScripts';
import { RenameProduction } from '../../components/RenameProduction';
import { PageShell } from '../../components/PageShell';
import { ProductionControls } from '../../components/Sections';
import { ProjectsGrid, TypeRow, type PcProject, type PcTarget } from '../../components/pc/ProjectsGrid';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { loadProjectRows } from '../../lib/project-profile';
import { hrefFor } from '../../lib/entities';

export const dynamic = 'force-dynamic';

interface ProjectRow {
  id: string;
  title: string;
  /** What to SHOW: the linked house's name, or the legacy free text. Resolved
   *  by the API — two views deciding this independently is how one of them
   *  ends up rendering the stale spelling. */
  productionHouse?: string | null;
  productionHouseId?: string | null;
  /** `linked` | `legacy-text` | `none`. Which of the two the name above is. */
  productionHouseSource?: string;
  contentType?: string | null;
  /** 0093. As the team writes it. */
  director?: string | null;
  createdAt?: string;
}

export default async function Projects(): Promise<React.ReactElement> {
  const session = await readSession();
  let projects: ProjectRow[] = [];
  let houses: { id: string; name: string; retired: boolean }[] = [];
  /** Null when the read FAILED — never "this production has no scripts". */
  let scripts: ProductionScript[] | null = null;
  /** Each production's status, by id, for the manage table's select. */
  let statusOf = new Map<string, string | null>();
  let unreachable = false;
  if (session !== null) {
    try {
      // Every page of the list: a single read stops at 50, and the 51st production vanished.
      const result = await loadProjectRows<ProjectRow>(session);
      // A 500 IS NOT AN EMPTY LIST. Without this the crumb below reads
      // "0 in this organisation" — a statement of fact from a failed read.
      // See lib/proxy.ts `unreadable`.
      projects = result.ok ? result.value : [];
      unreachable = !result.ok && unreadable(result);
      /*
       * The houses are for the create picker. A FAILED READ HERE IS NOT "no
       * houses" — it leaves the list empty and the switcher says a production
       * can be created without one and linked later, which is true either way.
       * It does not make the whole page unreachable, because listing
       * productions does not depend on it.
       */
      const h = await apiFetch<{ houses?: typeof houses }>(session, '/v1/production-houses');
      houses = h.ok ? h.body.houses ?? [] : [];
      const s = await apiFetch<{ scripts?: ProductionScript[] }>(
        session, `/v1/projects/${session.projectId}/scripts`,
      );
      scripts = s.ok ? s.body.scripts ?? [] : null;
      const o = await apiFetch<{ projects?: { id: string; status: string | null }[] }>(session, '/v1/projects/overview');
      statusOf = new Map(o.ok ? (o.body.projects ?? []).map((x) => [x.id, x.status]) : []);
    } catch {
      unreachable = true;
    }
  }

  return (
    <PageShell
      active="projects"
      title={<>Pro<em>jects</em></>}
      crumb={session === null ? 'Not signed in'
              : unreachable ? 'Could not be read'
                : `${projects.length} in this organisation`}
      bare={session !== null && !unreachable}
      keepCrumbs
      studioOnly
    >
      {session === null ? <NoSession /> : null}
      {session === null || unreachable ? null : <TeacherProjects currentProjectId={session.projectId} />}

      {unreachable ? (
        <section className="panel panel--empty" data-testid="api-unreachable">
          <div className="panel__eyebrow">API UNREACHABLE</div>
          <h2 className="panel__headline">Productions could not be loaded</h2>
          <p>Nothing here is cached or invented. Start the API and reload.</p>
        </section>
      ) : null}

      {session !== null && !unreachable ? (
        <ProjectsManageFold summary={(
          <summary className="prj__manage-open" data-testid="projects-manage-open">
            Manage productions <small>switch, rename, status and cover, what each is, scripts</small>
          </summary>
        )}>
        <section className="panel" data-testid="projects-page">
          <div className="panel__eyebrow">PRODUCTIONS</div>
          <h2 className="panel__headline">Every production in this organisation</h2>
          {/*
            * THIS PARAGRAPH USED TO SAY CREATING AND SWITCHING WERE
            * IMPOSSIBLE, and it was true: there was no session model to hold
            * a selection. There is one now, so the sentence is gone in the
            * same commit that makes the buttons work. A screen that says a
            * thing cannot be done while a button does it is worse than
            * either alone.
            */}
          <div className="panel__detail" data-testid="projects-selection-lives-in-the-session">
            <p><b>The production marked current is what the rest of the product shows.</b></p>
            <Why>
              The selection is held in the session, not in the address bar, so every screen
              honours it without carrying it — and it is per browser rather than per tab, so two
              tabs cannot sit on two productions.
            </Why>
          </div>
          <p className="panel__detail" data-testid="projects-rename-why">
            The title is the heading on the printed master breakdown and on every
            per-character plot, so it is worth setting before anything is printed.
          </p>
          {/* `table-scroll`, like every other table in this app. Without it this
              one was the single table in the product with no scrolling
              ancestor, and at 700px it took the whole document sideways —
              found by extending no-page-scrolls-sideways.spec.ts from eleven
              routes at one width to eighteen at four. */}
          <div className="table-scroll">
          <table className="summary__places" data-testid="projects-table">
            <thead>
              <tr><th>Title</th><th>Production house</th><th>Type</th><th>Status and cover</th><th></th></tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id} data-testid="project-row" data-project={project.id}>
                  <td><Link href={hrefFor('production', project.id)} data-testid="project-row-open">{project.title}</Link></td>
                  <td data-testid="project-house" data-source={project.productionHouseSource}>
                    {project.productionHouse ?? (
                      <span className="summary__unset">not set</span>
                    )}
                  </td>
                  {/* THE VOCABULARY'S CONSUMER. Nothing is written that nothing reads. */}
                  <td data-testid="project-content-type">
                    {project.contentType ?? (
                      <span className="summary__unset">not said</span>
                    )}
                  </td>
                  <td><ProductionControls id={project.id} title={project.title} status={statusOf.get(project.id) ?? null} /></td>
                  <td>
                    {project.id === session.projectId ? (
                      <>
                        <span className="history__ref" data-testid="project-current">CURRENT</span>
                        {' '}
                        <RenameProduction projectId={project.id} title={project.title} />
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          {/* CREATE AND SWITCH — docs/reachability.md item 4. */}
          <ProductionSwitcher
            projects={projects.map((p) => ({
              id: p.id,
              title: p.title,
              productionHouse: p.productionHouse ?? null,
              productionHouseId: p.productionHouseId ?? null,
              contentType: p.contentType ?? null,
            }))}
            /* From the SESSION, server-side — never "the first project". */
            currentId={session.projectId}
            houses={houses}
          />

          {/*
            * WHAT THIS PRODUCTION IS, AND WHO IT IS FOR.
            *
            * This is Content Types, built as a SECTION rather than a route —
            * see components/Sidebar.tsx for why the `content` nav item stays
            * dark. It is scoped to the production the session pins, which is
            * the only one the rest of the product shows.
            */}
          {projects.filter((p) => p.id === session.projectId).map((project) => (
            <div key={project.id} data-testid="projects-identity">
              <h3 className="panel__headline">What this production is</h3>
              <ProductionIdentity
                projectId={project.id}
                contentType={project.contentType ?? null}
                productionHouseId={project.productionHouseId ?? null}
                houseSource={project.productionHouseSource ?? 'none'}
                director={project.director ?? null}
              />
            </div>
          ))}

          {/* THE CURRENT PRODUCTION'S SCRIPTS, and the one way one leaves it. */}
          <div data-testid="prod-scripts">
            <h3 className="panel__headline">Scripts in this production</h3>
            {scripts === null ? (
              <p className="panel__detail" data-testid="prod-scripts-unread">
                The scripts could not be read, so none are listed. That is a failed request, not a
                production without scripts.
              </p>
            ) : (
              <ProductionScripts scripts={scripts} />
            )}
          </div>
        </section>
        </ProjectsManageFold>
      ) : null}
    </PageShell>
  );
}

/**
 * The teacher's Projects tab: his type row and a card per production. One read
 * of the overview (scenes, characters, the estimate) and one of the budgets
 * (each production's target); a budget that could not be read leaves its
 * card without a target rather than saying "no target".
 */
async function TeacherProjects({ currentProjectId }: { currentProjectId: string }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const [o, w] = await Promise.all([
    apiFetch<{ projects?: PcProject[] }>(session, '/v1/projects/overview'),
    apiFetch<{ productions?: ({ projectId: string; readable: true } & PcTarget | { projectId: string; readable: false })[] }>(session, '/v1/budget/workspaces'),
  ]);
  if (!o.ok) {
    return (
      <div className="pc-root pc-own"><div className="pc-wrap">
        <p className="pc-mut" data-testid="pc-projects-unread">The productions could not be read just now, so none are shown. That is a failed request, not an empty studio.</p>
      </div></div>
    );
  }
  const targets = new Map<string, PcTarget | null>();
  for (const x of w.ok ? w.body.productions ?? [] : []) targets.set(x.projectId, x.readable ? { targetMinor: x.targetMinor, currency: x.currency } : null);
  return (
    <div className="pc-root pc-own" data-testid="pc-projects">
      <div className="pc-wrap">
        <h1 className="visually-hidden">Projects</h1>
        <TypeRow />
        <ProjectsGrid projects={o.body.projects ?? []} targets={targets} currentId={currentProjectId} />
      </div>
    </div>
  );
}
