'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useState } from 'react';

import { CARRIES_SCRIPT, GROUPS, currentIn, groupSlug, type NavCounts } from '../lib/nav';
import { NAV_FOLDS_STORAGE_KEY, NAV_RAIL_STORAGE_KEY, restoreBootAttributes } from '../lib/themes';
import { CommandPalette, OPEN_PALETTE_EVENT } from './CommandPalette';
import { NavIcon } from './NavIcon';
import { NavTile } from './NavTile';
import { SidebarCareButton, SidebarCareLine } from './SidebarCare';
import { ROLE_SIDEBARS, sidebarFor } from '../lib/role-nav';
import { ThemePicker } from './ThemePicker';

/**
 * Navigation — the RENDERING ONLY. The inventory it draws, and the derived
 * NAV_ITEM_COUNT / BUILT_ITEM_KEYS a test reads, are in `lib/nav.ts`, which
 * has no React in it so a Playwright spec can import them. That file's header
 * says why the split exists, and why the groups are in the order they are.
 *
 * ── THE DESIGN'S SIDEBAR (preview25 markup 6129–6224) ──
 *
 * Top to bottom: the brand block, + New Project, the groups, and the profile
 * block. Nothing else: the production you are in is the first breadcrumb, the
 * search is in the Menu bar, and the pipeline box is gone — Home's checklist
 * and the stage bar already say what runs.
 *
 * ── THREE WIDTHS, ONE COMPONENT ──
 *
 * At 1024px and wider it is the full rail. Below 1024px it is an icon rail,
 * and each item's name appears as a tooltip on hover and on keyboard focus.
 * Below 768px it leaves the page entirely and becomes a drawer behind a menu
 * button. All three are this one tree, switched by CSS in `app/ux.css`; the
 * only state here is whether the drawer is open. A second navigation component
 * for small screens would be a second list to keep true.
 *
 * ── `[data-testid^="nav-"]` IS RESERVED FOR NAV ITEMS ──
 *
 * `reachability.spec.ts` counts every element whose test id starts `nav-` and
 * expects exactly NAV_ITEM_COUNT. Every other control here is `sidebar-…`.
 *
 * ── preview36: SWATCHES, A RAIL ON DEMAND, GROUPS THAT FOLD ──
 *
 * The theme swatches sit above + New Project (layer 31), as preview36's
 * rendered sidebar still draws them for every role: its six, and the app's
 * seventh, Marigold, the new look (Update 4, Phase 9). A wide screen can fold
 * the rail to icons with the button beside the brand (layer 33), and each
 * group folds under its label (layer 34). Both are this browser's preference:
 * `THEME_BOOT` in the root layout sets `data-nav` and `data-nav-folds` on
 * <html> before the first paint, and the CSS below hides a folded group's
 * items, so a folded group does not flash open on load. A folded group still
 * shows itself while you are on one of its pages: a fold never hides where
 * you are.
 *
 * ── WHOSE LIST ──
 *
 * The groups are the account's role's, from lib/role-nav.ts (`sidebarFor`):
 * GROUPS for a designer, preview36's own list for every other role, cut down
 * to what a guest's token reaches for a guest.
 */

/** Every group slug any role draws, once. */
const ALL_SLUGS = [...new Set([...GROUPS, ...Object.values(ROLE_SIDEBARS).flat()].map(groupSlug))];

/** Folded groups' items, hidden by CSS built from the groups themselves, so no slug is spelled twice. */
const FOLD_CSS = ALL_SLUGS.map((slug) => (
  `html[data-nav-folds~="${slug}"] .nav__group[data-group="${slug}"]:not(:has(.is-active)) .nav__item{display:none}`
)).join('\n');

function readFolds(): Set<string> {
  const raw = document.documentElement.getAttribute('data-nav-folds') ?? '';
  return new Set(raw.split(' ').filter((s) => s !== ''));
}

function writeFolds(folds: Set<string>): void {
  const value = [...folds].join(' ');
  if (value === '') document.documentElement.removeAttribute('data-nav-folds');
  else document.documentElement.setAttribute('data-nav-folds', value);
  try {
    if (value === '') window.localStorage.removeItem(NAV_FOLDS_STORAGE_KEY);
    else window.localStorage.setItem(NAV_FOLDS_STORAGE_KEY, value);
  } catch {
    /* Storage refused: the fold holds for this page view and is not remembered. */
  }
}

