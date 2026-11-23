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
 *   THE PRINT SURFACES. `/breakdown/print`,
 *   `/breakdown/print/character`, `/measurements/specs/[id]/print`, the
 *   costume sheet and the fit card (`/characters/[id]/fit-card`, Update 5,
 *   Prompt 14f) are designed to go on paper. They must never acquire a
 *   sidebar, so they do not use this and must not be moved onto it. They share
 *   `NoSessionPrint` instead, which refuses WITHOUT rendering a password field
 *   — a sheet meant for printing must not put one on paper.
 *
 *   `/`. A redirect to the signed-in role's home (lib/role-nav.ts `homeFor`)
 *   with no chrome; signed out, to the sign-in.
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
 * A skip-to-content link; the design's Menu bar (Designer pages), with Search
 * and Help at its right end (a student's bar on a student's pages, as
 * preview36 draws it); the Designer Workspace corner button on a Students page
 * opened by anyone but a student (preview36 removed the Students one from
 * Designer pages, layer 24); breadcrumbs (Back, then Production › Section › Item); one line under the
 * title saying what the page is for (`lib/help.ts`, by the same key as
 * `active`); a slot for the page's ONE primary button; on pages along the main
 * path, a "Next step →" link; and the toast that confirms every save
 * (`Toast.tsx`). All of it is computed from `active`, so a page gets it by
 * passing the key it already passed.
 *
 * ── LESS THAN IT USED TO ──
 *
 * Update 2's Prompt 2b took out what made every page busier: the Workspaces
 * bar (its six links are in the sidebar, the Menu bar and the corner button),
 * Search and Share in every header (Search is in the Menu bar), and the context
 * bar on every page (it stays on Scene Studio only, as in the design).
 *
 * The breadcrumb's production name is read here, once per render, from the
 * same `GET /v1/projects` the Productions page reads, and matched to the
 * session's project BY ID. A failed read leaves the name off rather than
 * guessing one — the crumb then starts at the section.
 */
import { CareProvider } from './CareContext';
import { AnnouncementBanner } from './AnnouncementBanner';
import { CareStrip } from './CareStrip';
import { ContextBar, type ContextBarFacts } from './ContextBar';
import { CornerSwitch } from './CornerSwitch';
import { CostumeAiHelper } from './CostumeAiHelper';
import { DemoBanner } from './DemoBanner';
import { DevBanner } from './DevBanner';
import { MenuBar, MenuTools } from './MenuBar';
import { VerifyBanner } from './VerifyBanner';
import { PageCrumbs, type CrumbProduction } from './PageCrumbs';
import { PageTitles } from './PageTitles';
import { ScriptsTab } from './ScriptsTab';
import { SectionGuide } from './SectionGuide';
import { Sidebar, type SidebarMe } from './Sidebar';
import { PlanBanner } from './PlanBanner';
import type { UsageAnswer } from '../lib/plans';
import { ToastHost } from './Toast';
import { VisitRecorder } from './VisitRecorder';
import { NextStepBar } from './NextStep';
import { areaIcon } from '../lib/area-icons';
import type { CareState } from '../lib/care';
import { readCareState } from '../lib/care-server';
import { helpFor } from '../lib/help';
import { navItem, nextOnPath, sidebarKeyFor, studentPageName, type NavCounts } from '../lib/nav';
import { litRoleItem, sidebarFor } from '../lib/role-nav';
import { PageMain } from './PageMain';
import { apiFetch, readSession } from '../lib/proxy';
import { loadProjectRows } from '../lib/project-profile';

interface StudentCounts { activeAssignments: number; unread: number }

interface ProjectFacts {
  id: string;
  title: string;
  productionHouse: string | null;
  contentType: string | null;
  genre?: string[];
  director?: string | null;
}

/**
 * Everything the chrome reads, once per page, in parallel: the productions (for
 * the breadcrumb's switcher and the context bar), the sidebar's counts, and who
 * is signed in.
 *
 * Each read fails on its own. A failed count read means no badges — never a 0 —
 * and a failed `me` means no profile block; neither takes the page down.
 */
