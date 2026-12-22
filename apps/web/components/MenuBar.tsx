'use client';

/**
 * THE MENU BAR (preview25 markup 6228–6262; CSS 5707–5713) — at the top of
 * the main column on every Designer page. Not sticky.
 *
 * Each role's bar is preview36's for that role, in its order (lib/role-nav.ts
 * `menuFor`; navigation as preview36, 23 November 2026). A designer's: My
 * Library ▾ and Design Studio ▾, Merchandise and Community, the research
 * pill, Marketplace, Shop and Freelance gigs, the proposal pill. A tailor's
 * and a student's are their own. Search ⌘K, the bell and Help sit at the
 * right end as utilities. The inventory is in lib/nav.ts and lib/role-nav.ts,
 * which a spec can import; this file only draws it.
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
 *
 * ── AS PREVIEW36 DRAWS IT (the look, 23–24 November 2026) ──
 *
 * preview36's `.top-nav`: a tray holding separate steel pills, each with its
 * colour icon at the RIGHT in a small white bubble (the Fluent icon nearest
 * preview36's emoji), the research pill violet into amber with its ✦ in a white
 * bubble at its right end, and the Proposal pill in honey with its writing
 * hand. Search, the bell and Help are not preview36's: they live in the row
 * under the bar beside its care button, Post a lead and Library (`MenuTools`,
 * drawn by PageShell), so the bar holds what preview36's holds and its nine
 * pills share one row at 1440px, as preview36's do.
 *
 * ── ONE ROW, BY MEASURED FOLDS (Update 5, Prompt 17.5; D41) ──
 *
 * Measured beside the 260px sidebar, preview36's nine pills fit from a 1440px
 * window (each steel pill 107px wide there, shrinking to share the row), so
 * narrower windows fold — by CSS, so the server draws the same markup and no
 * width is read in script:
 *
 *   1440px and up   everything, as preview36 draws it at 1440
 *   1280–1439px     Community, Marketplace, Shop and Freelance gigs → More ▾
 *   1024–1279px     Merchandise also → More; the icons go; "Research ▾"
 *   below 1024px    the bar scrolls sideways inside itself
 *
 * A folded link stays in the bar's markup (hidden), keeping its test id and its
 * `aria-current`, so "one item is current" stays one element; its twin in More
 * carries neither. Below 700px the 📜 Scripts tab leaves the page's edge and
 * appears in More instead (`scripts`).
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { panelHelpFor } from '../lib/help';
import { MENU_RESEARCH, type MenuDropdown, type MenuItem, type MenuLink } from '../lib/nav';
import { currentMenuKey, menuFor } from '../lib/role-nav';
import { NotificationBell } from './NotificationBell';
import { OPEN_PALETTE_EVENT } from './CommandPalette';
import { FluentIcon, type FluentName } from './FluentIcon';
import { HelpButton } from './HelpPanel';
import { NavIcon } from './NavIcon';
import { ProposalPickerButton } from './ProposalPicker';
import { ResearchPanel } from './ResearchPanel';
import { OPEN_SCRIPTS_EVENT } from './ScriptsTab';
import { WordsOff } from './site/Words';

interface Place { top: number; left: number; width: number }

/** Each entry's colour icon: preview36's emoji, drawn as the nearest Fluent icon (📚 ✏️ 👕 🤝 🏪 🛒 🧑‍💻; the tailor's 📰 📖 📝; the student's 📋 🌐 💬 ⚖️). */
const MENU_FLUENT: Record<string, FluentName> = {
  library: 'books', create: 'pencil', content: 'clapper-board', merchandise: 't-shirt', 'graphic-designers': 'handshake',
  marketplace: 'convenience-store', shop: 'shopping-cart', gigs: 'technologist',
  'dh-articles': 'newspaper', 'dh-glossary': 'open-book', 'desk-notes': 'memo',
  'student-assignments': 'clipboard', 'student-community': 'globe-with-meridians', 'student-chat': 'speech-balloon', 'student-laws': 'balance-scale',
};