function writeRail(rail: boolean): void {
  if (rail) document.documentElement.setAttribute('data-nav', 'rail');
  else document.documentElement.removeAttribute('data-nav');
  try {
    if (rail) window.localStorage.setItem(NAV_RAIL_STORAGE_KEY, '1');
    else window.localStorage.removeItem(NAV_RAIL_STORAGE_KEY);
  } catch {
    /* As above: applied now, not remembered. */
  }
}

/** `GET /v1/me`, read once per page by PageShell. */
export interface SidebarMe {
  userId: string;
  displayName: string | null;
  /** 0181: what they asked to be called (Settings › General), for greetings; null or absent uses the name. */
  callName?: string | null;
  email: string;
  role: string;
  orgName: string | null;
  /** Update 5, Prompt 6: the account's role, which trims what the sidebar draws (lib/role-nav.ts). */
  persona?: string | null;
  verified?: boolean;
}

/**
 * The frame both workspaces' sidebars share: the drawer button, its scrim and
 * the command palette. Each workspace supplies its own head and groups as
 * children.
 */
export function NavFrame({ label, children, persona = null }: {
  label: string;
  children: React.ReactNode;
  /** The account's role, so ⌘K offers only the actions it may start (Update 5, Prompt 15c). */
  persona?: string | null;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  /* README rule 7 again: a click before React attaches goes nowhere. The menu
     button is disabled until it can answer, so nothing presses a dead button. */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  /* A hydration failure rebuilds <html> without what THEME_BOOT set (the theme, the folds, hidden guides): put it
     back before any child's effect reads it — a layout effect runs ahead of every passive one (lib/themes.ts). */
  useLayoutEffect(() => { restoreBootAttributes(); }, []);

  // Navigating closes the drawer: a link inside it was the way out.
  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    // Into the drawer on open, so a keyboard user lands among the links.
    document.querySelector<HTMLElement>('#sidebar-drawer a, #sidebar-drawer button')?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      document.querySelector<HTMLElement>('[data-testid="sidebar-menu"]')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="sidebar__menu"
        data-testid="sidebar-menu"
        aria-expanded={open}
        aria-controls="sidebar-drawer"
        disabled={!hydrated}
        onClick={() => setOpen((v) => !v)}
      >
        <NavIcon name={open ? 'close' : 'menu'} size={20} />
        <span>{open ? 'Close menu' : 'Menu'}</span>
      </button>
      {open ? (
        <div className="sidebar__scrim" aria-hidden="true" onClick={() => setOpen(false)} />
      ) : null}
      <aside
        id="sidebar-drawer"
        className={`nav${open ? ' is-open' : ''}`}
        aria-label={label}
        data-testid="sidebar"
      >
        {children}
      </aside>
      <CommandPalette persona={persona} />
    </>
  );
}

/** The search button the Students sidebar keeps; Designer pages have it in the Menu bar. */
export function SearchButton(): React.ReactElement {
  return (
    <button
      type="button"
      className="sidebar__search"
      data-testid="sidebar-search"
      onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
    >
      <NavIcon name="search" />
      <span className="sidebar__search-label">Search or jump to…</span>
      <kbd className="sidebar__kbd" aria-hidden="true">⌘K</kbd>
    </button>
  );
}

/** The design's brand block: a Prussian square with an ivory "C", the name, the version. */
export function NavBrand({ version }: { version: string }): React.ReactElement {
  return (
    <div className="nav__brand">
      <span className="nav__logo" aria-hidden="true"><span>C</span></span>
      <span className="nav__brand-text">
        <span className="nav__wordmark">CostumeAI</span>
        <span className="nav__version">{version}</span>
      </span>
    </div>
  );
}

/** The studio's plan, for preview36's chip under the profile (Update 5, Prompt 11). */
export interface SidebarPlan { name: string; colour: string }

/**
 * preview36's "Sign out" (`.signout-btn`), at the right of the profile block.
 * The same call as Account settings' button: the session ends on the server,
 * its cookies are cleared, and the sign-in opens. Disabled until React can
 * answer, so an early click is never swallowed.
 */
