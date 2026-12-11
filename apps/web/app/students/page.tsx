/**
 * THE STUDENTS WORKSPACE — a real, distinct landing page, not the Designer
 * dashboard with a new title. See `StudentNav.tsx`'s own header for why the
 * navigation is grouped Learn/Library/Study/Connect instead of Designer's
 * Workspace/Production/Inspiration, and `WorkspaceSwitcher.tsx`'s for why
 * "Students" is a navigation choice, not a second account type.
 *
 * ── WHAT IS REAL HERE ──
 *
 * The current production's own title and production house (the SAME
 * `GET /v1/projects` read `/projects/page.tsx` already uses — not a second,
 * student-flavoured copy of that call) and the real reference-image count
 * from `GET /v1/projects/:id/moodboards` (same call `/moodboards/page.tsx`
 * already uses). Nothing on this page is a second implementation of either
 * read.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ──
 *
 * No fabricated student name: `Session` (lib/api.ts) carries only
 * `token`/`orgId`/`projectId` — there is no per-user identity reachable
 * anywhere in this codebase yet (`AUTHENTICATION IS NOT BUILT`, the same
 * file's own words), so a "Welcome, <name>" header would be an invented
 * fact wearing a real one's clothes. This says "Welcome back" and nothing
 * more specific than that.
 *
 * No fabricated assignments, grades, deadlines, or instructor feedback: no
 * course/assignment/submission table exists anywhere in `packages/db`, and
 * adding one is Ritik's call, out of this phase's own authorised scope.
 * The Assignments panel below is a REAL, interactive filter control sitting
 * over an HONEST empty state — not a disabled section, because the filter
 * itself works today; there is simply nothing yet for it to filter.
 *
 * No fabricated project creation: `apps/api/src/routes/projects.ts`'s own
 * header comment is explicit — "there is no create and no delete: the
 * session pins one production, so creating a second one from this endpoint
 * would make a row nothing in the product can reach." Of the brief's own
 * four requested types (Project, Scene, Script, Idea Pool), exactly ONE has
 * a real destination: Script, via Scene Studio's own existing upload flow
 * for the current production. The other three are SOON, with the same
 * honest reasoning `/projects/page.tsx` already gives its own reader for
 * the identical limitation.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { StudentAssignments } from '../../components/StudentAssignments';
import { StudentHero } from '../../components/StudentsWorkspace';
import { EnrolmentPanel, RegistrationsForYouPanel } from '../../components/students/RegistrationPanels';
import { NewProjectDialog } from '../../components/NewProjectDialog';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { loadProjectRows } from '../../lib/project-profile';
import type { MoodboardListResponse, StudyBoardListResponse } from '../../lib/api';
import type { QueueResponse, QueueRow, RegistrationView } from '../../lib/student-registration';

export const dynamic = 'force-dynamic';

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The student's OWN boards (0085), counted from the same list
 * /students/moodboards reads — never a second implementation of it. */
async function loadStudyCounts(session: { token: string; orgId: string; projectId: string }): Promise<
  { boards: number | null; pins: number | null; unreachable: boolean }
> {
  try {
    const result = await apiFetch<StudyBoardListResponse>(
      session, `/v1/projects/${session.projectId}/study-boards`,
    );
    if (!result.ok) return { boards: null, pins: null, unreachable: unreadable(result) };
    return {
      boards: result.body.studyBoards.length,
      pins: result.body.studyBoards.reduce((n, b) => n + b.imagesTotal, 0),
      unreachable: false,
    };
  } catch {
    return { boards: null, pins: null, unreachable: true };
  }
}

interface ProjectRow {
  id: string;
  title: string;
  productionHouse?: string | null;
}

async function loadCurrentProject(session: { token: string; orgId: string; projectId: string }): Promise<
  { project: ProjectRow | null; unreachable: boolean }
> {
  const result = await loadProjectRows<ProjectRow>(session);
  if (!result.ok) return { project: null, unreachable: unreadable(result) };
  const current = result.value.find((p) => p.id === session.projectId) ?? null;
  return { project: current, unreachable: false };
}

async function loadReferenceCount(session: { token: string; orgId: string; projectId: string }): Promise<
  { count: number | null; unreachable: boolean }
> {
  try {
    const result = await apiFetch<MoodboardListResponse>(
      session, `/v1/projects/${session.projectId}/moodboards`,
    );
    if (!result.ok) return { count: null, unreachable: unreadable(result) };
    const total = result.body.moodboards.reduce((n, b) => n + b.images.length, 0);
    return { count: total, unreachable: false };
  } catch {
    return { count: null, unreachable: true };
  }
}

/** The student's own registration in this studio (0191), and every registration that has reached them to decide. */
async function loadRegistrations(session: { token: string; orgId: string; projectId: string }): Promise<
  { view: RegistrationView | null; forMe: QueueRow[]; unreachable: boolean }
