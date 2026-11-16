'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { CARRIES_SCRIPT, GROUPS, sidebarKeyFor, type NavCounts } from '../lib/nav';
import { CommandPalette, OPEN_PALETTE_EVENT } from './CommandPalette';
import { NavIcon } from './NavIcon';
import { NewProjectDialog } from './NewProjectDialog';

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
 */

/** `GET /v1/me`, read once per page by PageShell. */
export interface SidebarMe {
  userId: string;
  displayName: string | null;
  email: string;
  role: string;
  orgName: string | null;
}

/**
 * The frame both workspaces' sidebars share: the drawer button, its scrim and
 * the command palette. Each workspace supplies its own head and groups as
 * children.
 */
export function NavFrame({ label, children }: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  /* README rule 7 again: a click before React attaches goes nowhere. The menu
     button is disabled until it can answer, so nothing presses a dead button. */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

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
      <CommandPalette />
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

/** The profile block at the foot of the rail: avatar initial, name, role chip. */
export function NavProfile({ me }: { me: SidebarMe }): React.ReactElement {
  const name = me.displayName ?? me.email;
  return (
    <Link href="/settings" className="sidebar__profile" data-testid="sidebar-profile" data-tip="Settings">
      <span className="sidebar__avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
      <span className="sidebar__profile-info">
        <b className="sidebar__profile-name" data-testid="sidebar-profile-name">{name}</b>
        <span className="sidebar__profile-meta" data-testid="sidebar-profile-meta">
          <span className="sidebar__role">{me.role}</span>{me.orgName === null ? '' : ` · ${me.orgName}`}
        </span>
      </span>
    </Link>
  );
}

export function Sidebar({ active, counts = null, me = null, extraCounts = {} }: {
  active: string;
  /** Null when the read failed or there is no production: then no badge at all, never a 0. */
  counts?: NavCounts | null;
  me?: SidebarMe | null;
  /** Counts that are not `GET /v1/nav-counts` figures, keyed by item key. */
  extraCounts?: Record<string, number | null>;
}): React.ReactElement {
  const params = useSearchParams();
  const script = params.get('script');
  const current = sidebarKeyFor(active);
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
    <NavFrame label="Sections">
      <div className="nav__head">
        <NavBrand version="Studio · v2.1" />
        <NewProjectDialog />
      </div>

      {/* Phase 46: an unlabeled `nav` nested inside the already-labeled
          `aside` above showed up in a real accessibility-tree snapshot as
          a bare "navigation" landmark — a screen reader's own landmark
          list would announce it with no way to tell it apart from any
          other unlabeled navigation region on the page. */}
      <nav className="nav__groups" aria-label="Designer sections">
        {GROUPS.map((group) => {
          const items = group.items.map((item) => {
            const built = item.href !== undefined;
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
                  <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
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
                <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
                <span>{item.name}</span>
                {figure === null || figure === undefined ? null : (
                  <span className="sidebar__count" data-testid={`sidebar-count-${item.key}`}>{figure}</span>
                )}
              </Link>
            );
          });

          const slug = group.label.toLowerCase().replace(/[^a-z]+/g, '-');
          if (group.collapsed === true) {
            const holdsActive = group.items.some((i) => i.key === current);
            return (
              <details key={group.label} className="nav__group sidebar__fold" open={holdsActive}>
                <summary className="nav__group-label sidebar__fold-summary" data-testid={`sidebar-group-${slug}`}>
                  <span>{group.label}</span>
                  <span className="sidebar__fold-mark" aria-hidden="true"><NavIcon name="chevron" /></span>
                </summary>
                {items}
              </details>
            );
          }
          return (
            <div key={group.label} className="nav__group" data-testid={`sidebar-group-${slug}`}>
              <div className="nav__group-label"><span>{group.label}</span></div>
              {items}
            </div>
          );
        })}
      </nav>
      {me === null ? null : <NavProfile me={me} />}
    </NavFrame>
  );
}