async function loadChrome(withContext: boolean): Promise<{
  production: CrumbProduction | null;
  current: ProjectFacts | null;
  counts: NavCounts | null;
  me: SidebarMe | null;
  typeLabel: string | null;
  usage: UsageAnswer | null;
  student: StudentCounts | null;
}> {
  const session = await readSession();
  if (session === null) return { production: null, current: null, counts: null, me: null, typeLabel: null, usage: null, student: null };
  const settle = async <T,>(path: string): Promise<T | null> => {
    try {
      const result = await apiFetch<T>(session, path);
      return result.ok ? result.body : null;
    } catch {
      return null;
    }
  };
  const [projects, counts, me, usage] = await Promise.all([
    // Every page: the switcher offered only the first 200, so a later production could not be switched to.
    loadProjectRows<ProjectFacts>(session),
    settle<{ counts?: NavCounts }>(`/v1/nav-counts?projectId=${encodeURIComponent(session.projectId)}`),
    settle<SidebarMe>('/v1/me'),
    // Update 5, Prompt 11: the plan, for the banner and the sidebar's chip. A failed read shows neither.
    settle<UsageAnswer>('/v1/usage'),
  ]);
  const all = projects.ok ? projects.value : [];
  const current = all.find((p) => p.id === session.projectId) ?? null;
  let typeLabel: string | null = null;
  if (withContext && current?.contentType != null) {
    const types = await settle<{ contentTypes?: { key: string; label: string }[] }>('/v1/content-types');
    typeLabel = types?.contentTypes?.find((t) => t.key === current.contentType)?.label ?? null;
  }
  /* A student's sidebar counts their active assignments and the Menu bar their unread chat, as the
     Students workspace's own rail did (the students section as preview36 draws it). A failed read shows neither. */
  const student = me?.persona === 'student'
    ? await settle<{ activeAssignments: number; unread: number }>('/v1/students/overview')
    : null;
  return {
    student: student === null ? null : { activeAssignments: student.activeAssignments, unread: student.unread },
    production: current === null
      ? null
      : { currentId: current.id, title: current.title, all: all.map((p) => ({ id: p.id, title: p.title })) },
    current,
    counts: counts?.counts ?? null,
    me,
    typeLabel,
    usage,
  };
}

