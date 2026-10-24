/**
 * THE NAVIGATION INVENTORY — data, with no React in it.
 *
 * ── WHY THIS IS NOT IN Sidebar.tsx ──
 *
 * `reachability.spec.ts` asserts `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS`
 * against the rendered DOM and the filesystem, which means a Playwright spec
 * has to be able to IMPORT them. It cannot import them from the component:
 * `Sidebar.tsx` imports `next/link`, and Playwright's loader fails to resolve
 * it —
 *
 *     Cannot find module '.../node_modules/next/link' imported from
 *     .../components/Sidebar.tsx
 *
 * The test arrived on a branch that had never been run, so this surfaced the
 * first time it executed. The repo already had the answer: specs import from
 * `lib/`, never from `components/` — `scene-studio.spec.ts` reaches
 * `devLoginMisconfigured` in `lib/dev-login.ts` for exactly this reason.
 *
 * So the inventory lives here and the rendering stays there. Moving it is what
 * makes the counts assertable; the alternatives were an unrunnable test, or a
 * second copy of the item list in the spec — and a second copy is the defect
 * the derived counts exist to remove.
 *
 * CARRIES_SCRIPT and GROUPS are exported for `Sidebar.tsx` alone. Nothing else
 * should read them: which routes are built is `BUILT_ITEM_KEYS`.
 */

