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
 * 34 regroup it): MY SPACE, DESIGN STUDIO, OPERATIONS, RESOURCES, INSPIRATION.
 * Dashboard left the designer's menu in layer 26; `/dashboard` lights
 * Designer House. An item the design lists whose page is not built yet is
 * added in the commit that builds the page, not before.
 *
 * ── THE MENU BAR CARRIES THE REST ──
 *
 * The design's Menu bar across the top of every Designer page (`MENU` below,
 * drawn by `MenuBar.tsx`) holds My Library and Design Studio as dropdowns,
 * then Merchandise, Community and Marketplace as links. preview36 lists some
 * pages in BOTH places — the Design Studio dropdown repeats the sidebar's
 * Design Studio group, and Merchandise is in both. Pages that left the sidebar
 * for a tab — Cast & Mood under Characters, Costume Workspace under Scene
 * Studio, Summary and Revision History under Reports, the budget plan under
 * Budgeting — are named in their parent's `also`, so the parent stays current
 * while you are on them.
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

interface NavItem {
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
  characters: number;
  houses: number;
  vendors: number;
  moodboards: number;
  members: number;
  /** Tailor requests in this production not yet done (Update 3, Prompt 3b). */
  tailorRequestsOpen: number;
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
      { key: 'projects', icon: '▣', name: 'Projects', href: '/projects', count: 'projects', also: ['project', 'project-setup'] },
      { key: 'scene', icon: '▧', name: 'Scene Studio', href: '/scene', also: ['costume'] },
      { key: 'characters', icon: '♙', name: 'Characters', href: '/characters', also: ['cast'] },
      { key: 'sizes', icon: '◹', name: 'Sizes & Measurements', href: '/measurements', count: 'characters' },
      /* preview36's Size Universe, right after Sizes & Measurements for every role (D21; Update 5, Prompt 13f). */
      { key: 'size-universe', icon: '◎', name: 'Size Universe', href: '/size-universe' },
      /* preview36 layer 29: groups, messages and picture approvals — on the server, reaching people (Update 5, Prompt 7). */
      { key: 'discussion', icon: '✉', name: 'Discussion room', href: '/discussion' },
      { key: 'budget-overview', icon: '₹', name: 'Budgeting', href: '/budget/overview', also: ['budget'] },
      /* preview36: Video transcription, last in My Space as the design adds it.
         Saved for the team (Update 5, Prompt 5); transcribing automatically is not connected (D13). */
      { key: 'transcription', icon: '▶', name: 'Video transcription', href: '/transcription' },
    ],
  },
  {
    /* preview36 labels it "Design Studio / Create"; the slash is the design
       tool's, and the Menu bar's dropdown of the same pages is "Design Studio". */
    label: 'Design Studio',
    items: [
      { key: 'content-studio', icon: '▤', name: 'My Canvas', href: '/content-studio', count: 'scripts' },
      { key: 'merchandise', icon: '◫', name: 'Movie Merchandise', href: '/merchandise' },
      { key: 'moodboard', icon: '⌘', name: 'Mood board', href: '/moodboards', count: 'moodboards' },
      /* The design's "Pinterest board". Nothing here syncs with Pinterest:
         the page is every production's boards, side by side. */
      { key: 'dh-moodboards', icon: '⌘', name: 'All boards', href: '/designer/moodboards' },
      { key: 'dh-made-to-measure', icon: '◹', name: 'Made to measure', href: '/designer/made-to-measure' },
      /* The design's "3D design & styling". The preview is drawn in 2D. */
      { key: 'dh-styling', icon: '✎', name: 'Design & styling', href: '/designer/styling' },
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
      { key: 'dh-articles', icon: '▤', name: 'Articles & knowledge', href: '/designer/articles' },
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
 * YOUR PORTAL (preview36 `ph-portal`, `cast-portal` and the reviewer's view;
 * the cast's own space) — Update 5, Prompt 8. Drawn only for the roles that
 * have a portal (lib/role-nav.ts), never for a designer, whose sidebar is
 * GROUPS and whose item count `reachability.spec` reads from NAV_ITEM_COUNT.
 */
export const PORTAL_GROUP: NavGroup = {
  label: 'Your portal',
  items: [
    { key: 'portal-house', icon: '▤', name: 'Production house portal', href: '/portal/house' },
    { key: 'portal-cast', icon: '♙', name: 'Your projects', href: '/portal/cast' },
    { key: 'portal-reviews', icon: '✓', name: 'Awaiting your notes', href: '/portal/reviews', also: ['portal-looks'] },
    { key: 'me-gallery', icon: '▨', name: 'My gallery', href: '/me/gallery' },
    { key: 'me-measurements', icon: '◹', name: 'My measurements', href: '/me/measurements' },
    { key: 'me-moodboards', icon: '⌘', name: 'My mood boards', href: '/me/moodboards' },
  ],
};

/**
 * A TAILOR'S WORKSHOP (preview36 `ROLE_NAV.tailor`, design 17045, and the base
 * markup's Workshop group, 6783–6788) — preview36 completion, D34. Drawn for a
 * tailor's own account only (lib/role-nav.ts): "Tailor Desk", then the
 * design's Clientele · My Gallery · Vendors · Proposals · Team. Each opens the
 * desk the account keeps through /tailor/open, which hands it to the desk's
 * own frame at /tailor; the desk itself has these same sections in its rail.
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
 * THE MENU BAR (preview36 markup 6856; layers 31, 33 and 35 reshape it). Two
 * dropdowns, then three links. Each entry's `key` is the page key that page
 * passes to `PageShell`. preview35 removed the People dropdown: Clients and
 * Vendors are in the sidebar's Resources group.
 *
 * Labels are the design's except where a label claims something that does not
 * exist: "All boards", not "Pinterest Moodboard"; "Design & Styling", not "3D
 * Design & Styling".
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

export const MENU_DROPDOWNS: MenuDropdown[] = [
  {
    key: 'library', name: 'My Library', icon: '▥',
    entries: [
      /* preview36 layer 36's Library: every folder of what you save, on one page.
         The design also puts it in the care strip under the menu (Update 5,
         Prompt 12), beside Customer care and Post a lead. */
      { key: 'my-library', name: 'All folders', href: '/library', icon: '▥', testid: 'menu-entry-all-folders' },
      { key: 'dh-closet', name: 'Closet', href: '/designer/closet', icon: '◫', testid: 'designer-entry-closet' },
      { key: 'dh-brands', name: 'Brands', href: '/designer/brands', icon: '◇', testid: 'designer-entry-brands' },
      { key: 'dh-shops', name: 'E-Commerce', href: '/designer/shops', icon: '▢', testid: 'designer-entry-shops' },
      { key: 'dh-articles', name: 'Articles', href: '/designer/articles', icon: '▤', testid: 'designer-entry-articles' },
      { key: 'dh-glossary', name: 'Glossary', href: '/designer/articles?tab=glossary', icon: '¶', testid: 'menu-entry-glossary' },
    ],
  },
  {
    key: 'create', name: 'Design Studio', icon: '✎',
    entries: [
      { key: 'dh-moodboards', name: 'All boards', href: '/designer/moodboards', icon: '⌘', testid: 'designer-entry-moodboards' },
      { key: 'dh-made-to-measure', name: 'Made to Measure', href: '/designer/made-to-measure', icon: '◹', testid: 'designer-entry-made-to-measure' },
      { key: 'dh-measurements', name: 'Measurements Library', href: '/designer/measurements', icon: '◹', testid: 'designer-entry-measurements' },
      { key: 'dh-styling', name: 'Design & Styling', href: '/designer/styling', icon: '✎', testid: 'designer-entry-styling' },
      { key: 'dh-tech-packs', name: 'Tech Pack Creator', href: '/designer/tech-packs', icon: '▣', testid: 'designer-entry-tech-packs' },
      { key: 'embroidery', name: 'Embroidery Studio', href: '/embroidery', icon: '❋', testid: 'menu-entry-embroidery' },
      { key: 'design-requests', name: 'Design Requests', href: '/design-requests', icon: '✎', testid: 'menu-entry-design-requests' },
    ],
  },
];

