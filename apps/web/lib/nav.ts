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
 * There was one, and it went stale on every branch that enabled an item, in a
 * way git merges without a conflict. `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS` at
 * the foot of this file are the fact, derived from GROUPS; `reachability.spec`
 * checks them against the rendered DOM and the filesystem. Read those.
 *
 * ── A DISABLED ITEM ──
 *
 * Reduced opacity, cursor not-allowed, a SOON tag, `aria-disabled`, and no
 * href. A screen reader announces it as unavailable rather than as a
 * destination. It gains its href in the same commit that makes its route real.
 *
 * ── THE DESIGN'S GROUPS: preview36 ──
 *
 * The sidebar is the approved design's, for the costume designer, as
 * `preview36.html` draws it once every layer has run (layers 26, 30, 31 and
 * 34 regroup it): MY SPACE, DESIGN STUDIO / CREATE, OPERATIONS, RESOURCES,
 * INSPIRATION — item for item, in its order and with its labels, "3D design &
 * styling" included: the try-on turns its figure to front, side and back, and
 * the page says it is drawn from three sides (the user overruled D45's label,
 * 23–24 November 2026: preview36 is the specification). Dashboard left the designer's
 * menu in layer 26; `/dashboard` lights Designer House. Every other role's
 * sidebar is preview36's list for that role, in lib/role-nav.ts.
 *
 * ── THE MENU BAR CARRIES THE REST ──
 *
 * The design's Menu bar across the top of every page (`DESIGNER_MENU` below,
 * drawn by `MenuBar.tsx`) is, for a designer, preview36's rendered bar: My
 * Library and Design Studio as dropdowns, Merchandise, Community, the research
 * pill, Marketplace, Shop, Freelance gigs and the proposal pill. preview36
 * lists some pages in BOTH places — the Design Studio dropdown repeats the
 * sidebar's Design Studio group, and Merchandise is in both. Pages that left
 * the sidebar for a tab — Cast & Mood under Characters, Costume Workspace under
 * Scene Studio, Summary and Revision History under Reports, the budget plan
 * under Budgeting, Embroidery Studio under Design & styling, Design Requests
 * under Mood board — are named in their parent's `also`, so the parent stays
 * current while you are on them.
 *
 * EVERY ROUTE MARKS EXACTLY ONE ITEM CURRENT, in the sidebar or in the Menu
 * bar, never both. Where a page is in both, the sidebar's item is the one
 * marked, and its Menu bar entry is not. `navigation.spec` walks the routes
 * and checks it.
 *
 * ── WHAT IS STILL NOT COPIED FROM THE DESIGN ──
 *
 *   1. Its invented counts (`Projects 12`, `Tailors 24`). The counts here come
 *      from `GET /v1/nav-counts`, and a failed read shows no badge, never a 0.
 *      A count shows only beside a BUILT item — a number beside a disabled one
 *      reads as real data behind a locked door.
 *   2. Its AI PIPELINE panel ("six steps, fully automated").
 *   3. Its "Online" dot on the profile. Nothing measures presence.
 *
 * ── KEYS ARE IDENTITIES, NOT LABELS ──
 *
 * `reports` is the key of Summary (`/summary`) and has been since before the
 * design's Reports library existed; that library is `report-library`. Keys are
 * what pages pass to `PageShell` and what tests address (`nav-<key>`), so a
 * label change never renames one. `designer` is Designer House: the label
 * changed from "Designer Home", the key did not.
 */

export interface NavItem {
  key: string;
  /** The old Unicode glyph. The sidebar draws `NavIcon` by `key` instead;
   *  this stays as data because the item list is also read where SVG is not. */
  icon: string;
  name: string;
  href?: string;
  /** Which `GET /v1/nav-counts` figure sits beside it. Shown only on a built item. */
  count?: NavCountKey;
  /** Page keys that are this item's tabs: the item is current on them too. */
  also?: readonly string[];
}

/** The figures `GET /v1/nav-counts` returns. Mirrors `NavCounts` in apps/api. */
export interface NavCounts {
  projects: number;
  scripts: number;
  /** Every character row of the production, an earlier reading's names included. */
  characters: number;
  /** Every one but a name only an earlier reading printed: the count of people (apps/api/src/cast/in-script.ts). */
  charactersCurrent: number;
  houses: number;
  vendors: number;
  moodboards: number;
  members: number;
  /** Tailor requests in this production not yet done (Update 3, Prompt 3b). */
  tailorRequestsOpen: number;
}
export type NavCountKey = keyof NavCounts;

