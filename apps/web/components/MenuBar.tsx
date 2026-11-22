'use client';

/**
 * THE MENU BAR (preview25 markup 6228–6262; CSS 5707–5713) — at the top of
 * the main column on every Designer page. Not sticky.
 *
 * My Library and Design Studio are dropdowns of Designer House's own screens;
 * Merchandise, Community and Marketplace are links (preview36: layers 31, 33
 * and 35 renamed and thinned the bar, and People left it); Search ⌘K and Help
 * sit at the right end. The inventory is `MENU_DROPDOWNS`, `MENU_LINKS` and
 * `MENU_RESEARCH` in lib/nav.ts, which a spec can import; this file only draws it.
 *
 * ── THE CENTRE PILL (preview36 `crBtn`; Update 5, Prompt 13a) ──
 *
 * "✦ Costume AI Research ▾" sits between the left group (the dropdowns and
 * Merchandise) and the right. It opens the research panel UNDER the menu, in
 * the page's flow, as the HTML's final `#crPanel` does — not a new page and
 * not an overlay — and its caret turns while it is open. On `/research`, the
 * panel's full-page form, the pill is the item marked current.
 *
 * ── THE GOLD PILL (preview36 `openProposalPicker`; Prompt 13b) ──
 *
 * "Prepare a proposal", last on the right, opens the picker as a dialog over
 * the page (components/ProposalPicker.tsx). `/designer/proposal` is the same
 * grid as a page, for a link.
 *
 * ── CURRENT ──
 *
 * A route marks exactly one navigation item current, in the sidebar OR here.
 * Here that is the entry link itself (`aria-current="page"`, present in the
 * DOM even while its panel is closed) and, for a reader scanning the bar, its
 * dropdown button is drawn as current too. preview36 lists some pages in both
 * places; for those the sidebar's item is current and the entry here is not,
 * which is what `menuKeyFor` returning undefined means.
 *
 * ── PANELS ARE FIXED, NOT ABSOLUTE ──
 *
 * Below 768px the bar scrolls sideways inside itself, and a scrolling box
 * clips anything absolutely positioned inside it. So an open panel is placed
 * with `position: fixed` at the button's own rectangle: it is never clipped,
 * and the page never scrolls sideways.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { MENU_DROPDOWNS, MENU_LINKS, MENU_PROPOSAL, MENU_RESEARCH, menuKeyFor } from '../lib/nav';
import { visibleNavKeys } from '../lib/role-nav';
import { NotificationBell } from './NotificationBell';
import { OPEN_PALETTE_EVENT } from './CommandPalette';
import { HelpButton } from './HelpPanel';
import { NavIcon } from './NavIcon';
import { ProposalPickerButton } from './ProposalPicker';
import { ResearchPanel } from './ResearchPanel';

interface Place { top: number; left: number }

/** The HTML's left group ends with Merchandise; every other link sits right of the centre pill. */
const LEFT_LINKS = new Set(['merchandise']);