export const MENU_LINKS: MenuLink[] = [
  { key: 'merchandise', name: 'Merchandise', href: '/merchandise', icon: '◫', testid: 'workspace-merchandise', prefix: '/merchandise' },
  /* preview35 renames Freelancers "Community": portfolios, hiring and messages. */
  { key: 'graphic-designers', name: 'Community', href: '/graphic-designers', icon: '✎', testid: 'workspace-graphic-designers', prefix: '/graphic-designers' },
  { key: 'marketplace', name: 'Marketplace', href: '/marketplace', icon: '◇', testid: 'workspace-marketplace', prefix: '/marketplace' },
  /* preview36 layers 29 and 36: the Shop — your workshops' catalogue pieces, ordered as purchase orders. */
  { key: 'shop', name: 'Shop', href: '/shop', icon: '▣', testid: 'workspace-shop', prefix: '/shop' },
  /* preview36 layers 34–36: Freelance gigs, shared through the server (`/v1/leads`) since Update 5. */
  { key: 'gigs', name: 'Freelance gigs', href: '/gigs', icon: '✦', testid: 'workspace-gigs', prefix: '/gigs' },
];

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

/**
 * Pages that are reached from a parent's tab strip, not from a navigation item
 * of their own. Listed so the breadcrumb and the command palette still find
 * them by key.
 */