/** A dropdown's entries, as preview36's sub-bar draws them (👗 ⭐ 🛒 📰 📖; 📌 📐 📏 🎨 📦). An entry not here keeps its line icon. */
const ENTRY_FLUENT: Record<string, FluentName> = {
  'dh-closet': 'dress', 'dh-brands': 'star', 'dh-shops': 'shopping-cart', 'dh-articles': 'newspaper', 'dh-glossary': 'open-book',
  'dh-moodboards': 'pushpin', 'dh-made-to-measure': 'triangular-ruler', 'dh-measurements': 'straight-ruler',
  'dh-styling': 'artist-palette', 'dh-tech-packs': 'package',
  'cs-scene-generation': 'film-frames', 'cs-existing-scripts': 'scroll',
};

/** An entry's icon in the sub-bar's white circle. */
function entryIcon(key: string): React.ReactElement {
  const icon = ENTRY_FLUENT[key] ?? MENU_FLUENT[key];
  return <span className="menubar__entry-icon" aria-hidden="true">{icon === undefined ? <NavIcon name={key} /> : <FluentIcon name={icon} size={18} />}</span>;
}

/** An entry's icon in preview36's white bubble at the pill's right end; the picture carries the `menubar__fluent` class the folds hide. */
function bubble(key: string): React.ReactElement | null {
  const icon = MENU_FLUENT[key];
  return icon === undefined ? null : (
    <span className="menubar__bubble" aria-hidden="true"><FluentIcon name={icon} size={13} className="menubar__fluent" /></span>
  );
}

/** The window width below which a link folds into More (the measured folds above). */
const FOLD_BELOW: Record<string, 1280 | 1440> = {
  merchandise: 1280, 'graphic-designers': 1440, marketplace: 1440, shop: 1440, gigs: 1440,
};

