/**
 * Navigation. Twenty items visible, thirteen of them real (`grep -c` on the
 * item list, not a count carried forward — this line said "sixteen, nine"
 * before Embroidery and Moodboards each flipped their own item to enabled in
 * their own commit, which is what this comment failing to keep up looks like;
 * it then said "eighteen, eleven" until Movie Merch did the same, and
 * "nineteen, twelve" until Design Requests — a real page, not a disabled
 * placeholder — was added in the same commit as its own route, Phase 9).
 *
 * Keeping the unbuilt seven visible is deliberate: a costume director seeing
 * the full shape understands what the product is, and hiding them makes it look
 * like a one-trick parser. But a visible item must never be a dead link — one
 * click into a broken page and the working part stops being trusted.
 *
 * So: reduced opacity, cursor not-allowed, a mono SOON tag in the slot the
 * prototype already had for a count, `aria-disabled`, and no href. A screen
 * reader announces it as unavailable rather than as a destination.
 *
 * THREE THINGS WERE CUT from the prototype, all for the same reason:
 *
 *   1. The invented counts. `Projects 12`, `Houses 7`, `Tailors 24`,
 *      `Moodboards 3` were fabricated. A number beside a disabled item reads as
 *      real data behind a locked door.
 *
 *   2. The six workspace tabs — Students, Marketplace, Movie Merch, Graphic
 *      Designers, Budget Calc, Designer. Seven disabled items read as a
 *      roadmap; thirteen read as vapourware. Movie Merch is no longer one of
 *      the six: it is `/merchandise` below, re-added in the same commit that
 *      made the route real, same as every other item in this file.
 *
 *   3. The AI PIPELINE panel: "Scene → characters → emotions → garments →
 *      budget → tailors. Six steps, fully automated." One step works. That is
 *      the same over-claim as a mood badge with nothing behind it, so it is
 *      replaced below with what is actually running.
 *
 * ── CHARACTERS vs CAST, AND BUDGETING vs COSTUME WORKSPACE ──
 *
 * Two pairs below look like duplicates and are not:
 *
 *   `characters` (/characters) is the roster — measurements, costume editor,
 *   the sizes a person actually wears. `cast` (/cast) is mood tagging — a
 *   different concern that happens to also start from the same cast list.
 *   Two different pages, two different jobs, two nav items.
 *
 *   `budget` (Budgeting) and `costume` (Costume Workspace) both currently
 *   point at /costume: BudgetPanel is a section INSIDE CostumeWorkspace, not
 *   a page of its own. Kept as two nav entries anyway — "where do I go to see
 *   the money" and "where do I go to build a look" are different questions a
 *   costume director asks, even when today's answer to both is the same URL.
 *   If budget ever gets its own route, only this href changes.
 */
'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NavItem {
  key: string;
  icon: string;
  name: string;
  href?: string;
}

/**
 * ── WHICH DESTINATIONS CARRY `?script=` ──
 *
 * Picking a draft on one page and moving to another used to revert silently to
 * the newest: the choice lives in the URL and the nav dropped it. So a designer
 * who selected the 84-scene draft in Scene Studio and clicked Costume Workspace
 * was shown a different script, with nothing on screen saying it had changed.
 *
 * Only routes that READ the parameter are listed. Appending it everywhere would
 * hang a stale script id off `/projects` and `/embroidery`, which ignore it —
 * a URL that implies a selection the page is not honouring is the same class of
 * lie in a different place.
 *
 * This is the one list to add to when a new page learns to read `?script=`.
 * `/scene` is on it as of this change; it used to hold the draft in client
 * state only, which is why there was nothing to carry in the first place.
 */
