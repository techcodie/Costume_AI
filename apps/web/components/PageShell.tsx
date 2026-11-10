/**
 * ONE PAGE SHELL, FOR THE EIGHTEEN ROUTES THAT HAVE CHROME.
 *
 * ── WHAT THIS IS NOT FIXING ──
 *
 * It is not fixing inconsistent padding, because there was none. Measured
 * across `apps/web/app` before this file existed:
 *
 *     18  <div className="shell"
 *     18  <main className="main"
 *     18  <header className="page-head">
 *
 * with one CSS rule behind each (`globals.css:95`, `:96`, `:191`), one
 * responsive override, and no per-page override anywhere. The eighteen pages
 * already agreed exactly.
 *
 * What they did not have is ONE PLACE TO CHANGE. Eighteen copies of the same
 * ten lines means the nineteenth page is written by copying the eighteenth, and
 * a change to the chrome is eighteen edits of which seventeen can be forgotten.
 * That is the whole claim here, and it is smaller than "the pages disagreed".
 *
 * ── WHAT IT OWNS ──
 *
 * The `shell` flex row, the `Sidebar`, the `DevBanner`, the `page-head` region
 * and the `main` content column. A change to the chrome is now one edit.
 *
 * ── WHAT IT DELIBERATELY DOES NOT OWN ──
 *
 *   THE FOUR PRINT SURFACES. `/breakdown/print`,
 *   `/breakdown/print/character`, `/measurements/specs/[id]/print` and the
 *   costume sheet are designed to go on paper. They must never acquire a
 *   sidebar, so they do not use this and must not be moved onto it. They share
 *   `NoSessionPrint` instead, which refuses WITHOUT rendering a password field
 *   — a sheet meant for printing must not put one on paper.
 *
 *   `/`. A redirect to Home (`/dashboard`) with no chrome and no session branch.
 *
 *   THE CRUMB'S CONTENT. It is a prop, not a computed value, because it carries
 *   real per-page state: `NOT SIGNED IN`, `COULD NOT BE READ`, `NO SCRIPT YET`,
 *   a draft count. `/dashboard` and `/summary` each carry a recorded comment
 *   explaining that the crumb must not contradict the panel below it — the
 *   summary crumb once read NO SCRIPT YET directly above "This is a failed
 *   request, not a statement about your scripts". A shell that computed the
 *   crumb would have to know every page's failure modes, and would get that
 *   wrong in exactly the way those comments were written to prevent.
 *
 *   THE SIDEBAR'S `?script=` CARRYING. `Sidebar` builds it from the current URL
 *   on each render, so it follows a draft switch without the nav being told.
 *   Passing `active` through changes nothing about that.
 *
 * ── WHY THIS IS ALLOWED NOW, HAVING BEEN FORBIDDEN ──
 *
 * `apps/web/README.md` says, under "Do NOT extract a shared component library
 * yet": a design system abstracted from a single example encodes that one
 * example's accidents as rules — "copy a pattern into your page and let the
 * real second and third use cases show where the seam is". It rests on the
 * stated condition "One page is built", and asks for the second and third use
 * case before extracting.
 *
 * There are eighteen. The condition is SATISFIED, not overridden, and the seam
 * it asked us to wait for is visible: eighteen identical copies with zero
 * divergence is the clearest possible evidence of where the shared thing is.
 *
 * This is a SHARED SURFACE under CLAUDE.md. Changing what it renders moves
 * eighteen screens at once.
 *
 * ── WHAT EVERY PAGE NOW GETS FROM HERE ──
 *
 * A skip-to-content link; breadcrumbs (Production › Section › Item); one line
 * under the title saying what the page is for (`lib/help.ts`, by the same key
 * as `active`); a slot for the page's ONE primary button; a Help button that
 * opens a side panel; on pages along the main path, a "Next step →" link; and
 * the toast that confirms every save (`Toast.tsx`).
 * All of it is computed from `active`, so a page gets it by passing the key it
 * already passed.
 *
 * The breadcrumb's production name is read here, once per render, from the
 * same `GET /v1/projects` the Productions page reads, and matched to the
 * session's project BY ID. A failed read leaves the name off rather than
 * guessing one — the crumb then starts at the section.
 */
import { DemoBanner } from './DemoBanner';
import { DevBanner } from './DevBanner';
import { HelpButton } from './HelpPanel';
import { NavIcon } from './NavIcon';
import { Sidebar, type SidebarProduction } from './Sidebar';
import { StudentNav } from './StudentNav';
import { ToastHost } from './Toast';
import { VisitRecorder } from './VisitRecorder';
import { helpFor } from '../lib/help';
import { navItem, nextOnPath } from '../lib/nav';
import { studentItemName } from '../lib/student-nav';
import { apiFetch, readSession } from '../lib/proxy';

