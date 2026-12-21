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
import Link from 'next/link';
import { CareProvider } from './CareContext';
import { AnnouncementBanner } from './AnnouncementBanner';
import { ContextBar, type ContextBarFacts } from './ContextBar';
import { CornerSwitch } from './CornerSwitch';
import { CommandPalette } from './CommandPalette';
import { HelpButton } from './HelpPanel';
import { DemoBanner } from './DemoBanner';
import { DevBanner } from './DevBanner';
import { VerifyBanner } from './VerifyBanner';
import { PageCrumbs, type CrumbProduction } from './PageCrumbs';
import { PageTitles } from './PageTitles';
import { ScriptsTab } from './ScriptsTab';
import { GuideToggle } from './GuideToggle';
import { PageResearchTag, SectionGuide } from './SectionGuide';
import type { SidebarMe } from './Sidebar';
import { StudioShell } from './studio/StudioShell';
import { StudioTraining } from './studio/StudioTraining';
import { PlanBanner } from './PlanBanner';
import type { UsageAnswer } from '../lib/plans';
import { ToastHost } from './Toast';
import { VisitRecorder } from './VisitRecorder';
import { NextStepBar } from './NextStep';
import { areaIcon } from '../lib/area-icons';
import type { CareState } from '../lib/care';
import { readCareState } from '../lib/care-server';
import { helpFor, panelHelpFor } from '../lib/help';
import { navItem, nextOnPath, PATH_LABEL, sidebarKeyFor, studentPageName, type NavCounts } from '../lib/nav';
import { ROLE_MENUS, ROLE_SIDEBARS, currentSidebarKey, guestMayOpen, isGuest, litRoleItem, menuFor, sidebarFor, visibleNavKeys } from '../lib/role-nav';
import { ROLES } from '../lib/roles';
import { STUDIO_SIDE } from '../lib/studio';
import { StudioIcon } from './studio/StudioIcon';
import { applyToRoleBar, applyToRoleGroups, arrangeSide, frameOf } from '../lib/site-menus';
import { readSiteMenus } from '../lib/site-server';
import { toStudioBar, toStudioGroups } from '../lib/studio-roles';
import { closeHrefFor } from '../lib/studio-close';
import { PageMain } from './PageMain';
import { apiFetch, readSession } from '../lib/proxy';
import { loadProjectRows } from '../lib/project-profile';
import { textOfNode } from '../lib/node-text';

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
  active, title, crumb, children, item, action, workspace = 'designer', section, menuCounts, bare = false, keepCrumbs = false,
  studioOnly = false, named,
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
  /** The teacher's own pages (his group pages, Coming soon) draw their heading themselves: no crumbs, title or guide. */
  bare?: boolean;
  /** With `bare`: keep the crumbs (and the production switcher in them), and Scene Studio's context bar, above a design that draws its own head. */
  keepCrumbs?: boolean;
  /** The studio's own page under a key a guest may open (`projects` is also a production's page, which answers a guest
   *  with the way to its portal): a guest is told it is not open to them, as on any page outside `guestMayOpen`. */
  studioOnly?: boolean;
  /** With `bare` and `keepCrumbs`: the name the page's own head shows, so the breadcrumb does not say it again
   *  (PageCrumbs). Left out, every crumb shows: on a page that draws no title the crumb may be its only name. */
  named?: string;
}): Promise<React.ReactElement> {
  /* Update 5, Prompt 12: the care details, read beside the chrome's own reads (never a failed read shown as none). */
  const careRead: Promise<CareState> = readCareState();
  /* Sir's CMS: the menus as the admin arranged them (lib/site-menus.ts), read with no session; the code's if unread. */
  const siteRead = readSiteMenus();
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
  /* Sir's side-menu item for this page, and its group: his head line's icon, the group in its descriptor, and where ✕ Close goes. */
  const studioPlaces = STUDIO_SIDE.flatMap((g) => g.items.map((i) => ({ g, i })));
  const studioPlace = studioPlaces.find((x) => x.i.key === active) ?? studioPlaces.find((x) => x.i.key === lit);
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

  /* THE TEACHER'S FRAME (components/studio/StudioShell.tsx, 30 November): his side menu and bar for a
     designer; an account with its own items (lib/role-nav.ts) keeps them, drawn in his cards and buttons. */
  const persona = me?.persona ?? null;
  const guest = me !== null && isGuest(persona, me.role);
  /* A studio page a guest opened by its address (lib/role-nav.ts guestMayOpen): its crumb is the page's own read,
     which was refused, so it is not drawn above the panel that says why. */
  const shut = guest && (studioOnly || !guestMayOpen(active));
  const ownSide = guest || (persona !== null && ROLE_SIDEBARS[persona] !== undefined);
  const site = await siteRead;
  const groups = ownSide ? applyToRoleGroups(toStudioGroups(sidebarFor(persona, me?.role)), site) : arrangeSide(STUDIO_SIDE, site);
  const bar = guest || (persona !== null && ROLE_MENUS[persona] !== undefined) ? applyToRoleBar(toStudioBar(menuFor(persona, me?.role)), site) : null;
  const visible = visibleNavKeys(persona, me?.role);
  /* ✕ Close goes to the page's section in his side menu only when that section is a page for this account; otherwise
     home. A student's, a freelancer's or a guest's Close on Content Studio or Operations opened "Not part of your
     account" (the 12 December crawl). One rule for every Close: lib/studio-close.ts. */
  const closeHref = closeHrefFor(studioPlace?.g.slug, me, site);
  /* The item a page lights: its own key, or the sidebar key it falls under. His side menu names three pages anew:
     Freelancers, Scene Research, and Budgeting, whose item is `budget` (it opens /budget, 7 December) while
     lib/nav.ts files every budget page under `budget-overview`. So the rename applies after that mapping too, or a
     budget page lights nothing. */
  const renamed: Record<string, string> = { 'graphic-designers': 'freelancers', 'ai-research': 'scene-research', 'budget-overview': 'budget' };
  const filed = renamed[active] ?? sidebarKeyFor(active) ?? active;
  const studioLit = ownSide ? currentSidebarKey(persona, me?.role, active) ?? active : renamed[filed] ?? filed;
  const roleDef = ROLES.find((r) => r.key === (persona ?? 'designer'));
  const roleLabel = roleDef === undefined ? 'Costume designer' : roleDef.label.charAt(0) + roleDef.label.slice(1).toLowerCase();
  /* The studio's plan beside Sign out ("Plus plan ›", Update 5 Prompt 11's chip): not for a guest — it is the studio's plan, not theirs. */
  const studioMe = me === null ? null : {
    /* Sir's "What should we call you?" (Settings › General, 0181) names the workspace when it is set. */
    name: me.callName?.trim() || me.displayName?.trim() || me.email.split('@')[0] || me.email, roleLabel,
    plan: me.role === 'guest' || usage === null ? null : { name: usage.plan.name },
  };
  const contacts = care.status === 'ready' ? care.contacts : null;
  const member = me !== null && me.role !== 'guest';

  return (
    /* One read of the care details for his Support panel and the chat corner (Update 5, Prompt 12). */
    <CareProvider value={care}>
      <a className="pageshell__skip" href="#main">Skip to content</a>
      <StudioShell
        me={studioMe}
        groups={groups}
        bar={bar}
        /* GLOBAL FOR THE SAME REASON AS THE DEV SHIM'S. An org filled by scripts/seed-demo.mts says so on every page,
           in his top bar (sir's page heads say "sample data" in a word, not in a strip); a calm plan notice sits beside it. */
        notice={<>
          <DemoBanner compact />
          {usage?.banner != null && usage.banner.tone === 'info' && me !== null && me.role !== 'guest' ? <PlanBanner banner={usage.banner} compact /> : null}
        </>}
        counts={counts}
        menuCounts={student === null ? menuCounts : { ...menuCounts, 'student-chat': student.unread === 0 ? null : student.unread }}
        care={contacts}
        lit={studioLit}
        active={active}
        frame={frameOf(site)}
        show={{
          lead: visible === null || visible.has('gigs'),
          library: visible === null || visible.has('my-library'),
          proposal: visible === null,
          support: care.status !== 'off',
          settings: visible === null || visible.has('settings'),
          help: help !== undefined,
          newProject: !guest,
        }}
        /* The corner on every page but Ask, for everybody: sir's assistant (19 December) answers anybody, signed in
           or not. Who asks is passed for the studio's members only, whose helper (/v1/ask) the corner falls back to
           while the assistant is off or its library is empty; a visitor or a guest has no corner then, as before. */
        chat={active === 'ask' ? null : {
          page: active,
          pageName: own?.name ?? litItem?.name ?? studentItem ?? 'this page',
          me: me === null || me.role === 'guest' ? null : { name: me.displayName ?? '', email: me.email },
        }}
      >
        <PageMain style={{ '--area-icon': `url('/icons/fluent/${areaIcon(lit ?? active)}.svg')` } as React.CSSProperties}>
          {/* GLOBAL, AND NOT WEAKENED. The shim announces itself on every page
              or it is a lie on the ones it does not. It renders null unless the
              server says the shim is live, so it costs a production build
              nothing. */}
          <DevBanner />
          {/* Update 5, Prompt 16b: the platform's one announcement, for everyone signed in. */}
          {me === null ? null : <AnnouncementBanner />}
          {/* Update 5, Prompt 11: the plan's banner — the trial's days, a failed payment, read-only. Not for a guest: it is the studio's plan, not theirs. */}
          {usage?.banner == null || usage.banner.tone === 'info' || me === null || me.role === 'guest' ? null : <div className="pageshell__notices"><PlanBanner banner={usage.banner} /></div>}
          {me !== null && me.verified === false && me.persona != null ? <VerifyBanner email={me.email} /> : null}
          {bare && !keepCrumbs ? null : <PageCrumbs
            production={production}
            section={sec}
            item={last}
            workspaceRoot="/"
            aside={students && !studentAccount ? <CornerSwitch workspace={workspace} /> : undefined}
            /* The one place a page is named is its title: a crumb that says it again is left out (the client, 20 December). */
            title={bare
              ? (named === undefined ? undefined : { routed: false, said: named, persona: me?.persona ?? null })
              : { routed: true, said: textOfNode(title) || null, persona: me?.persona ?? null }}
          />}
          {/* Sir's 7 December head line on every page that does not draw its own: his icon tile, the title in his serif,
              "group · descriptor" in his mono, the page's actions, and ✕ Close to the group — in his classes (.sv-sup). */}
          {bare ? null : (
            <div className="sv-sup sv-msup sv-own pageshell__svhead">
              <header className="sv-sp-head page-head pageshell__head">
                <span className="sv-sp-logo" aria-hidden="true"><StudioIcon n={studioPlace?.i.icon ?? 'layers'} s={12} sw={1.8} /></span>
                <PageTitles title={title} purpose={help?.purpose} persona={me?.persona ?? null} compact={{ group: studioPlace?.g.n ?? null, crumb: shut ? null : crumb }} />
                {action === undefined ? null : <div className="pageshell__actions">{action}</div>}
                {/* The research tagged to this page, and the page's guide, closed unless opened (GuideToggle). */}
                {guide === null ? null : <PageResearchTag page={active} member={member} />}
                {guide === null || guide.title === '' ? null : <GuideToggle page={active} />}
                <Link className="sv-x sv-sp-x sv-a" href={closeHref} data-testid="page-close">✕ Close</Link>
              </header>
            </div>
          )}
          {bare || guide === null || guide.title === '' ? null : <SectionGuide page={active} title={guide.title} steps={guide.steps} member={member} />}
          {/* A page that draws its own head keeps the band's research tag, under its crumbs. */}
          {bare && keepCrumbs && guide !== null ? <PageResearchTag page={active} member={member} /> : null}
          {(bare && !keepCrumbs) || facts === null ? null : <ContextBar facts={facts} />}
          {shut ? (
            /* A studio page opened by a guest (lib/role-nav.ts guestMayOpen): said, never drawn as an outage. */
            <section className="panel panel--empty" data-testid="guest-not-open" data-page={active}>
              <div className="panel__eyebrow">NOT OPEN TO YOUR ROLE</div>
              <h2 className="panel__headline">This page is for the studio&rsquo;s own team</h2>
              <p>You were invited as a guest, so you see what was shared with you.</p>
              <p><Link href="/" data-testid="guest-not-open-way">Go to your home</Link></p>
            </section>
          ) : children}
          {/* Update 5, Prompt 15f: the main path's next page, drawn by the one next-step bar. */}
          {/* Not on a page shut to a guest: the next page on the studio's path is shut to them too. */}
          {shut || next === undefined || next.href === undefined ? null : <NextStepBar href={next.href} label={PATH_LABEL[next.key] ?? next.name} stepKey={`path:${next.key}`} />}
        </PageMain>
      </StudioShell>
      <CommandPalette persona={persona} />
      {/* The page's Help, opened from his Support panel's "Help centre" (his bar has no Help button of its own). */}
      <HelpButton page={active} help={panelHelpFor(active)} trigger="event" />
      <StudioTraining />
      <VisitRecorder />
      <ToastHost />
      {/* Update 5, Prompt 13c: the Scripts tab on the right edge of every
          Designer page, for the studio's members (a guest reaches no scripts, D32). */}
      {member ? <ScriptsTab currentProjectId={production?.currentId ?? null} /> : null}
    </CareProvider>
  );
}