export interface NavGroup {
  label: string;
  /**
   * The group's identity in `data-nav-folds` and its test ids, when it must
   * not follow the label: "Design Studio / Create" is still `design-studio`,
   * so a fold kept in a browser and every test that names the group survive
   * the label. Absent, the slug is derived from the label.
   */
  slug?: string;
  /** Closed until the active item is inside it. No group uses it today. */
  collapsed?: boolean;
  items: NavItem[];
}

/** The slug a group is known by in `data-nav-folds` and in its test ids. */
export function groupSlug(group: Pick<NavGroup, 'label' | 'slug'>): string {
  return group.slug ?? group.label.toLowerCase().replace(/[^a-z]+/g, '-');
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
 */
export const CARRIES_SCRIPT = new Set([
  'scene', 'costume', 'budget', 'cast', 'reports', 'breakdown', 'history',
  'dashboard',
]);

export const GROUPS: NavGroup[] = [
  {
    label: 'My Space',
    items: [
      { key: 'designer', icon: '⌂', name: 'Designer House', href: '/designer', also: ['designer-research', 'dashboard', 'designer-projects', 'designer-hierarchy'] },
      { key: 'tailor-requests', icon: '✂', name: 'Tailor Requests', href: '/tailor-requests', count: 'tailorRequestsOpen' },
      /* preview36 (18219–18221): Video transcription third in My Space, after Tailor Requests.
         Saved for the team (Update 5, Prompt 5); transcribing automatically is not connected (D13). */
      { key: 'transcription', icon: '▶', name: 'Video transcription', href: '/transcription' },
      { key: 'projects', icon: '▣', name: 'Projects', href: '/projects', count: 'projects', also: ['project', 'project-setup'] },
      { key: 'scene', icon: '▧', name: 'Scene Studio', href: '/scene', also: ['costume'] },
      { key: 'characters', icon: '♙', name: 'Characters', href: '/characters', also: ['cast'] },
      { key: 'sizes', icon: '◹', name: 'Sizes & Measurements', href: '/measurements', count: 'charactersCurrent' },
      /* preview36's Size Universe, right after Sizes & Measurements for every role (D21; Update 5, Prompt 13f). */
      { key: 'size-universe', icon: '◎', name: 'Size Universe', href: '/size-universe' },
      /* preview36 layer 29: groups, messages and picture approvals — on the server, reaching people (Update 5, Prompt 7). */
      { key: 'discussion', icon: '✉', name: 'Discussion room', href: '/discussion' },
      { key: 'budget-overview', icon: '₹', name: 'Budgeting', href: '/budget/overview', also: ['budget'] },
    ],
  },
  {
    /* preview36's label, exactly (layer 34). The slug stays `design-studio`,
       so a fold a browser kept and the group's test ids survive the label. */
    label: 'Design Studio / Create',
    slug: 'design-studio',
    items: [
      { key: 'content-studio', icon: '▤', name: 'My Canvas', href: '/content-studio', count: 'scripts' },
      { key: 'merchandise', icon: '◫', name: 'Movie Merchandise', href: '/merchandise' },
      /* Design Requests is a tab of Mood board: every request is made from a
         mood-board picture, which is its reference (navigation as preview36). */
      { key: 'moodboard', icon: '⌘', name: 'Mood board', href: '/moodboards', count: 'moodboards', also: ['design-requests'] },
      /* preview36's label, the teacher's name for the board page. It shows
         every production's boards side by side; it does not sync with Pinterest. */
      { key: 'dh-moodboards', icon: '⌘', name: 'Pinterest mood board', href: '/designer/moodboards' },
      { key: 'dh-made-to-measure', icon: '◹', name: 'Made to measure', href: '/designer/made-to-measure' },
      /* preview36's label. The try-on turns its figure to front, side and back,
         and the page says it is drawn from three sides — not a 3D render.
         Embroidery Studio is its tab: it puts embroidery on a costume. */
      { key: 'dh-styling', icon: '✎', name: 'Design customizations and styling', href: '/designer/styling', also: ['embroidery'] },
      { key: 'dh-tech-packs', icon: '▣', name: 'Tech pack creator', href: '/designer/tech-packs' },
      { key: 'dh-measurements', icon: '◹', name: 'Measurements library', href: '/designer/measurements' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { key: 'billing', icon: '₹', name: 'Billing', href: '/designer/billing' },
      { key: 'couriers', icon: '⇄', name: 'Courier Partners', href: '/designer/couriers' },
      { key: 'inventory', icon: '▤', name: 'Inventory', href: '/designer/inventory' },
      { key: 'patterns', icon: '✂', name: 'Patterns', href: '/designer/patterns' },
      { key: 'report-library', icon: '▢', name: 'Reports', href: '/reports', also: ['reports', 'history', 'breakdown'] },
    ],
  },
  {
    label: 'Resources',
    items: [
      { key: 'houses', icon: '▤', name: 'Production House Directory', href: '/houses', count: 'houses' },
      { key: 'vendors', icon: '✂', name: 'Tailor Network', href: '/vendors', count: 'vendors' },
      /* The Library (every folder of what you save, `/library`) opens from the
         care strip's 📁 Library pill, where preview36 draws it (#utilBar); it
         lights Articles & knowledge, the knowledge it holds. */
      { key: 'dh-articles', icon: '▤', name: 'Articles & knowledge', href: '/designer/articles', also: ['my-library'] },
      { key: 'dh-clients', icon: '▣', name: 'Clients', href: '/designer/clients' },
      { key: 'dh-vendors', icon: '▤', name: 'Vendors', href: '/designer/vendors' },
      /* preview36: the Image workspace, last in Resources as the design adds it.
         Briefs are saved for the team (Update 5, Prompt 5); generating is not connected (D13). */
      { key: 'image-workspace', icon: '▨', name: 'Image workspace', href: '/image-workspace' },
    ],
  },
  {
    label: 'Inspiration',
    items: [
      { key: 'content', icon: '▥', name: 'Content Types', href: '/content' },
      { key: 'settings', icon: '⚙', name: 'Settings', href: '/settings' },
    ],
  },
];

/**
 * THE PORTALS (preview36 `ph-portal`, `cast-portal` and the reviewer's view;
 * the cast's own space) — Update 5, Prompt 8. Items of the roles' own
 * sidebars (lib/role-nav.ts), at the top of My Space where preview36 puts
 * them; never a designer's, whose sidebar is GROUPS and whose item count
 * `reachability.spec` reads from NAV_ITEM_COUNT.
 *
 * Named as preview36 names them for those roles. The house's portal keeps its
 * full name here, where the command palette lists it for everyone; the
 * production house's own sidebar calls it "Productions", as preview36 does.
 */
export const PORTAL_GROUP: NavGroup = {
  label: 'Your portal',
  items: [
    { key: 'portal-house', icon: '▤', name: 'Production house portal', href: '/portal/house' },
    { key: 'portal-cast', icon: '♙', name: 'My Projects', href: '/portal/cast' },
    { key: 'portal-reviews', icon: '✓', name: 'Look Reviews', href: '/portal/reviews', also: ['portal-looks'] },
    { key: 'me-gallery', icon: '▨', name: 'My Gallery', href: '/me/gallery' },
    { key: 'me-measurements', icon: '◹', name: 'My Measurements', href: '/me/measurements' },
    { key: 'me-moodboards', icon: '⌘', name: 'My Moodboards', href: '/me/moodboards' },
  ],
};

/**
 * A TAILOR'S WORKSHOP (preview36 `ROLE_NAV.tailor`, design 17045, and the base
 * markup's Workshop group, 6783–6788) — preview36 completion, D34. Items of a
 * tailor's own sidebar only (lib/role-nav.ts): "Tailor Desk" first in My
 * Space, and the Workshop group's Clientele · My Gallery · Vendors · Proposals
 * · Team, as preview36 draws them. Each opens the desk the account keeps
 * through /tailor/open, which hands it to the desk's own frame at /tailor; the
 * desk itself has these same sections in its rail.
 */
export const WORKSHOP_GROUP: NavGroup = {
  label: 'Workshop',
  items: [
    { key: 'tailor-desk', icon: '✂', name: 'Tailor Desk', href: '/tailor/open' },
    { key: 'desk-clientele', icon: '◎', name: 'Clientele', href: '/tailor/open?next=%2Ftailor%2Fclientele' },
    { key: 'desk-gallery', icon: '▨', name: 'My Gallery', href: '/tailor/open?next=%2Ftailor%2Fgallery' },
    { key: 'desk-vendors', icon: '▤', name: 'Vendors', href: '/tailor/open?next=%2Ftailor%2Fvendors' },
    { key: 'desk-proposals', icon: '▥', name: 'Proposals', href: '/tailor/open?next=%2Ftailor%2Fproposals' },
    { key: 'desk-team', icon: '♙', name: 'Team', href: '/tailor/open?next=%2Ftailor%2Fteam' },
  ],
};

/**
 * THE OTHER ROLES' OWN ITEMS (navigation as preview36, 23 November 2026):
 * preview36's `role-home` for a freelancer and crew, and a student's Learn,
 * Library and My work groups. Each opens a page that already exists — the
 * Students workspace's own pages for a student. Read by lib/role-nav.ts
 * only, never drawn for a designer, and kept out of NAV_ITEMS so the command
 * palette (which every role shares) does not offer a second "Community" or
 * "Patterns".
 *
 * Keys are the pages' own: a Students page passes its `student-*` key to
 * PageShell, so the page and the student's sidebar name it alike.
 */
export const ROLE_ITEMS: readonly NavItem[] = [
  /* `/home` passes the key `roles` (as `/account` does), so Home is current there. */
  { key: 'role-home', icon: '⌂', name: 'Home', href: '/home', also: ['roles'] },
  /* The student's home. The workspace's old landing (Start here) and Instructor Feedback live under it. */
  { key: 'student-assignments', icon: '▤', name: 'Assignments', href: '/students/assignments', also: ['students', 'student-feedback'] },
  { key: 'student-budgeting', icon: '₹', name: 'Budgeting', href: '/students/budgeting' },
  { key: 'student-patterns', icon: '▦', name: 'Patterns', href: '/students/patterns' },
  { key: 'student-prints', icon: '▦', name: 'Prints', href: '/students/prints' },
  /* preview36 says "Styling AI". The page is the student's own styles, with
     era and region; no model makes anything there, so the label claims none. */
  { key: 'student-styles', icon: '▦', name: 'Styles', href: '/students/styles' },
  { key: 'student-closet', icon: '▦', name: 'Closet', href: '/students/closet' },
  /* The student's own study boards (0085), where an assignment's board is kept. */
  { key: 'student-moodboards', icon: '⌘', name: 'Moodboard', href: '/students/moodboards' },
  /* preview36's "Scene Studio" for a student: the one Scene Studio, in the student's studio. */
  { key: 'student-scene', icon: '▧', name: 'Scene Studio', href: '/scene', also: ['scene', 'costume'] },
];

/**
 * EVERY STUDENTS PAGE BY ITS KEY, with the name it is called by — the
 * breadcrumb's last step and the helper's page name. A student reaches each
 * through preview36's one sidebar and Menu bar (the students section as
 * preview36 draws it, 23–24 November 2026); the pages beyond those lists
 * light the item they belong to (Instructor Feedback lights Assignments).
 */
const STUDENT_PAGE_NAMES: Readonly<Record<string, string>> = {
  students: 'Start here',
  'student-assignments': 'Assignments',
  'student-feedback': 'Instructor Feedback',
  'student-community': 'Community',
  'student-chat': 'Chat',
  'student-laws': 'Fashion Laws',
  'student-budgeting': 'Budgeting',
  'student-patterns': 'Patterns',
  'student-prints': 'Prints',
  'student-styles': 'Styles',
  'student-closet': 'Closet',
  'student-library': 'Library',
  'student-glossary': 'Glossary',
  'student-moodboards': 'Moodboard',
};

export function studentPageName(key: string): string | undefined {
  return STUDENT_PAGE_NAMES[key];
}

/**
 * THE MENU BAR (preview36 markup 6856; layers 31, 33, 34 and 35 reshape it),
 * as the rendered preview draws it for each role once every layer has run.
 * Each entry's `key` is the page key that page passes to `PageShell`.
 * preview35 removed the People dropdown: Clients and Vendors are in the
 * sidebar's Resources group.
 *
 * The dropdowns hold exactly preview36's entries (its `#tnSub` row, layer 30):
 * My Library — Closet, Brands, E-Commerce, Articles, Glossary; Design Studio
 * — Pinterest Moodboard, Made to Measure, Measurements Library, Design &
 * Styling, Tech Pack Creator — preview36's labels, "3D Design & Styling" too, as
 * in the sidebar. What the Menu bar carried beyond
 * preview36 lives inside the page it belongs to: the Library (All folders) is
 * the care strip's 📁 Library pill, Embroidery Studio a tab of Design &
 * styling, Design Requests a tab of Mood board.
 *
 * Test ids: a dropdown is `menu-<key>`, and the Design Studio dropdown keeps
 * `menu-create` from when it was called Create; a Designer House entry keeps
 * the `designer-entry-<rail key>` it had on the rail it replaced, because it
 * does that job now; a link keeps the `workspace-<key>` it had on the
 * Workspaces bar it replaced. `nav-` stays reserved for sidebar items, which
 * `reachability.spec` counts.
 */
export interface MenuEntry { key: string; name: string; href: string; icon: string; testid: string }
export interface MenuDropdown { key: string; name: string; icon: string; entries: MenuEntry[] }
export interface MenuLink { key: string; name: string; href: string; icon: string; testid: string; prefix: string }

const LIBRARY_ENTRIES: Record<'closet' | 'brands' | 'shops' | 'articles' | 'glossary', MenuEntry> = {
  closet: { key: 'dh-closet', name: 'Closet', href: '/designer/closet', icon: '◫', testid: 'designer-entry-closet' },
  brands: { key: 'dh-brands', name: 'Brands', href: '/designer/brands', icon: '◇', testid: 'designer-entry-brands' },
  shops: { key: 'dh-shops', name: 'E-Commerce', href: '/designer/shops', icon: '▢', testid: 'designer-entry-shops' },
  articles: { key: 'dh-articles', name: 'Articles', href: '/designer/articles', icon: '▤', testid: 'designer-entry-articles' },
  glossary: { key: 'dh-glossary', name: 'Glossary', href: '/designer/articles?tab=glossary', icon: '¶', testid: 'menu-entry-glossary' },
};

export const MENU_DROPDOWNS: MenuDropdown[] = [
  {
    key: 'library', name: 'My Library', icon: '▥',
    entries: [LIBRARY_ENTRIES.closet, LIBRARY_ENTRIES.brands, LIBRARY_ENTRIES.shops, LIBRARY_ENTRIES.articles, LIBRARY_ENTRIES.glossary],
  },
  {
    key: 'create', name: 'Design Studio', icon: '✎',
    entries: [
      /* preview36's "Pinterest Moodboard" (the sidebar's "Pinterest board"): every production's boards. */
      { key: 'dh-moodboards', name: 'Pinterest mood board', href: '/designer/moodboards', icon: '⌘', testid: 'designer-entry-moodboards' },
      { key: 'dh-made-to-measure', name: 'Made to Measure', href: '/designer/made-to-measure', icon: '◹', testid: 'designer-entry-made-to-measure' },
      { key: 'dh-measurements', name: 'Measurements Library', href: '/designer/measurements', icon: '◹', testid: 'designer-entry-measurements' },
      /* preview36's "3D Design & Styling": the figure is drawn from three sides. */
      { key: 'dh-styling', name: 'Design customizations and styling', href: '/designer/styling', icon: '✎', testid: 'designer-entry-styling' },
      { key: 'dh-tech-packs', name: 'Tech Pack Creator', href: '/designer/tech-packs', icon: '▣', testid: 'designer-entry-tech-packs' },
    ],
  },
  /*
   * CONTENT STUDIO — the teacher's own main-menu tab (25 November 2026), for
   * working with scripts, to be built out step by step from his designs. Its
   * entries open the pages that do the work today: Scene Generation is Scene
   * Studio, where an uploaded script is split into its scenes by the parser;
   * Existing Scripts is every saved script (My Canvas). Their keys are their
   * own, not those pages' keys, so a page stays lit in one place — its sidebar
   * item — and the tab never claims a page it does not hold.
   */
  {
    key: 'content', name: 'Content Studio', icon: '▤',
    entries: [
      { key: 'cs-scene-generation', name: 'Scene Generation', href: '/scene', icon: '▦', testid: 'menu-entry-scene-generation' },
      { key: 'cs-existing-scripts', name: 'Existing Scripts', href: '/content-studio', icon: '¶', testid: 'menu-entry-existing-scripts' },
    ],
  },
];

/** A student's My Library (preview36, design 6884 as its layers leave it): Articles, Glossary, Brands. */
export const STUDENT_LIBRARY: MenuDropdown = {
  key: 'library', name: 'My Library', icon: '▥',
  entries: [LIBRARY_ENTRIES.articles, LIBRARY_ENTRIES.glossary, LIBRARY_ENTRIES.brands],
};

export const MENU_LINKS: MenuLink[] = [
  { key: 'merchandise', name: 'Movie Merchandise', href: '/merchandise', icon: '◫', testid: 'workspace-merchandise', prefix: '/merchandise' },
  /* preview35 renames Freelancers "Community": portfolios, hiring and messages. */
  { key: 'graphic-designers', name: 'Community', href: '/graphic-designers', icon: '✎', testid: 'workspace-graphic-designers', prefix: '/graphic-designers' },
  { key: 'marketplace', name: 'Marketplace', href: '/marketplace', icon: '◇', testid: 'workspace-marketplace', prefix: '/marketplace' },
  /* preview36 layers 29 and 36: the Shop — your workshops' catalogue pieces, ordered as purchase orders. */
  { key: 'shop', name: 'Shop', href: '/shop', icon: '▣', testid: 'workspace-shop', prefix: '/shop' },
  /* preview36 layers 34–36: Freelance gigs, shared through the server (`/v1/leads`) since Update 5. */
  { key: 'gigs', name: 'Freelance gigs', href: '/gigs', icon: '✦', testid: 'workspace-gigs', prefix: '/gigs' },
];

/**
 * A TAILOR'S AND A STUDENT'S OWN LINKS (preview36: `.tn-tl`, design 6051–6053
 * and 16125; `.tn-st`, 5898–5899 and 6884). A tailor's bar is Articles ·
 * Glossary · Notepad; a student's is Assignments · Community · Chat · Fashion
 * Laws. Each opens a page that exists: Articles & knowledge and its glossary,
 * the desk's Notepad through /tailor/open, the Students workspace's pages.
 * Keyed by the page each opens, so it is marked current there.
 */
export const ROLE_MENU_LINKS: Record<'articles' | 'glossary' | 'notepad' | 'assignments' | 'community' | 'chat' | 'laws', MenuLink> = {
  articles: { key: 'dh-articles', name: 'Articles', href: '/designer/articles', icon: '▤', testid: 'workspace-articles', prefix: '/designer/articles' },
  glossary: { key: 'dh-glossary', name: 'Glossary', href: '/designer/articles?tab=glossary', icon: '¶', testid: 'workspace-glossary', prefix: '/designer/articles' },
  notepad: { key: 'desk-notes', name: 'Notepad', href: '/tailor/open?next=%2Ftailor%2Fnotes', icon: '✎', testid: 'workspace-notepad', prefix: '/tailor/open' },
  assignments: { key: 'student-assignments', name: 'Assignments', href: '/students/assignments', icon: '▤', testid: 'workspace-assignments', prefix: '/students/assignments' },
  community: { key: 'student-community', name: 'Community', href: '/students/community', icon: '◎', testid: 'workspace-student-community', prefix: '/students/community' },
  chat: { key: 'student-chat', name: 'Chat', href: '/students/chat', icon: '◎', testid: 'workspace-chat', prefix: '/students/chat' },
  laws: { key: 'student-laws', name: 'Fashion Laws', href: '/students/laws', icon: '§', testid: 'workspace-laws', prefix: '/students/laws' },
};

/**
 * THE MENU BAR'S CENTRE (preview36 layer 31, `crBtn`): the gradient pill
 * "✦ Costume AI Research ▾". It opens the research panel UNDER the menu, not a
 * page (Update 5, Prompt 13a); `/research` is the same panel at full size, for
 * a link or a reload, so the pill keeps the page's key and address here — the
 * palette, the breadcrumb and the filesystem check read them. Its test id is
 * the one the link it replaced had.
 */
export const MENU_RESEARCH: MenuLink = {
  key: 'ai-research', name: 'Costume AI Research', href: '/research', icon: '✦', testid: 'workspace-ai-research', prefix: '/research',
};

/**
 * THE MENU BAR'S GOLD PILL (preview36 layer 31, `openProposalPicker`):
 * "Prepare a proposal", at the right end. It opens the picker as a dialog over
 * the page (Update 5, Prompt 13b); `/designer/proposal` stays as a deep link to
 * the same grid, so the pill keeps the page's key and address here.
 */
export const MENU_PROPOSAL: MenuLink = {
  key: 'designer-proposal', name: 'Prepare a proposal', href: '/designer/proposal', icon: '✎', testid: 'workspace-proposal', prefix: '/designer/proposal',
};

/** One place on the Menu bar, in the order the bar draws it. */
export type MenuItem =
  | { kind: 'dropdown'; dropdown: MenuDropdown }
  | { kind: 'link'; link: MenuLink }
  | { kind: 'research'; link: MenuLink }
  | { kind: 'proposal'; link: MenuLink };

const linkOf = (key: string): MenuLink => {
  const found = MENU_LINKS.find((l) => l.key === key);
  if (found === undefined) throw new Error(`no Menu bar link "${key}"`);
  return found;
};
const dropdownOf = (key: string): MenuDropdown => {
  const found = MENU_DROPDOWNS.find((d) => d.key === key);
  if (found === undefined) throw new Error(`no Menu bar dropdown "${key}"`);
  return found;
};

/**
 * THE DESIGNER'S MENU BAR, in preview36's rendered order (layer 31's three
 * groups; layer 34 moves Community beside Merchandise): My Library ▾ ·
 * Design Studio ▾ · Merchandise · Community | ✦ Costume AI Research ▾ |
 * Marketplace · Shop · Freelance gigs · Prepare a proposal. preview36 gives
 * the production house, freelancer, cast, crew and director the same bar; a
 * tailor's and a student's are their own (lib/role-nav.ts).
 */
export const DESIGNER_MENU: readonly MenuItem[] = [
  { kind: 'dropdown', dropdown: dropdownOf('library') },
  { kind: 'dropdown', dropdown: dropdownOf('create') },
  { kind: 'dropdown', dropdown: dropdownOf('content') },
  { kind: 'link', link: linkOf('merchandise') },
  { kind: 'link', link: linkOf('graphic-designers') },
  { kind: 'research', link: MENU_RESEARCH },
  { kind: 'link', link: linkOf('marketplace') },
  { kind: 'link', link: linkOf('shop') },
  { kind: 'link', link: linkOf('gigs') },
  { kind: 'proposal', link: MENU_PROPOSAL },
];

/**
 * Pages that are reached from a parent's tab strip, not from a navigation item
 * of their own. Listed so the breadcrumb and the command palette still find
 * them by key.
 */
const TAB_PAGES: NavItem[] = [
  /* Left the designer's sidebar in preview36 (layer 26); lights Designer House,
     and is the Production Home tab there. Named as its page is titled. */
  { key: 'dashboard', icon: '▦', name: 'Production Home', href: '/dashboard' },
  /* Left the Menu bar for the page they belong to (navigation as preview36):
     the Library is the care strip's 📁 Library pill and lights Articles &
     knowledge; Embroidery Studio is 3D design & styling's tab; Design Requests is
     Mood board's. */
  { key: 'my-library', icon: '▥', name: 'Library', href: '/library' },
  { key: 'embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
  { key: 'design-requests', icon: '✎', name: 'Design Requests', href: '/design-requests' },
  { key: 'cast', icon: '◑', name: 'Cast & Mood', href: '/cast' },
  { key: 'costume', icon: '◫', name: 'Costume Workspace', href: '/costume' },
  { key: 'reports', icon: '▢', name: 'Summary', href: '/summary' },
  { key: 'breakdown', icon: '▩', name: 'Breakdown Export', href: '/breakdown/print' },
  { key: 'history', icon: '⟲', name: 'Revision History', href: '/history' },
  /* The plan, line by line, at /budget/plan since the teacher's Budgeting page took /budget (2 December 2026). */
  { key: 'budget', icon: '₹', name: 'Budget plan', href: '/budget/plan' },
  /* preview36's "AI Research" tab: the working research and your private notes. */
  { key: 'designer-research', icon: '¶', name: 'Designer House · AI Research', href: '/designer/research' },
  /* preview36 layer 23: Designer House's Projects and Team hierarchy tabs.
     Named for the palette, where "Projects" alone is the sidebar's list. */
  { key: 'designer-projects', icon: '⌂', name: 'Designer House · Projects', href: '/designer/projects' },
  { key: 'designer-hierarchy', icon: '⌂', name: 'Designer House · Team hierarchy', href: '/designer/hierarchy' },
  /* preview36 layers 23 and 27: one production's profile, and its full-page
     setup. Both light Projects; the profile's own tabs are in lib/project-tabs.ts. */
  { key: 'project', icon: '▣', name: 'Project', href: '/projects' },
  { key: 'project-setup', icon: '▣', name: 'Project setup', href: '/projects/new' },
  /* preview36's "Costume AI" helper: reached from Help and from each page's
     guide on every page, not from an item of its own. */
  { key: 'ask', icon: '✦', name: 'Ask Costume AI', href: '/ask' },
  /* preview36's "Everyone" pages: Plans & pricing (reached from Settings) and
     Customer care (from Help on every page, and from Plans' "Talk to us"). */
  { key: 'plans', icon: '₹', name: 'Plans & pricing', href: '/plans' },
  { key: 'care', icon: '☎', name: 'Customer care', href: '/care' },
  /* Update 5, Prompt 12: the care details and the training videos, for the platform's administrators. */
  { key: 'admin-settings', icon: '⚙', name: 'Platform settings', href: '/admin/settings' },
  { key: 'admin-training', icon: '▶', name: 'Training videos', href: '/admin/training' },
  /* preview36 layer 18's eight roles and their homes, reached from Settings.
     Accounts per role are not built (D17). */
  { key: 'roles', icon: '◑', name: 'Who uses Costume AI', href: '/roles' },
  /* Update 5, Prompt 9: reports on published items, for the platform's administrators. */
  { key: 'moderation', icon: '⚑', name: 'Moderation', href: '/admin/moderation' },
  /* Update 5, Prompt 10: each organisation's monthly AI cap, for the platform's administrators. */
  { key: 'ai-budgets', icon: '₹', name: 'AI budgets', href: '/admin/ai-budgets' },
  /* Update 5, Prompt 11: the studio's plan billing — its details and its GST
     invoices. Not the designer's Billing (`billing`, the productions' bills). */
  { key: 'account-billing', icon: '₹', name: 'Plan billing and invoices', href: '/account/billing' },
  /* Update 5, Prompt 11: organisations' plans, for the platform's administrators.
     Platform settings (Prompt 12's key, above) hold Prompt 11's company and policies too. */
  { key: 'admin-orgs', icon: '▦', name: 'Organisations', href: '/admin/orgs' },
  /* Update 5, Prompt 16b (D58): the platform console's own pages, under one menu (components/admin/AdminMenu.tsx). */
  { key: 'admin', icon: '⚙', name: 'Platform console', href: '/admin' },
  { key: 'admin-people', icon: '◑', name: 'People (platform)', href: '/admin/people' },
  { key: 'admin-care', icon: '☎', name: 'Care messages', href: '/admin/care' },
  { key: 'admin-announcements', icon: '✎', name: 'Announcements', href: '/admin/announcements' },
  { key: 'admin-features', icon: '⏻', name: 'Feature switches', href: '/admin/features' },
  { key: 'admin-health', icon: '♥', name: 'Health', href: '/admin/health' },
  { key: 'admin-backups', icon: '▤', name: 'Backups', href: '/admin/backups' },
  { key: 'admin-audit', icon: '☰', name: 'Audit log', href: '/admin/audit' },
];

/** The item of `groups` a page key marks current — the item itself, or the one whose tabs include it — or undefined. */
export function currentIn(groups: readonly NavGroup[], active: string): string | undefined {
  for (const g of groups) {
    for (const i of g.items) {
      if (i.key === active || (i.also ?? []).includes(active)) return i.key;
    }
  }
  return undefined;
}

/** The designer's sidebar item a page key marks current (with the portals), for the breadcrumb, guides and Designer House. */
export function sidebarKeyFor(active: string): string | undefined {
  return currentIn([...GROUPS, PORTAL_GROUP], active);
}

/**
 * The Menu bar item (a dropdown's key or a link's key) a page key marks
 * current, on a bar drawn beside `groups`: a page the sidebar holds too is the
 * sidebar's to mark, never the bar's. Defaults are the designer's.
 */
export function menuKeyFor(active: string, menu: readonly MenuItem[] = DESIGNER_MENU, groups: readonly NavGroup[] = GROUPS): string | undefined {
  if (currentIn(groups, active) !== undefined) return undefined;
  for (const item of menu) {
    if (item.kind === 'dropdown') {
      if (item.dropdown.entries.some((e) => e.key === active)) return item.dropdown.key;
    } else if (item.link.key === active) {
      return item.link.key;
    }
  }
  return undefined;
}

/** The sidebar's items. The Menu bar is not counted here. */
export const NAV_ITEM_COUNT = GROUPS.reduce((n, g) => n + g.items.length, 0);
export const BUILT_ITEM_KEYS = GROUPS.flatMap((g) => g.items.filter((i) => i.href).map((i) => i.key));
/** The Menu bar's destinations, every role's, checked against the filesystem like the sidebar's. */
export const MENU_HREFS: readonly string[] = [
  ...MENU_DROPDOWNS.flatMap((d) => d.entries.map((e) => e.href)),
  ...STUDENT_LIBRARY.entries.map((e) => e.href),
  ...MENU_LINKS.map((l) => l.href),
  ...Object.values(ROLE_MENU_LINKS).map((l) => l.href),
  MENU_RESEARCH.href,
  MENU_PROPOSAL.href,
];

/** Every destination — sidebar, Menu bar and tab pages — flat, for lookups by
 *  key: the breadcrumb, the next-step link and the command palette read this.
 *  ONE ENTRY PER KEY: a page the design lists in both the sidebar and the Menu
 *  bar is found once, under the sidebar's name, so the palette does not offer
 *  the same place twice. */
export const NAV_ITEMS: readonly NavItem[] = [
  ...GROUPS.flatMap((g) => g.items),
  ...PORTAL_GROUP.items,
  ...MENU_DROPDOWNS.flatMap((d) => d.entries.map((e) => ({ key: e.key, icon: e.icon, name: e.name, href: e.href }))),
  ...MENU_LINKS.map((l) => ({ key: l.key, icon: l.icon, name: l.name, href: l.href })),
  ...[MENU_RESEARCH, MENU_PROPOSAL].map((l) => ({ key: l.key, icon: l.icon, name: l.name, href: l.href })),
  ...TAB_PAGES,
].filter((item, i, all) => all.findIndex((other) => other.key === item.key) === i);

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

/**
 * What the next-step bar calls a page of the path, where its side-menu name alone reads as part of the page it is on:
 * Scene Studio has a Characters view of its own, so "Next · Characters" at its foot looked like a link to itself (the
 * picture tour, 21 December 2026). The bar names the page as its own head line does.
 */
export const PATH_LABEL: Readonly<Record<string, string>> = { characters: 'Characters · Cast roster' };

export function nextOnPath(key: string): NavItem | undefined {
  const at = (MAIN_PATH as readonly string[]).indexOf(key);
  if (at < 0) return undefined;
  const next = MAIN_PATH[at + 1];
  return next === undefined ? undefined : navItem(next);
}