const TAB_PAGES: NavItem[] = [
  /* Left the designer's sidebar in preview36 (layer 26); lights Designer House,
     and is the Production Home tab there. Named as its page is titled. */
  { key: 'dashboard', icon: '▦', name: 'Production Home', href: '/dashboard' },
  { key: 'cast', icon: '◑', name: 'Cast & Mood', href: '/cast' },
  { key: 'costume', icon: '◫', name: 'Costume Workspace', href: '/costume' },
  { key: 'reports', icon: '▢', name: 'Summary', href: '/summary' },
  { key: 'breakdown', icon: '▩', name: 'Breakdown Export', href: '/breakdown/print' },
  { key: 'history', icon: '⟲', name: 'Revision History', href: '/history' },
  { key: 'budget', icon: '₹', name: 'Budget plan', href: '/budget' },
  { key: 'designer-research', icon: '¶', name: 'Research notes', href: '/designer/research' },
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

/** The sidebar item a page key marks current, or undefined when it marks none. */
export function sidebarKeyFor(active: string): string | undefined {
  for (const g of [...GROUPS, PORTAL_GROUP]) {
    for (const i of g.items) {
      if (i.key === active || (i.also ?? []).includes(active)) return i.key;
    }
  }
  return undefined;
}

/** The Menu bar item (a dropdown's key or a link's key) a page key marks current. */
export function menuKeyFor(active: string): string | undefined {
  if (sidebarKeyFor(active) !== undefined) return undefined;
  const dropdown = MENU_DROPDOWNS.find((d) => d.entries.some((e) => e.key === active));
  if (dropdown !== undefined) return dropdown.key;
  return [...MENU_LINKS, MENU_RESEARCH, MENU_PROPOSAL].find((l) => l.key === active)?.key;
}

/** The sidebar's items. The Menu bar is not counted here. */
export const NAV_ITEM_COUNT = GROUPS.reduce((n, g) => n + g.items.length, 0);
export const BUILT_ITEM_KEYS = GROUPS.flatMap((g) => g.items.filter((i) => i.href).map((i) => i.key));
/** The Menu bar's destinations, checked against the filesystem like the sidebar's. */
export const MENU_HREFS: readonly string[] = [
  ...MENU_DROPDOWNS.flatMap((d) => d.entries.map((e) => e.href)),
  ...MENU_LINKS.map((l) => l.href),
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

export function nextOnPath(key: string): NavItem | undefined {
  const at = (MAIN_PATH as readonly string[]).indexOf(key);
  if (at < 0) return undefined;
  const next = MAIN_PATH[at + 1];
  return next === undefined ? undefined : navItem(next);
}