/**
 * Navigation. The item list below is the inventory; this comment deliberately
 * does not count it. Unbuilt items stay visible but disabled — never hidden,
 * never a live link to nowhere.
 *
 * ── WHY THERE IS NO NUMBER HERE ──
 *
 * There was one, and it was wrong on main before any of this: it read
 * "sixteen items visible, nine of them real" against an actual eighteen and
 * ten, having missed Embroidery Studio and Breakdown Export being switched on.
 * Then four branches each enabled one item and three of them corrected the
 * figure — to a value true only on their own branch. They disagreed at merge
 * time, and every one of them was already stale.
 *
 * AND THE WORST CASE IS NOT THE CONFLICT. Two edits on the same line collide
 * and somebody looks at them. Two edits on DIFFERENT lines — one nudging the
 * total, one nudging how many are real — merge with no conflict at all, into a
 * pair of numbers that is wrong regardless of which side "wins".
 *
 * A shared number every contributor has to edit is a merge conflict waiting to
 * happen, and it is usually a proxy for a fact that can be asserted directly.
 * `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS` at the foot of this file are that
 * fact, derived from GROUPS on every render. Read those, never this comment,
 * for how many items there are or which are built — and
 * `reachability.spec.ts` checks them against the rendered DOM and the
 * filesystem, so prose cannot go stale if it makes no claim.
 *
 * Keeping the unbuilt ones visible is deliberate: a costume director seeing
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
 *      roadmap; thirteen read as vapourware.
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
export const CARRIES_SCRIPT = new Set([
  'scene', 'costume', 'budget', 'cast', 'reports', 'breakdown', 'history',
  'dashboard',
]);

export const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'WORKSPACE',
    items: [
      // Enabled in the SAME commit that makes the route real — never before.
      // It was the one permanently-disabled item at the top of the nav: the
      // obvious version of this page prints §3's three falsehoods, so the
      // route had to refuse them before the link could exist.
      { key: 'dashboard', icon: '▦', name: 'Dashboard', href: '/dashboard' },
      { key: 'projects', icon: '▣', name: 'Productions', href: '/projects' },
      { key: 'scene', icon: '▧', name: 'Scene Studio', href: '/scene' },
      { key: 'content-studio', icon: '❉', name: 'Content Studio' },
      { key: 'characters', icon: '♙', name: 'Characters', href: '/characters' },
      { key: 'cast', icon: '◑', name: 'Cast & Mood', href: '/cast' },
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
      { key: 'sizes', icon: '◹', name: 'Sizes & Measurements', href: '/measurements/specs' },
    ],
  },
  {
    label: 'PRODUCTION',
    items: [
      // Enabled in the SAME commit that makes the route real — never before.
      { key: 'houses', icon: '▤', name: 'Production Houses', href: '/houses' },
      /*
       * CONTENT TYPES STAYS DARK, AND NOT BECAUSE IT IS UNFINISHED.
       *
       * A content type is a VOCABULARY — five fixed words — not an entity
       * somebody keeps a list of. When 0074 was written, NOTHING in apps/api
       * or apps/web read or wrote `projects.format` or `projects.genre`; the
       * only write anywhere was the dev seed, hardcoded. So a `/content` route
       * would render five constants with no production attached to any of
       * them, which is README rule 3 — a placeholder that looks like data —
       * and the same mistake `/budget` was disabled for in September.
       *
       * The vocabulary is real and is built: `content_types` in 0074, read by
       * the picker on `/projects`, which is where a production says what it
       * is. That is a SECTION, and a section does not get a nav item.
       *
       * This item becomes a route the day Content Types has something only it
       * can say — a list of productions grouped by type, say, once more than
       * one production can exist.
       */
      { key: 'content', icon: '▥', name: 'Content Types', href: '/content' },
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
       *
       * ── ENABLED 2026-09-30, AND WHAT CHANGED ──
       *
       * `/budget` is now its OWN route, not /costume under a second name. What
       * made that legitimate is that invoiced actuals exist (migration 0071):
       * variance — estimate against what a supplier billed — is not on
       * /costume and cannot be, because that page is one costume at a time.
       *
       * Enabled in the SAME commit that makes the route real, never before.
       */
      { key: 'budget', icon: '₹', name: 'Budgeting', href: '/budget' },
      { key: 'costume', icon: '◫', name: 'Costume Workspace', href: '/costume' },
      // Enabled in the SAME commit that makes the route real — never before.
      { key: 'embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
      /*
       * ENABLED WITH THE ROUTE, NEVER BEFORE.
       *
       * The design called this "Verified tailors for the scene". There is no
       * verification mechanism and nobody to do any verifying, so what is built
       * is a directory a production keeps itself: who it works with, and which
       * costumes each of them is making. The word "verified" appears nowhere.
       */
      { key: 'vendors', icon: '✂', name: 'Tailor Network', href: '/vendors' },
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
      { key: 'breakdown', icon: '▩', name: 'Breakdown Export', href: '/breakdown/print' },
      { key: 'history', icon: '⟲', name: 'Revision History', href: '/history' },
      /*
       * ENABLED WITH THE ROUTE, NEVER BEFORE.
       *
       * The only item the prototype never designed — its link fires
       * notify('Settings opened'). So the page was designed rather than
       * implemented, by enumerating what configuration actually exists. Two
       * candidates were refused and are absent rather than disabled: a global
       * cm/in toggle, because preferred_unit is a per-character display
       * preference, and a spend ceiling, because no such column exists.
       */
      { key: 'settings', icon: '⚙', name: 'Settings', href: '/settings' },
    ],
  },
  /*
   * ── COMMERCE, AND WHY IT IS A FOURTH GROUP ──
   *
   * Everything in the three groups above is about MAKING one production's
   * costumes: reading the script, deriving the wardrobe, measuring the cast,
   * pricing it, finding who sews it. Merchandise and a marketplace are
   * neither pre-production work nor inspiration — they are what happens
   * BESIDE a production, selling outward. Filing them under PRODUCTION would
   * put a storefront in the middle of the breakdown pipeline, and under
   * INSPIRATION would call a shop a reference.
   *
   * Their own group also makes the honest thing legible: both items are
   * disabled, so the group reads as a stated direction rather than two dead
   * links scattered among working ones.
   *
   * ── AND THIS REVERSES A DECISION RECORDED ABOVE ──
   *
   * Departure 2 in this file's own header cut six workspace tabs, Marketplace
   * and Movie Merch among them, on the reasoning that "seven disabled items
   * read as a roadmap; thirteen read as vapourware". That was a judgement
   * about how many unbuilt items a reader tolerates, not a finding about
   * these two screens.
   *
   * techcodie owns the sidebar and has asked for these two specifically. So
   * they come back and the other four do not: Students, Graphic Designers,
   * Budget Calc and Designer Home were not asked for, and the vapourware
   * concern still applies to them. Two disabled items is a direction; six
   * again would be the thing that reasoning was written against.
   *
   * BOTH WERE DISABLED ON PURPOSE, not pending: neither had a table behind it,
   * and the prototype's prices (₹349 to ₹24,500) are invented. An item becomes
   * a link in the commit that makes its route real, never before.
   *
   * ── MOVIE MERCH IS NOW A ROUTE ──
   *
   * `/merchandise` arrived with the moodboards branch (0080–0084: products,
   * print sources and bundles, reusing the garment compositor and moodboard
   * references as print sources), so it is enabled here in the merge that
   * brought the route. Its key is `merchandise`, the one its pages pass as
   * `active`. Marketplace still has no listings, sellers or payments, and
   * stays dark.
   */
  {
    label: 'COMMERCE',
    items: [
      { key: 'merchandise', icon: '◫', name: 'Movie Merch', href: '/merchandise' },
      { key: 'marketplace', icon: '◇', name: 'Marketplace' },
    ],
  },
];

export const NAV_ITEM_COUNT = GROUPS.reduce((n, g) => n + g.items.length, 0);
export const BUILT_ITEM_KEYS = GROUPS.flatMap((g) => g.items.filter((i) => i.href).map((i) => i.key));