export function MenuBar({ active, counts = {}, persona = null, role, scripts = false }: {
  /** The page key PageShell was given. */
  active: string;
  /** The account's role (Update 5, Prompt 6): its bar is preview36's for that role (lib/role-nav.ts). */
  persona?: string | null;
  /** The account's role in this studio; a guest is offered only what a guest's token can use (lib/role-nav.ts). */
  role?: string | null;
  /** Counts beside Menu entries, keyed by entry key; a missing or null count shows nothing. */
  counts?: Record<string, number | null>;
  /** The page carries the 📜 Scripts tab, which moves into More below 700px. */
  scripts?: boolean;
}): React.ReactElement {
  const menu = menuFor(persona, role);
  const current = currentMenuKey(persona, role, active);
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

  /*
   * preview36's dropdowns open a sub-bar under the tray, as wide as it
   * (`#tnSub`), rather than a panel at the button: the panel is still `fixed`
   * (a scrolling bar cannot clip it), now at the bar's own rectangle, 4px into
   * its foot as preview36's sits. It still closes when the page moves its
   * BUTTON (the effect below), so nothing about when it closes changed.
   */
  const toggle = (key: string): void => {
    if (open === key) { close(); return; }
    const rect = bar.current?.getBoundingClientRect();
    if (rect !== undefined) {
      const left = Math.max(8, rect.left);
      setPlace({ top: rect.bottom - 4, left, width: Math.min(rect.width, window.innerWidth - left - 8) });
    }
    setOpen(key);
  };

  useEffect(() => {
    if (open === null) return undefined;
    /*
     * CLOSED BY A MOVE, NOT BY ANY SCROLL (before the deploy, 23 November 2026). An open panel is `fixed`
     * at its button's rectangle, so it closes when the page moves the button — and only then. Closing on
     * every scroll event shut a panel the moment it opened whenever a scroll was already on its way (the
     * window coming back to the bar, which is not sticky; a trackpad still gliding), and whenever any box
     * inside the page scrolled: More "highlighted, and no panel" at 1280px (journey J.5). Where the button
     * was when the panel opened is kept, and a scroll that leaves it there leaves the panel open.
     */
    const placed = buttons.current[open]?.getBoundingClientRect();
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(open); };
    const onDown = (e: MouseEvent): void => {
      if (bar.current !== null && !bar.current.contains(e.target as Node)) close();
    };
    const onResize = (): void => close();
    const onScroll = (): void => {
      const now = buttons.current[open]?.getBoundingClientRect();
      if (placed === undefined || now === undefined || Math.abs(now.top - placed.top) > 1 || Math.abs(now.left - placed.left) > 1) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, close]);

  const link = (l: MenuLink): React.ReactElement => {
    const fold = FOLD_BELOW[l.key];
    /* A count beside a link only when the page passes one (a student's unread Chat); none is ever shown as 0 by default. */
    const count = counts[l.key];
    return (
      <Link
        key={l.key}
        href={l.href}
        className={`menubar__link${fold === undefined ? '' : ` menubar__link--fold-${fold}`}${current === l.key ? ' is-current' : ''}`}
        aria-current={current === l.key ? 'page' : undefined}
        data-testid={l.testid}
      >
        <span>{l.name}</span>
        {count === undefined || count === null ? null : <span className="menubar__count" data-testid={`${l.testid}-count`}>{count}</span>}
        {bubble(l.key)}
      </Link>
    );
  };

  const dropdown = (d: MenuDropdown): React.ReactElement => {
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
          <span>{d.name}</span>
          <span className="menubar__caret" aria-hidden="true">▾</span>
          {bubble(d.key)}
        </button>
        <div
          id={`menubar-panel-${d.key}`}
          className="menubar__panel"
          hidden={!isOpen}
          style={isOpen && place !== null ? { top: place.top, left: place.left, width: place.width } : undefined}
        >
          <div className="menubar__panel-head">{bubble(d.key)}{d.name}</div>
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
                {entryIcon(e.key)}
                <span className="menubar__entry-name">{e.name}</span>
                {count === undefined || count === null ? null : (
                  <span className="menubar__count" data-testid={e.testid.replace('designer-entry-', 'designer-count-')}>{count}</span>
                )}
              </Link>
            );
          })}
          <button type="button" className="menubar__close" aria-label={`Close ${d.name}`} title={`Close ${d.name}`} onClick={() => close(d.key)}>✕</button>
        </div>
      </div>
    );
  };

  const research = (): React.ReactElement => (
    <button
      key="research"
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
      {/* One label shows at a time (17.5's folds); the hidden one is display:none, so the name is the one you see. */}
      <span className="menubar__long">{MENU_RESEARCH.name}</span>
      <span className="menubar__short">Research</span>
      <i className="menubar__research-caret" aria-hidden="true">▾</i>
    </button>
  );

  const folding = menu.flatMap((item) => (item.kind === 'link' && FOLD_BELOW[item.link.key] !== undefined ? [item.link] : []));
  /* More goes from the width at which its last entry is back in the bar (or off the edge, for Scripts). */
  const moreTo = Math.max(scripts ? 700 : 0, ...folding.map((l) => FOLD_BELOW[l.key] ?? 0));
  const moreOpen = open === 'more';
  const more = folding.length === 0 && !scripts ? null : (
    <div key="more" className={`menubar__dd menubar__more menubar__more--to-${moreTo}${moreOpen ? ' is-open' : ''}`} data-testid="menu-more-root">
      <button
        ref={(el) => { buttons.current.more = el; }}
        type="button"
        className="menubar__button"
        aria-expanded={moreOpen}
        aria-controls="menubar-panel-more"
        data-testid="menu-more"
        onClick={() => toggle('more')}
      >
        <span>More</span>
        <span className="menubar__caret" aria-hidden="true">▾</span>
      </button>
      <div
        id="menubar-panel-more"
        className="menubar__panel"
        hidden={!moreOpen}
        style={moreOpen && place !== null ? { top: place.top, left: place.left, width: place.width } : undefined}
      >
        <div className="menubar__panel-head">More</div>
        {folding.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            className={`menubar__entry menubar__entry--fold-${FOLD_BELOW[l.key] ?? 1600}`}
            data-testid={`menu-more-${l.key}`}
            onClick={() => close()}
          >
            {entryIcon(l.key)}
            <span className="menubar__entry-name">{l.name}</span>
          </Link>
        ))}
        {scripts ? (
          <button
            type="button"
            className="menubar__entry menubar__entry--fold-700"
            data-testid="menu-more-scripts"
            onClick={() => { close(); window.dispatchEvent(new Event(OPEN_SCRIPTS_EVENT)); }}
          >
            <span className="menubar__entry-icon" aria-hidden="true"><FluentIcon name="scroll" size={18} /></span>
            <span className="menubar__entry-name">Scripts</span>
          </button>
        ) : null}
        <button type="button" className="menubar__close" aria-label="Close More" title="Close More" onClick={() => close('more')}>✕</button>
      </div>
    </div>
  );

  /*
   * The role's items in preview36's order. A rule follows the last dropdown
   * of a run, as the bar has always drawn it; More sits before the gold pill,
   * which stays last on the right.
   */
  const drawn: React.ReactNode[] = [];
  menu.forEach((item: MenuItem, i) => {
    if (item.kind === 'dropdown') {
      drawn.push(dropdown(item.dropdown));
      const next = menu[i + 1];
      if (next !== undefined && next.kind !== 'dropdown') drawn.push(<span key={`sep-${item.dropdown.key}`} className="menubar__sep" aria-hidden="true" />);
    } else if (item.kind === 'link') {
      drawn.push(link(item.link));
    } else if (item.kind === 'research') {
      drawn.push(research());
    } else {
      /* The gold pill (preview36 `openProposalPicker`; Update 5, Prompt 13b): the picker opens over the page.
         It reads "Proposal", as preview36's last layer words it (design 18016); the dialog it opens is "Prepare a proposal". */
      drawn.push(more);
      drawn.push(<ProposalPickerButton key="proposal" variant="pill" testid={item.link.testid} label="Proposal" />);
    }
  });
  if (!menu.some((item) => item.kind === 'proposal')) drawn.push(more);

  return (
    <>
    <nav className="menubar" aria-label="Menu" data-testid="menubar" ref={bar}>
      <div className="menubar__items">
        {drawn}
      </div>
    </nav>
    {researching ? (
      <div id="menubar-research-panel" className="menubar__research-panel">
        {/* The Research page's words are typed over on that page; here, over any page, the box keeps the design's own. */}
        <WordsOff><ResearchPanel mode="menu" persona={persona} onClose={() => { setResearching(false); researchButton.current?.focus(); }} /></WordsOff>
      </div>
    ) : null}
    </>
  );
}

/**
 * Search ⌘K, the bell and Help — the app's own utilities, which preview36's bar
 * does not hold. They sit in the row under the bar, before its care button,
 * Post a lead and Library (PageShell's notices row), as round buttons in that
 * row's style. Icon-only, so each name is its tooltip, word for word (17.8).
 */
export function MenuTools({ active }: { active: string }): React.ReactElement {
  return (
    <div className="menubar__tools" data-testid="menu-tools">
      <button
        type="button"
        className="menubar__icon"
        data-testid="sidebar-search"
        aria-label="Search or jump to… (⌘K)"
        title="Search or jump to… (⌘K)"
        onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
      >
        <NavIcon name="search" />
        <kbd className="menubar__kbd" aria-hidden="true">⌘K</kbd>
      </button>
      <NotificationBell />
      <HelpButton page={active} help={panelHelpFor(active)} compact />
    </div>
  );
}
