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
 * never a live link to nowhere. Since the prototype parity build (2026-11) every
 * item and every workspace is built; Content Studio is a script library and
 * reader that writes nothing with a model (D1 reversed the old refusal).
 *
 * ── WHY THERE IS NO NUMBER HERE ──
 *
 * There was one, and it went stale on every branch that enabled an item, in a
 * way git merges without a conflict. `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS` at
 * the foot of this file are the fact, derived from GROUPS; `reachability.spec`
 * checks them against the rendered DOM and the filesystem. Read those.
 *
 * ── A DISABLED ITEM ──
 *
 * Reduced opacity, cursor not-allowed, a mono SOON tag, `aria-disabled`, and no
 * href. A screen reader announces it as unavailable rather than as a
 * destination. It gains its href in the same commit that makes its route real.
 *
 * ── THE DESIGN'S GROUPS, AND WHY THIS REVERSES AN EARLIER REGROUPING ──
 *
 * The groups and labels are the approved design's (`preview17.html` 5223–5278):
 * WORKSPACE, PRODUCTION, INSPIRATION. They were regrouped once by the order of
 * the work (Script, Wardrobe, Budget & makers, Paperwork, Setup, Shop), and the
 * teacher's review of 2026-11 asked for the design's own. The repository owner
 * took that decision for the prototype parity build; see
 * docs/prototype-parity-build-log.md.
 *
 * Nothing that exists was dropped to get there. Pages the design never had —
 * Cast & Mood, Costume Workspace, Embroidery Studio, Design Requests, Summary,
 * Breakdown Export, Revision History — sit in a fourth group, STUDIO TOOLS, so
 * every route stays one click away. No group is folded, for the same reason.
 *
 * ── WORKSPACES ARE NOT SIDEBAR ITEMS ──
 *
 * The design puts six workspaces in a bar across the top of the page, not in
 * the sidebar: Designer, Students, Budget Calc, Graphic Designers, Movie Merch,
 * Marketplace. They are `WORKSPACES` below, rendered by `WorkspacesBar.tsx`,
 * and they are NOT counted in `NAV_ITEM_COUNT` — that number is the sidebar's.
 * A workspace route lights its bar item and no sidebar item.
 *
 * ── WHAT IS STILL NOT COPIED FROM THE DESIGN ──
 *
 *   1. Its invented counts (`Projects 12`, `Tailors 24`). The counts here come
 *      from `GET /v1/nav-counts`, and a failed read shows no badge, never a 0.
 *      A count shows only beside a BUILT item — a number beside a disabled one
 *      reads as real data behind a locked door.
 *   2. Its AI PIPELINE panel ("six steps, fully automated"). One step runs; the
 *      sidebar's PIPELINE box says which.
 *   3. Its "Online" dot on the profile. Nothing measures presence.
 *
 * ── CHARACTERS vs CAST ──
 *
 * `characters` (/characters) is the roster — measurements, costume editor.
 * `cast` (/cast) is mood tagging. Two pages, two jobs, two items.
 *
 * ── KEYS ARE IDENTITIES, NOT LABELS ──
 *
 * `reports` is the key of Summary (`/summary`) and has been since before the
 * design's Reports library existed; that library is `report-library`. Keys are
 * what pages pass to `PageShell` and what tests address (`nav-<key>`), so a
 * label change never renames one.
 */

interface NavItem {
  key: string;
  /** The old Unicode glyph. The sidebar draws `NavIcon` by `key` instead;
   *  this stays as data because the item list is also read where SVG is not. */
  icon: string;
  name: string;
  href?: string;
  /** Which `GET /v1/nav-counts` figure sits beside it. Shown only on a built item. */
  count?: NavCountKey;
}

/** The figures `GET /v1/nav-counts` returns. Mirrors `NavCounts` in apps/api. */
export interface NavCounts {
  projects: number;
  scripts: number;
  characters: number;
  houses: number;
  vendors: number;
  moodboards: number;
  members: number;
}
export type NavCountKey = keyof NavCounts;