function SignOutButton(): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return (
    <button
      type="button"
      className="sidebar__signout"
      data-testid="sidebar-sign-out"
      disabled={!hydrated || busy}
      onClick={() => {
        setBusy(true);
        void fetch('/api/account/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          .catch(() => null)
          .then(() => { window.location.assign('/sign-in'); });
      }}
    >
      Sign out
    </button>
  );
}

/**
 * The profile block at the foot of the rail, as preview36 draws it: avatar
 * initial, name, role chip, preview36's `.plan-chip` ("<Plan> plan ›", in the
 * plan's colour) to Plans & pricing, and Sign out at the right. The chip is
 * its own link beside the profile's: a link inside a link is not allowed.
 */
export function NavProfile({ me, plan = null }: { me: SidebarMe; plan?: SidebarPlan | null }): React.ReactElement {
  const name = me.displayName ?? me.email;
  // A role other than the designer's opens its own home (Update 5, Prompt 6); a designer's profile opens Settings, as before.
  const home = me.persona != null && me.persona !== 'designer';
  return (
    <div className="sidebar__me">
    <Link href={home ? '/home' : '/settings'} className="sidebar__profile" data-testid="sidebar-profile" data-tip={home ? 'Your home' : 'Settings'}>
      <span className="sidebar__avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
      <span className="sidebar__profile-info">
        <b className="sidebar__profile-name" data-testid="sidebar-profile-name">{name}</b>
        <span className="sidebar__profile-meta" data-testid="sidebar-profile-meta">
          <span className="sidebar__role">{me.role}</span>{me.orgName === null ? '' : ` · ${me.orgName}`}
        </span>
      </span>
    </Link>
    <SignOutButton />
    {plan === null ? null : (
      <Link href="/plans" className="plan-chip" style={{ '--pc': plan.colour } as React.CSSProperties} data-testid="plan-chip">{plan.name} plan ›</Link>
    )}
    </div>
  );
}