const CARRIES_SCRIPT = new Set([
  'scene', 'costume', 'budget', 'cast', 'reports', 'breakdown', 'history',
]);

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'WORKSPACE',
    items: [
      { key: 'dashboard', icon: '▦', name: 'Dashboard' },
      { key: 'projects', icon: '▣', name: 'Productions', href: '/projects' },
      { key: 'scene', icon: '▧', name: 'Scene Studio', href: '/scene' },
      { key: 'content-studio', icon: '✨', name: 'Content Studio' },
      { key: 'characters', icon: '♙', name: 'Characters', href: '/characters' },
      { key: 'cast', icon: '🎭', name: 'Cast & Mood', href: '/cast' },
      /*
       * POINTS AT THE SPECS TAB, NOT THE CAST TAB.
       *
       * `/measurements` and `/measurements/specs` are two tabs of ONE section —
       * both render the same `Sizes & Measurements` heading, and the specs page
       * carries the crumb "Cast measurements · Garment specifications" back to
       * the other. So this is a choice of which tab you land on, not a rename.
       *
       * The specs tab is where the work is: garment specifications, the body
       * simulator, the actor projection and the fitting. It was reachable only
       * from one inline link on the cast tab and from nothing else, which made
       * the largest built surface in the product two clicks deep and
       * undiscoverable from the nav.
       *
       * The cast tab is now the one reached via the crumb. Both pages pass
       * `active="sizes"`, so the highlight is correct on either.
       */
      { key: 'sizes', icon: '📏', name: 'Sizes & Measurements', href: '/measurements/specs' },
    ],
  },
  {
    label: 'PRODUCTION',
    items: [
      { key: 'houses', icon: '▤', name: 'Production Houses' },
      { key: 'content', icon: '▥', name: 'Content Types' },
      /*
       * BUDGETING IS DISABLED, NOT POINTED AT /costume.
       *
       * It used to carry `href: '/costume'`, the same route as Costume
       * Workspace below — so clicking "Budgeting" landed on a page headed
       * "Costume Workspace". Two names for one place is a promise that there
       * are two places.
       *
       * The wardrobe estimate does live on /costume, but a budgeting surface
       * (rate cards, allocation, variance) is unbuilt. Unbuilt is a state this
       * sidebar already knows how to say, and saying it is more honest than a
       * link that silently redirects the reader's expectation.
       */
      { key: 'budget', icon: '₹', name: 'Budgeting' },
      { key: 'costume', icon: '🧵', name: 'Costume Workspace', href: '/costume' },
      // Enabled in the SAME commit that makes the route real — never before.
      { key: 'embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
      /*
       * THIS IS ONE OF THE SIX WORKSPACE TABS THE FILE HEADER SAYS WERE CUT —
       * on purpose, now undone on purpose. "Movie Merch" was vapourware in
       * the prototype: a customiser with no garment behind it, invented
       * prices, a stock-photo template grid. `/merchandise` is a real route
       * reusing real systems (composeOnGarment, COLOR_SWATCHES, Moodboard
       * references as print sources) — re-enabling it here, in the same
       * commit that makes the route real, is the same discipline Moodboards
       * and Embroidery Studio above it already follow.
       */
      { key: 'merchandise', icon: '👕', name: 'Movie Merch', href: '/merchandise' },
      { key: 'vendors', icon: '✂', name: 'Tailor Network' },
    ],
  },
  {
    label: 'INSPIRATION',
    items: [
      // Enabled in the SAME commit that makes the route real — never before.
      { key: 'moodboard', icon: '⌘', name: 'Moodboards', href: '/moodboards' },
      /*
       * Phase 9 (P3 from the workflow audit): the project-wide INDEX, not
       * the per-request detail page — that one is still reached only from a
       * reference's own detail panel, the same as a costume detail page is
       * reached from the costume list rather than the nav (see that page's
       * own header). Placed right after Moodboards: a request always
       * originates from a reference on this same list.
       */
      { key: 'design-requests', icon: '✎', name: 'Design Requests', href: '/design-requests' },
      { key: 'reports', icon: '▢', name: 'Summary', href: '/summary' },
      // Enabled in the SAME commit that makes the route real — never before.
      { key: 'breakdown', icon: '🖨', name: 'Breakdown Export', href: '/breakdown/print' },
      { key: 'history', icon: '⟲', name: 'Revision History', href: '/history' },
      { key: 'settings', icon: '⚙', name: 'Settings' },
    ],
  },
];

export function Sidebar({ active }: { active: string }): React.ReactElement {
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
    <aside className="nav" aria-label="Sections">
      <div className="nav__head">
        <div className="nav__wordmark">Costume<span>AI</span></div>
        <div className="nav__rule-row">
          <span className="nav__dash" />
          <span className="nav__version">ATELIER · V2.1</span>
        </div>
        <WorkspaceSwitcher active="designer" />
      </div>

      {/* Phase 46: an unlabeled `nav` nested inside the already-labeled
          `aside` above showed up in a real accessibility-tree snapshot as
          a bare "navigation" landmark — a screen reader's own landmark
          list would announce it with no way to tell it apart from any
          other unlabeled navigation region on the page. */}
      <nav className="nav__groups" aria-label="Designer sections">
        {GROUPS.map((group) => (
          <div key={group.label} className="nav__group">
            <div className="nav__group-label">
              {group.label}
              <span className="nav__group-rule" />
            </div>
            {group.items.map((item) => {
              const built = item.href !== undefined;
              if (!built) {
                return (
                  <div
                    key={item.key}
                    className="nav__item is-disabled"
                    aria-disabled="true"
                    data-testid={`nav-${item.key}`}
                    data-built="false"
                  >
                    <span className="nav__icon" aria-hidden="true">{item.icon}</span>
                    <span>{item.name}</span>
                    <span className="nav__soon">SOON</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={withScript(item.href as string, item.key)}
                  className={`nav__item${active === item.key ? ' is-active' : ''}`}
                  data-testid={`nav-${item.key}`}
                  data-built="true"
                >
                  <span className="nav__icon" aria-hidden="true">{item.icon}</span>
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        ))}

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
    </aside>
  );
}

export const NAV_ITEM_COUNT = GROUPS.reduce((n, g) => n + g.items.length, 0);
export const BUILT_ITEM_KEYS = GROUPS.flatMap((g) => g.items.filter((i) => i.href).map((i) => i.key));