interface NavGroup {
  label: string;
  /** Closed until the active item is inside it. No group uses it today. */
  collapsed?: boolean;
  items: NavItem[];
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

export const GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { key: 'dashboard', icon: '▦', name: 'Dashboard', href: '/dashboard' },
      { key: 'projects', icon: '▣', name: 'Projects', href: '/projects', count: 'projects' },
      { key: 'scene', icon: '▧', name: 'Scene Studio', href: '/scene' },
      { key: 'content-studio', icon: '▤', name: 'Content Studio', href: '/content-studio', count: 'scripts' },
      { key: 'characters', icon: '♙', name: 'Characters', href: '/characters' },
      { key: 'sizes', icon: '◹', name: 'Sizes & Measurements', href: '/measurements', count: 'characters' },
    ],
  },
  {
    label: 'Production',
    items: [
      { key: 'houses', icon: '▤', name: 'Production Houses', href: '/houses', count: 'houses' },
      { key: 'content', icon: '▥', name: 'Content Types', href: '/content' },
      { key: 'budget-overview', icon: '₹', name: 'Budgeting', href: '/budget/overview' },
      { key: 'vendors', icon: '✂', name: 'Tailor Network', href: '/vendors', count: 'vendors' },
    ],
  },
  {
    label: 'Inspiration',
    items: [
      { key: 'moodboard', icon: '⌘', name: 'Moodboards', href: '/moodboards', count: 'moodboards' },
      { key: 'report-library', icon: '▢', name: 'Reports', href: '/reports' },
      { key: 'settings', icon: '⚙', name: 'Settings', href: '/settings' },
    ],
  },
  {
    label: 'Studio tools',
    items: [
      { key: 'cast', icon: '◑', name: 'Cast & Mood', href: '/cast' },
      { key: 'costume', icon: '◫', name: 'Costume Workspace', href: '/costume' },
      { key: 'embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
      { key: 'design-requests', icon: '✎', name: 'Design Requests', href: '/design-requests' },
      { key: 'reports', icon: '▢', name: 'Summary', href: '/summary' },
      { key: 'breakdown', icon: '▩', name: 'Breakdown Export', href: '/breakdown/print' },
      { key: 'history', icon: '⟲', name: 'Revision History', href: '/history' },
    ],
  },
];

/**
 * The workspaces bar (design 5283–5291). Not sidebar items: see the header.
 * `prefix` is what makes an item current — the route and everything under it,
 * minus `except`, which belongs to a sidebar item instead.
 */
export interface Workspace extends NavItem {
  prefix: string;
  except?: string[];
}
export const WORKSPACES: Workspace[] = [
  { key: 'designer', icon: '◇', name: 'Designer', href: '/designer', prefix: '/designer' },
  { key: 'students', icon: '◎', name: 'Students', href: '/students', prefix: '/students' },
  { key: 'budget', icon: '₹', name: 'Budget Calc', href: '/budget', prefix: '/budget', except: ['/budget/overview'] },
  { key: 'graphic-designers', icon: '✎', name: 'Graphic Designers', href: '/graphic-designers', prefix: '/graphic-designers' },
  { key: 'merchandise', icon: '◫', name: 'Movie Merch', href: '/merchandise', prefix: '/merchandise' },
  { key: 'marketplace', icon: '◇', name: 'Marketplace', href: '/marketplace', prefix: '/marketplace' },
];

/** The workspace a path belongs to, or undefined on every other page. */
export function workspaceFor(pathname: string): Workspace | undefined {
  return WORKSPACES.find((w) => (
    (pathname === w.prefix || pathname.startsWith(`${w.prefix}/`))
    && !(w.except ?? []).some((e) => pathname === e || pathname.startsWith(`${e}/`))
  ));
}

/** The sidebar's items. Workspaces are not counted here. */
export const NAV_ITEM_COUNT = GROUPS.reduce((n, g) => n + g.items.length, 0);
export const BUILT_ITEM_KEYS = GROUPS.flatMap((g) => g.items.filter((i) => i.href).map((i) => i.key));
/** The workspaces that have a route. Checked against the filesystem like the sidebar's. */
export const BUILT_WORKSPACE_KEYS = WORKSPACES.filter((w) => w.href).map((w) => w.key);

/** Every destination, sidebar and workspaces, flat, for lookups by key — the
 *  breadcrumb, the next-step link and the command palette read this. */
export const NAV_ITEMS: readonly NavItem[] = [...GROUPS.flatMap((g) => g.items), ...WORKSPACES];

export function navItem(key: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.key === key);
}

/**
 * THE MAIN PATH, in the order a production is worked. Each page on it ends
 * with a "Next step →" link to the one after. Keyed by nav key, so a page
 * finds its successor by identity, never by where it sits in the sidebar.
 */
export const MAIN_PATH = [
  'scene', 'characters', 'sizes', 'costume', 'budget', 'vendors', 'breakdown',
] as const;

export function nextOnPath(key: string): NavItem | undefined {
  const at = (MAIN_PATH as readonly string[]).indexOf(key);
  if (at < 0) return undefined;
  const next = MAIN_PATH[at + 1];
  return next === undefined ? undefined : navItem(next);
}