export function MenuBar({ active, counts = {}, persona = null }: {
  /** The page key PageShell was given. */
  active: string;
  /** The account's role (Update 5, Prompt 6): entries it does not use are not drawn (lib/role-nav.ts). */
  persona?: string | null;
  /** Counts beside Menu entries, keyed by entry key; a missing or null count shows nothing. */
  counts?: Record<string, number | null>;
}): React.ReactElement {
  const current = menuKeyFor(active);
  const visible = visibleNavKeys(persona);
  const [open, setOpen] = useState<string | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [researching, setResearching] = useState(false);
  const researchButton = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLElement>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  const close = useCallback((focusKey?: string) => {
    setOpen(null);
    setPlace(null);
    if (focusKey !== undefined) buttons.current[focusKey]?.focus();
  }, []);

  const toggle = (key: string): void => {
    if (open === key) { close(); return; }
    const rect = buttons.current[key]?.getBoundingClientRect();
    if (rect !== undefined) {
      const width = 260;
      const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
      setPlace({ top: rect.bottom + 6, left });
    }
    setOpen(key);
  };

  useEffect(() => {
    if (open === null) return undefined;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(open); };
    const onDown = (e: MouseEvent): void => {
      if (bar.current !== null && !bar.current.contains(e.target as Node)) close();
    };
    const onMove = (): void => close();
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, close]);

  const link = (l: (typeof MENU_LINKS)[number]): React.ReactElement => (
    <Link
      key={l.key}
      href={l.href}
      className={`menubar__link${current === l.key ? ' is-current' : ''}`}
      aria-current={current === l.key ? 'page' : undefined}
      data-testid={l.testid}
    >
      <NavIcon name={l.key} />
      <span>{l.name}</span>
    </Link>
  );
  const links = MENU_LINKS.filter((l) => visible === null || visible.has(l.key));
  const showResearch = visible === null || visible.has(MENU_RESEARCH.key);
  const showProposal = visible === null || visible.has(MENU_PROPOSAL.key);

  return (
    <>
    <nav className="menubar" aria-label="Menu" data-testid="menubar" ref={bar}>
      <div className="menubar__items">
        {MENU_DROPDOWNS.map((d) => ({ ...d, entries: d.entries.filter((e) => visible === null || visible.has(e.key)) })).filter((d) => d.entries.length > 0).map((d) => {
          const isOpen = open === d.key;
          const isCurrent = current === d.key;
          return (
            <div key={d.key} className={`menubar__dd${isOpen ? ' is-open' : ''}${isCurrent ? ' is-current' : ''}`}>
              <button
                ref={(el) => { buttons.current[d.key] = el; }}
                type="button"
                className="menubar__button"
                aria-expanded={isOpen}
                aria-controls={`menubar-panel-${d.key}`}
                data-testid={`menu-${d.key}`}
                data-current={isCurrent ? 'true' : undefined}
                onClick={() => toggle(d.key)}
              >
                <NavIcon name={d.key} />
                <span>{d.name}</span>
                <span className="menubar__caret" aria-hidden="true">▾</span>
              </button>
              <div
                id={`menubar-panel-${d.key}`}
                className="menubar__panel"
                hidden={!isOpen}
                style={isOpen && place !== null ? { top: place.top, left: place.left } : undefined}
              >
                <div className="menubar__panel-head">{d.name}</div>
                {d.entries.map((e) => {
                  const count = counts[e.key];
                  const entryCurrent = isCurrent && active === e.key;
                  return (
                    <Link
                      key={e.key}
                      href={e.href}
                      className={`menubar__entry${entryCurrent ? ' is-current' : ''}`}
                      aria-current={entryCurrent ? 'page' : undefined}
                      data-testid={e.testid}
                      onClick={() => close()}
                    >
                      <NavIcon name={e.key} />
                      <span className="menubar__entry-name">{e.name}</span>
                      {count === undefined || count === null ? null : (
                        <span className="menubar__count" data-testid={e.testid.replace('designer-entry-', 'designer-count-')}>{count}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
        <span className="menubar__sep" aria-hidden="true" />
        {links.filter((l) => LEFT_LINKS.has(l.key)).map(link)}
        {showResearch ? (
          <button
            ref={researchButton}
            type="button"
            className={`menubar__research${researching ? ' is-open' : ''}`}
            aria-expanded={researching}
            aria-controls="menubar-research-panel"
            aria-current={current === MENU_RESEARCH.key ? 'page' : undefined}
            data-current={current === MENU_RESEARCH.key ? 'true' : undefined}
            data-testid={MENU_RESEARCH.testid}
            onClick={() => { close(); setResearching(!researching); }}
          >
            <span className="menubar__research-icon" aria-hidden="true">✦</span>
            <span>{MENU_RESEARCH.name}</span>
            <i className="menubar__research-caret" aria-hidden="true">▾</i>
          </button>
        ) : null}
        {links.filter((l) => !LEFT_LINKS.has(l.key)).map(link)}
        {/* The gold pill (preview36 `openProposalPicker`; Update 5, Prompt 13b): the picker opens over the page. */}
        {showProposal ? <ProposalPickerButton variant="pill" testid={MENU_PROPOSAL.testid} /> : null}
      </div>
      <div className="menubar__tools">
        <button
          type="button"
          className="menubar__icon"
          data-testid="sidebar-search"
          aria-label="Search"
          title="Search or jump to… (⌘K)"
          onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        >
          <NavIcon name="search" />
          <kbd className="menubar__kbd" aria-hidden="true">⌘K</kbd>
        </button>
        <NotificationBell />
        <HelpButton page={active} compact />
      </div>
    </nav>
    {researching ? (
      <div id="menubar-research-panel" className="menubar__research-panel">
        <ResearchPanel mode="menu" persona={persona} onClose={() => { setResearching(false); researchButton.current?.focus(); }} />
      </div>
    ) : null}
    </>
  );
}