export async function PageShell({
  active, title, crumb, children, item, action, workspace = 'designer', section, menuCounts,
}: {
  /** The page key. Matched by `Sidebar` and `MenuBar` against `lib/nav.ts`,
   *  and by `lib/help.ts` for the page's help. */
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
  /** The breadcrumb's middle step when it is not the nav item the page lights. */
  section?: { name: string; href: string };
  /** Counts beside the Menu bar's entries (Designer House's screens). */
  menuCounts?: Record<string, number | null>;
}): Promise<React.ReactElement> {
  /* Update 5, Prompt 12: the care details, read beside the chrome's own reads (never a failed read shown as none). */
  const careRead: Promise<CareState> = readCareState();
  const students = workspace === 'students';
  /* The context bar is Scene Studio's, as in the design; nowhere else. */
  const withContext = !students && active === 'scene';
  const { production, current, counts, me, typeLabel, usage, student } = await loadChrome(withContext);
  /*
   * THE STUDENTS SECTION AS PREVIEW36 DRAWS IT (23–24 November 2026): one
   * sidebar. A Students page draws the account's own sidebar and Menu bar like
   * every other page — for a student, preview36's Learn · Library · My work
   * sidebar and its Assignments · Community · Chat · Fashion Laws bar — not
   * the workspace's separate rail. Only someone else who opens a Students
   * page (a teacher in the class's studio) keeps the corner button home.
   */
  const studentAccount = me?.persona === 'student';
  const facts: ContextBarFacts | null = !withContext || current === null ? null : {
    house: current.productionHouse,
    typeLabel,
    genre: current.genre ?? [],
    director: current.director ?? null,
    members: counts?.members ?? null,
  };
  const help = helpFor(active);
  /*
   * The trail is Production › Section › Item. The section is the navigation
   * item this page lights — so Cast & Mood reads Characters › Cast & Mood —
   * and the Students pages' trail is Production › Students › <page>.
   */
  const own = navItem(active);
  const lit = sidebarKeyFor(active);
  /* The section is named as this account's sidebar names it ("Productions" for a production house's portal). */
  const roleName = lit === undefined ? undefined
    : sidebarFor(me?.persona, me?.role).flatMap((g) => g.items).find((i) => i.key === lit)?.name;
  const litNamed = lit === undefined ? undefined : navItem(lit);
  const litItem = litNamed === undefined || roleName === undefined ? litNamed : { ...litNamed, name: roleName };
  /* A Students page is lit in the account's own sidebar or Menu bar (Assignments, Community…), not the designer's. */
  const roleLit = students ? litRoleItem(me?.persona, me?.role, active) : undefined;
  const parent = litItem ?? roleLit ?? own;
  const studentItem = students ? studentPageName(active) : undefined;
  const sec = section ?? (parent?.href === undefined
    ? (students ? { name: 'Students', href: '/students' } : undefined)
    : { name: parent.name, href: parent.href });
  const tabName = !students && litItem !== undefined && own !== undefined && own.key !== litItem.key
    ? own.name : undefined;
  /* A Students page with a name of its own under the item it lights (Instructor Feedback under Assignments). */
  const studentLeaf = studentItem !== undefined && studentItem !== sec?.name ? studentItem : undefined;
  const last = item ?? tabName ?? studentLeaf;
  const next = workspace === 'designer' ? nextOnPath(active) : undefined;
  /*
   * preview36's section guide, on Designer pages that have help, and on every
   * page of the Students workspace, as preview36 draws one on a student's
   * Assignments (the look as preview36 draws it, 24 November 2026; a student
   * page without help takes its title's descriptor as its sentence, as
   * preview36's `SB_FALLBACK` does). Not on Scene Studio or its tabs: those
   * screens are Ritik's, and a band above the contact sheet would change them
   * from here. The key goes into a CSS attribute selector, so only a plain key
   * is accepted.
   */
  const guide = (students || help !== undefined) && lit !== 'scene' && active !== 'scene' && active !== 'student-scene' && /^[a-z0-9-]+$/.test(active)
    ? { title: own?.name ?? litItem?.name ?? roleLit?.name ?? studentItem ?? (students ? 'Students Workspace' : ''), steps: help?.steps ?? [] }
    : null;

  /* The care strip, its popover and the sidebar's care line, for everyone signed in: a guest's token reaches
     Customer care through the guest allowlist too (preview36 completion; it was the studio's members only). */
  const care: CareState = me === null ? { status: 'off' } : await careRead;

  return (
    /* One read of the care details for the strip and the sidebar (Update 5, Prompt 12). Wrapped without re-indenting the shell. */
    <CareProvider value={care}>
    {/* The section's colour icon, for its empty states (Update 5, Prompt 17.4; lib/area-icons.ts). */}
    <div className="shell" style={{ '--area-icon': `url('/icons/fluent/${areaIcon(lit ?? active)}.svg')` } as React.CSSProperties}>
      <a className="pageshell__skip" href="#main">Skip to content</a>
      <Sidebar
        active={active} counts={counts} me={me}
        extraCounts={student === null ? {} : { 'student-assignments': student.activeAssignments }}
        plan={usage === null || me?.role === 'guest' ? null : { name: usage.plan.name, colour: usage.plan.colour }}
      />
      <PageMain>
        {/* GLOBAL, AND NOT WEAKENED. The shim announces itself on every page
            or it is a lie on the ones it does not. It renders null unless the
            server says the shim is live, so it costs a production build
            nothing. */}
        <DevBanner />
        {/* GLOBAL FOR THE SAME REASON. An org filled by scripts/seed-demo.mts
            says so on every page or it is a lie on the ones it does not. Reads
            orgs.source from the server and renders null for every real org. */}
        <DemoBanner />
        <MenuBar
          active={active}
          counts={student === null ? menuCounts : { ...menuCounts, 'student-chat': student.unread === 0 ? null : student.unread }}
          persona={me?.persona ?? null} role={me?.role} scripts={me !== null && me.role !== 'guest'}
        />
        {/* Update 5, Prompt 16b: the platform's one announcement, for everyone signed in, under the Menu bar. */}
        {me === null ? null : <AnnouncementBanner />}
        {/* One compact row under the Menu bar (Update 5, Prompt 17.5): the plan's line on the left, the care strip on the right. */}
        <div className="pageshell__notices">
          {/* Update 5, Prompt 11: the plan's banner — the trial's days, a failed payment, read-only. Not for a guest: it is the studio's plan, not theirs. */}
          {usage?.banner == null || me === null || me.role === 'guest' ? null : <PlanBanner banner={usage.banner} />}
          {/* Search, the bell and Help — the app's own — beside preview36's care button, Post a lead and Library rather than in its bar,
              one group at the row's right end that wraps as a whole. A Students page draws the account's own Menu bar too, so it
              keeps the same row: its Help lives here, not in the page's header. */}
          <div className="pageshell__utils">
            <MenuTools active={active} />
            <CareStrip persona={me?.persona ?? null} role={me?.role} />
          </div>
        </div>
        {me !== null && me.verified === false && me.persona != null ? <VerifyBanner email={me.email} /> : null}
        <PageCrumbs
          production={production}
          section={sec}
          item={last}
          workspaceRoot="/"
          aside={students && !studentAccount ? <CornerSwitch workspace={workspace} /> : undefined}
        />
        <header className="page-head pageshell__head">
          <div className="pageshell__titles">
            {/* preview36's "<name> · <descriptor>" where lib/page-titles.ts lists the route; the page's own title elsewhere. */}
            <PageTitles title={title} purpose={help?.purpose} persona={me?.persona ?? null} />
            <div className="page-head__crumb">{crumb}</div>
          </div>
          {action === undefined ? null : (
            <div className="pageshell__actions">{action}</div>
          )}
        </header>
        {guide === null || guide.title === '' ? null : <SectionGuide page={active} title={guide.title} steps={guide.steps} member={me !== null && me.role !== 'guest'} />}
        {facts === null ? null : <ContextBar facts={facts} />}
        {children}
        {/* Update 5, Prompt 15f: the main path's next page, drawn by the one next-step bar. */}
        {next === undefined || next.href === undefined ? null : <NextStepBar href={next.href} label={next.name} stepKey={`path:${next.key}`} />}
      </PageMain>
      <VisitRecorder />
      <ToastHost />
      {/* Update 5, Prompt 13c: the 📜 Scripts tab on the right edge of every
          Designer page, for the studio's members (a guest reaches no scripts, D32). */}
      {me === null || me.role === 'guest' ? null : <ScriptsTab currentProjectId={production?.currentId ?? null} />}
      {/* Update 5, Prompt 10b: the floating Costume AI helper, for the studio's
          members (a guest's token reaches only the guest allowlist, D32), and
          not on Ask itself, which is the same conversation at full size. */}
      {me === null || me.role === 'guest' || active === 'ask' ? null : (
        <CostumeAiHelper
          page={active}
          pageName={own?.name ?? litItem?.name ?? studentItem ?? 'this page'}
          section={lit ?? active}
          nudgeable={lit !== 'scene' && active !== 'scene'}
          firstName={me.displayName?.trim().split(/\s+/)[0] || null}
          me={{ name: me.displayName ?? '', email: me.email }}
        />
      )}
    </div>
    </CareProvider>
  );
}