export function Sidebar({ active, counts = null, me = null, extraCounts = {}, plan = null }: {
  active: string;
  /** The studio's plan, for the chip under the profile; null when it could not be read. */
  plan?: SidebarPlan | null;
  /** Null when the read failed or there is no production: then no badge at all, never a 0. */
  counts?: NavCounts | null;
  me?: SidebarMe | null;
  /** Counts that are not `GET /v1/nav-counts` figures, keyed by item key. */
  extraCounts?: Record<string, number | null>;
}): React.ReactElement {
  const params = useSearchParams();
  const script = params.get('script');
  /* The account's own list (lib/role-nav.ts). No profile read — signed out, or a failed `/v1/me` — draws the designer's. */
  const groups = sidebarFor(me?.persona, me?.role);
  const current = currentIn(groups, active);
  /* Folds and the rail are read from <html> once hydrated; until then every
     control here is disabled, so nothing is pressed before it can answer. */
  const [hydrated, setHydrated] = useState(false);
  const [folds, setFolds] = useState<Set<string>>(new Set());
  const [rail, setRail] = useState(false);
  useEffect(() => {
    setFolds(readFolds());
    setRail(document.documentElement.getAttribute('data-nav') === 'rail');
    setHydrated(true);
  }, []);
  const toggleFold = (slug: string): void => {
    const next = new Set(folds);
    if (next.has(slug)) next.delete(slug); else next.add(slug);
    writeFolds(next);
    setFolds(next);
  };
  const toggleRail = (): void => {
    writeRail(!rail);
    setRail(!rail);
  };
  /*
   * Built from the CURRENT url each render, so it follows a draft switch made
   * on the page without the nav needing to be told about it.
   */
  const withScript = (href: string, key: string): string => (
    script === null || script === '' || !CARRIES_SCRIPT.has(key)
      ? href
      : `${href}?script=${encodeURIComponent(script)}`
  );

  return (
    <NavFrame label="Sections" persona={me?.persona ?? null}>
      <style>{FOLD_CSS}</style>
      <div className="nav__head">
        <div className="sidebar__brand-row">
          <NavBrand version="Studio · v2.1" />
          {/* preview36 `.sb-care` and `.sb-mail` (Update 5, Prompt 12): opens the care strip's popover. */}
          <SidebarCareButton />
          <button
            type="button"
            className="sidebar__rail"
            aria-pressed={rail}
            aria-label={rail ? 'Expand the sidebar' : 'Collapse the sidebar'}
            title={rail ? 'Expand the sidebar' : 'Collapse the sidebar'}
            data-testid="sidebar-rail"
            disabled={!hydrated}
            onClick={toggleRail}
          >
            <NavIcon name="chevron" />
          </button>
        </div>
        <SidebarCareLine />
        <ThemePicker />
        {/* preview36 layer 27: + New Project opens the full-page setup. The
            quick dialog stays where a short form is enough (the Students
            workspace). */}
        <Link href="/projects/new" className="sidebar__new-project" data-testid="sidebar-new-project" data-tip="New Project">
          <NavIcon name="plus" />
          <span className="sidebar__new-project-label">New Project</span>
        </Link>
      </div>

      {/* Phase 46: an unlabeled `nav` nested inside the already-labeled
          `aside` above showed up in a real accessibility-tree snapshot as
          a bare "navigation" landmark — a screen reader's own landmark
          list would announce it with no way to tell it apart from any
          other unlabeled navigation region on the page. */}
      <nav className="nav__groups" aria-label="Designer sections">
        {/* A designer's sidebar is GROUPS; every other role's is preview36's list for it, and a guest's is
            that list cut down to what a guest's token can use (lib/role-nav.ts `sidebarFor`). */}
        {groups.map((group) => {
          if (group.items.length === 0) return null;
          /* Each icon in its tinted tile, as preview36 draws it (lib/nav-tiles.ts; its place in the group is the tint of an item that file does not list). */
          const items = group.items.map((item, i) => {
            const built = item.href !== undefined;
            const tile = <NavTile itemKey={item.key} position={i + 1} persona={me?.persona ?? null} />;
            if (!built) {
              return (
                <div
                  key={item.key}
                  className="nav__item is-disabled"
                  aria-disabled="true"
                  data-testid={`nav-${item.key}`}
                  data-built="false"
                  data-tip={`${item.name} — not built yet`}
                >
                  {tile}
                  <span>{item.name}</span>
                  <span className="nav__soon">SOON</span>
                </div>
              );
            }
            const isActive = current === item.key;
            const figure = item.count !== undefined && counts !== null
              ? counts[item.count]
              : extraCounts[item.key] ?? null;
            return (
              <Link
                key={item.key}
                href={withScript(item.href as string, item.key)}
                className={`nav__item${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`nav-${item.key}`}
                data-built="true"
                data-tip={item.name}
              >
                {tile}
                <span>{item.name}</span>
                {figure === null || figure === undefined ? null : (
                  <span className="sidebar__count" data-testid={`sidebar-count-${item.key}`}>{figure}</span>
                )}
              </Link>
            );
          });

          const slug = groupSlug(group);
          if (group.collapsed === true) {
            const holdsActive = group.items.some((i) => i.key === current);
            return (
              <details key={slug} className="nav__group sidebar__fold" open={holdsActive}>
                <summary className="nav__group-label sidebar__fold-summary" data-testid={`sidebar-group-${slug}`}>
                  <span>{group.label}</span>
                  <span className="sidebar__fold-mark" aria-hidden="true"><NavIcon name="chevron" /></span>
                </summary>
                {items}
              </details>
            );
          }
          const folded = folds.has(slug) && !group.items.some((i) => i.key === current);
          return (
            <div key={slug} className="nav__group" data-group={slug} data-testid={`sidebar-group-${slug}`}>
              <div className="nav__group-label">
                <span>{group.label}</span>
                <button
                  type="button"
                  className="navfold__btn"
                  aria-expanded={!folded}
                  aria-controls={`navgroup-${slug}`}
                  aria-label={`${folded ? 'Show' : 'Hide'} ${group.label}`}
                  title={`${folded ? 'Show' : 'Hide'} ${group.label}`}
                  data-testid={`sidebar-fold-${slug}`}
                  disabled={!hydrated}
                  onClick={() => toggleFold(slug)}
                >
                  <span aria-hidden="true">{folded ? '+' : '−'}</span>
                </button>
              </div>
              <div className="navfold__items" id={`navgroup-${slug}`}>{items}</div>
            </div>
          );
        })}
      </nav>
      {me === null ? null : <NavProfile me={me} plan={plan} />}
    </NavFrame>
  );
}