async function loadProduction(): Promise<SidebarProduction | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const result = await apiFetch<{ projects?: { id: string; title: string }[] }>(
      session, '/v1/projects?limit=200',
    );
    if (!result.ok) return null;
    const all = (result.body.projects ?? []).map((p) => ({ id: p.id, title: p.title }));
    const current = all.find((p) => p.id === session.projectId);
    return current === undefined ? null : { currentId: current.id, title: current.title, all };
  } catch {
    return null;
  }
}

export async function PageShell({
  active, title, crumb, children, item, action, workspace = 'designer', section,
}: {
  /** The nav key this route lights up. Matched by `Sidebar` against its own
   *  inventory in `lib/nav.ts`, and by `lib/help.ts` for the page's help. */
  active: string;
  /** The `<h1>`. A node, not a string: every page emphasises part of its own
   *  title (`Production <em>Houses</em>`). */
  title: React.ReactNode;
  /** Per-page state, never computed here. See the note above. */
  crumb: React.ReactNode;
  children: React.ReactNode;
  /** The last breadcrumb, on a detail page: the character, the request. */
  item?: string;
  /** The page's ONE primary action, rendered at the right of the header. */
  action?: React.ReactNode;
  workspace?: 'designer' | 'students';
  /** The breadcrumb's middle step when it is not the nav item itself — the
   *  Students pages, whose items live in StudentNav rather than lib/nav. */
  section?: { name: string; href: string };
}): Promise<React.ReactElement> {
  const production = await loadProduction();
  const help = helpFor(active);
  const nav = navItem(active);
  /*
   * The Students workspace's items live in StudentNav, not lib/nav: its
   * trail is Production › Students › <page>, with the front page as the
   * section itself.
   */
  const students = workspace === 'students';
  const sec = section ?? (students
    ? { name: 'Students', href: '/students' }
    : nav?.href === undefined ? undefined : { name: nav.name, href: nav.href });
  const studentItem = students && active !== 'students' ? studentItemName(active) : undefined;
  const last = item ?? studentItem;
  const next = workspace === 'designer' ? nextOnPath(active) : undefined;

  return (
    <div className="shell">
      <a className="pageshell__skip" href="#main">Skip to content</a>
      {workspace === 'students'
        ? <StudentNav active={active} />
        : <Sidebar active={active} production={production} />}
      <main className="main" id="main" tabIndex={-1}>
        {/* GLOBAL, AND NOT WEAKENED. The shim announces itself on every page
            or it is a lie on the ones it does not. It renders null unless the
            server says the shim is live, so it costs a production build
            nothing. */}
        <DevBanner />
        {/* GLOBAL FOR THE SAME REASON. An org filled by scripts/seed-demo.mts
            says so on every page or it is a lie on the ones it does not. Reads
            orgs.source from the server and renders null for every real org. */}
        <DemoBanner />
        <nav className="pageshell__crumbs" aria-label="Breadcrumb" data-testid="breadcrumbs">
          <ol>
            {production === null ? null : (
              <li><a href="/projects">{production.title}</a></li>
            )}
            {sec === undefined ? null : (
              <li>
                {last === undefined
                  ? <span aria-current="page">{sec.name}</span>
                  : <a href={sec.href}>{sec.name}</a>}
              </li>
            )}
            {last === undefined ? null : <li><span aria-current="page">{last}</span></li>}
          </ol>
        </nav>
        <header className="page-head pageshell__head">
          <div className="pageshell__titles">
            <h1 className="page-head__title">{title}</h1>
            {help === undefined ? null : (
              <p className="pageshell__purpose" data-testid="page-purpose">{help.purpose}</p>
            )}
            <div className="page-head__crumb">{crumb}</div>
          </div>
          <div className="pageshell__actions">
            {action}
            <HelpButton page={active} />
          </div>
        </header>
        {children}
        {next === undefined || next.href === undefined ? null : (
          <a className="pageshell__next" href={next.href} data-testid="next-step">
            <span className="pageshell__next-label">Next step</span>
            <span className="pageshell__next-name">{next.name}</span>
            <NavIcon name="arrow" />
          </a>
        )}
      </main>
      <VisitRecorder />
      <ToastHost />
    </div>
  );
}
