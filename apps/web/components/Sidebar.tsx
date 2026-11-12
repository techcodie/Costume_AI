'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { CARRIES_SCRIPT, GROUPS, type NavCounts } from '../lib/nav';
import { CommandPalette, OPEN_PALETTE_EVENT } from './CommandPalette';
import { NavIcon } from './NavIcon';
import { NewProjectDialog } from './NewProjectDialog';

/**
 * Navigation — the RENDERING ONLY. The inventory it draws, and the derived
 * NAV_ITEM_COUNT / BUILT_ITEM_KEYS a test reads, are in `lib/nav.ts`, which
 * has no React in it so a Playwright spec can import them. That file's header
 * says why the split exists, and why the groups are in the order they are.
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
 * expects exactly NAV_ITEM_COUNT. The new controls here — search, menu, group
 * toggles, the production — are `sidebar-…` for that reason.
 */

/** `GET /v1/me`, read once per page by PageShell. */
export interface SidebarMe {
  userId: string;
  displayName: string | null;
  email: string;
  role: string;
  orgName: string | null;
}

export interface SidebarProduction {
  currentId: string;
  title: string;
  /** Every production in the org, for the switcher. */
  all: { id: string; title: string }[];
}

/**
 * The frame both workspaces' sidebars share: the drawer button, its scrim, the
 * search button and the command palette. Each workspace supplies its own head
 * and groups as children.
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

/**
 * THE PRODUCTION YOU ARE IN, at the top of the rail.
 *
 * A switcher, because switching already works: `POST /api/projects/switch`
 * sets the session cookie, and the page reloads so every server-rendered route
 * re-reads it — the same thing `ProductionSwitcher` on /projects does, for the
 * same reason (see its header). With one production there is nothing to switch
 * to, so the name links to Productions, where a second one is created.
 */
function ProductionBlock({ production }: { production: SidebarProduction }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const switchTo = async (projectId: string): Promise<void> => {
    if (projectId === production.currentId) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch('/api/projects/switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      if (!response.ok) throw new Error(String(response.status));
      window.location.assign('/dashboard');
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };

  return (
    <div className="sidebar__production" data-testid="sidebar-production">
      <div className="sidebar__production-label">PRODUCTION</div>
      {production.all.length > 1 ? (
        <>
          <label className="visually-hidden" htmlFor="sidebar-production-select">Switch production</label>
          <select
            id="sidebar-production-select"
            className="sidebar__production-select"
            data-testid="sidebar-production-select"
            value={production.currentId}
            disabled={busy}
            onChange={(e) => { void switchTo(e.target.value); }}
          >
            {production.all.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </>
      ) : (
        <Link href="/projects" className="sidebar__production-name" data-testid="sidebar-production-name">
          {production.title}
        </Link>
      )}
      {failed ? (
        <p className="sidebar__production-error" role="alert">
          Could not switch. Nothing changed — try again, or use the Productions page.
        </p>
      ) : null}
    </div>
  );
}

export function Sidebar({ active, production = null, counts = null, me = null }: {
  active: string;
  production?: SidebarProduction | null;
  /** Null when the read failed or there is no production: then no badge at all, never a 0. */
  counts?: NavCounts | null;
  me?: SidebarMe | null;
}): React.ReactElement {
  const params = useSearchParams();
  const script = params.get('script');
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
        <div className="nav__wordmark">Costume<span>AI</span></div>
        <div className="nav__rule-row">
          <span className="nav__dash" />
          <span className="nav__version">ATELIER · V2.1</span>
        </div>
        <NewProjectDialog />
        {production === null ? null : <ProductionBlock production={production} />}
        <SearchButton />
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
            const isActive = active === item.key;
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
                {counts === null || item.count === undefined ? null : (
                  <span className="sidebar__count" data-testid={`sidebar-count-${item.key}`}>
                    {counts[item.count]}
                  </span>
                )}
              </Link>
            );
          });

          if (group.label === '') {
            return <div key="top" className="nav__group">{items}</div>;
          }
          const slug = group.label.toLowerCase().replace(/[^a-z]+/g, '-');
          if (group.collapsed === true) {
            const holdsActive = group.items.some((i) => i.key === active);
            return (
              <details key={group.label} className="nav__group sidebar__fold" open={holdsActive}>
                <summary className="nav__group-label sidebar__fold-summary" data-testid={`sidebar-group-${slug}`}>
                  <span>{group.label.toUpperCase()}</span>
                  <span className="nav__group-rule" />
                  <span className="sidebar__fold-mark" aria-hidden="true"><NavIcon name="chevron" /></span>
                </summary>
                {items}
              </details>
            );
          }
          return (
            <div key={group.label} className="nav__group">
              <div className="nav__group-label">
                <span>{group.label.toUpperCase()}</span>
                <span className="nav__group-rule" />
              </div>
              {items}
            </div>
          );
        })}

        {/* What the prototype's AI PIPELINE panel becomes: one working stage,
            named, with the rest described as pending rather than automated. */}
        <div className="nav__status">
          <div className="nav__status-head">
            <span className="nav__status-dot" />
            <span>PIPELINE</span>
          </div>
          <div className="nav__status-body">
            <b>Parsing is live</b> — scenes, page ranges, eighths and speaking cast, deterministic
            and with no model involved. Costumes and measurements are entered by hand.
            Mood, AI costume briefs and budget are not yet running.
          </div>
        </div>
      </nav>
      {me === null ? null : (
        <Link href="/settings" className="sidebar__profile" data-testid="sidebar-profile" data-tip="Settings">
          <span className="sidebar__avatar" aria-hidden="true">
            {(me.displayName ?? me.email).trim().charAt(0).toUpperCase()}
          </span>
          <span className="sidebar__profile-info">
            <b className="sidebar__profile-name" data-testid="sidebar-profile-name">{me.displayName ?? me.email}</b>
            <span className="sidebar__profile-meta" data-testid="sidebar-profile-meta">
              {me.role}{me.orgName === null ? '' : ` · ${me.orgName}`}
            </span>
          </span>
        </Link>
      )}
    </NavFrame>
  );
}