> {
  try {
    const [mine, queue] = await Promise.all([
      apiFetch<RegistrationView>(session, '/v1/students/registration'),
      apiFetch<QueueResponse>(session, '/v1/students/registrations?status=all'),
    ]);
    return {
      view: mine.ok ? mine.body : null,
      forMe: queue.ok ? queue.body.registrations : [],
      unreachable: unreadable(mine) || unreadable(queue),
    };
  } catch {
    return { view: null, forMe: [], unreachable: true };
  }
}

export default async function StudentsHome(): Promise<React.ReactElement> {
  const session = await readSession();

  let project: ProjectRow | null = null;
  let referenceCount: number | null = null;
  let study: { boards: number | null; pins: number | null } = { boards: null, pins: null };
  let registrations: { view: RegistrationView | null; forMe: QueueRow[] } = { view: null, forMe: [] };
  let anyUnreachable = false;

  if (session !== null) {
    const [projectResult, referenceResult, studyResult, registrationResult] = await Promise.all([
      loadCurrentProject(session),
      loadReferenceCount(session),
      loadStudyCounts(session),
      loadRegistrations(session),
    ]);
    registrations = { view: registrationResult.view, forMe: registrationResult.forMe };
    project = projectResult.project;
    referenceCount = referenceResult.count;
    study = { boards: studyResult.boards, pins: studyResult.pins };
    anyUnreachable = projectResult.unreachable || referenceResult.unreachable || studyResult.unreachable || registrationResult.unreachable;
  }

  return (
    <PageShell
      active="students" workspace="students"
      title={<>Stu<em>dents</em></>}
      crumb={<span data-testid="students-crumb">{session === null ? 'Not signed in'
              : anyUnreachable ? 'Some data could not be read'
                : 'Welcome back'}</span>}
    >

    {session === null ? <NoSession /> : null}

    {session !== null ? (
      <div data-testid="students-page" data-hydrated="true">
        <StudentHero />
        {anyUnreachable ? (
          <ApiUnreachable what="an empty production or reference count here could mean either a quiet class or a service that is actually down, and only one of those is honest to show." />
        ) : null}

        <EnrolmentPanel view={registrations.view} />
        <RegistrationsForYouPanel rows={registrations.forMe} />

        <section className="panel" data-testid="students-current-project">
          <div className="panel__eyebrow">YOUR CURRENT PRODUCTION</div>
          {project !== null ? (
            <>
              <h2 className="panel__headline">{project.title}</h2>
              <p className="panel__detail">
                {project.productionHouse !== null && project.productionHouse !== undefined
                  ? `Production house: ${project.productionHouse}`
                  : 'No production house set yet.'}
                {referenceCount !== null ? ` · ${referenceCount} reference image${referenceCount === 1 ? '' : 's'} on the production’s moodboards.` : ''}
              </p>
              <p className="panel__detail panel__detail--soft" data-testid="students-single-production-note">
                One production per session, same as the Designer workspace.
              </p>
            </>
          ) : (
            <p className="panel__detail">No production is set for this session.</p>
          )}
        </section>

        <section className="panel" data-testid="students-study-boards">
          <div className="panel__eyebrow">YOUR STUDY BOARDS</div>
          <h2 className="panel__headline">Research boards for your coursework</h2>
          <p className="panel__detail" data-testid="students-study-boards-count">
            {study.boards === null || study.pins === null
              ? 'Your study boards could not be counted just now.'
              : study.boards === 0
                ? 'None yet — start one for the question you are researching: a period, a silhouette, a mood.'
                : `${plural(study.boards, 'study board')} with ${plural(study.pins, 'pin')}.`}
          </p>
          <a className="button students-button-link" href="/students/moodboards" data-testid="students-study-boards-open">
            Open your study boards
          </a>
        </section>

        <StudentAssignments />

        <section className="panel" data-testid="students-start-new">
          <div className="panel__eyebrow">START SOMETHING NEW</div>
          <h2 className="panel__headline">Project, Script, or Idea pool</h2>
          <div className="students-start-grid" data-testid="students-start-grid">
            <div className="students-start-option" data-testid="students-start-project">
              <span className="students-start-option__title">Project</span>
              <span className="students-start-option__detail">A new production of your own; you switch to it when it is made.</span>
              <NewProjectDialog />
            </div>
            <a className="students-start-option" href="/scene" data-testid="students-start-script">
              <span className="students-start-option__title">Script</span>
              <span className="students-start-option__detail">
                Upload a real script to your current production — Scene Studio parses scene
                boundaries, numbers and speaking cast deterministically.
              </span>
            </a>
            <a className="students-start-option" href="/students/moodboards" data-testid="students-start-idea-pool">
              <span className="students-start-option__title">Idea pool</span>
              <span className="students-start-option__detail">A study board for the question you are researching — a period, a silhouette, a mood.</span>
            </a>
          </div>
        </section>
      </div>
    ) : null}
    </PageShell>
  );
}
