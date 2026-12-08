/**
 * DESIGNER HOME'S RAIL (design 5880–5917) — the inventory, with no React in it.
 *
 * The design's groups and order, and its labels (the designer's pages as
 * preview36, 23–24 November 2026): "AI Research" is the tab that holds the
 * working Costume AI Research (the same panel as the Menu bar's pill) and your
 * private research notes; "3D Design & Styling" turns the figure to front,
 * side and back. The board page is "Pinterest board", preview36's name for it
 * (navigation as preview36); it shows every production's boards and syncs
 * with nothing.
 *
 * An entry gets its href in the commit that builds its route; until then it is
 * disabled. `count` names which figure the frame shows beside it.
 */
export interface DesignerEntry { key: string; label: string; href?: string; count?: 'clients' | 'vendors' | 'closet' | 'brands' }
export interface DesignerGroup { label: string; entries: DesignerEntry[] }

export const DESIGNER_GROUPS: DesignerGroup[] = [
  { label: 'Designer Home', entries: [
    { key: 'overview', label: 'Overview', href: '/designer' },
    { key: 'research', label: 'AI Research', href: '/designer/research' },
  ] },
  { label: 'People', entries: [
    { key: 'clients', label: 'Clients', href: '/designer/clients', count: 'clients' },
    { key: 'vendors', label: 'Vendors', href: '/designer/vendors', count: 'vendors' },
  ] },
  { label: 'My Library', entries: [
    { key: 'closet', label: 'Closet', href: '/designer/closet', count: 'closet' },
    { key: 'brands', label: 'Brands', href: '/designer/brands', count: 'brands' },
    { key: 'shops', label: 'E-Commerce', href: '/designer/shops' },
    { key: 'articles', label: 'Articles & knowledge', href: '/designer/articles' },
  ] },
  { label: 'Create', entries: [
    { key: 'moodboards', label: 'Pinterest board', href: '/designer/moodboards' },
    { key: 'made-to-measure', label: 'Made to Measure', href: '/designer/made-to-measure' },
    { key: 'measurements', label: 'Measurements Library', href: '/designer/measurements' },
    // /designer/styling is sir's 7 December Design customizations and styling; the try-on workspace is its ?tab=workspace.
    { key: 'styling', label: '3D Design & Styling', href: '/designer/styling?tab=workspace' },
    { key: 'tech-packs', label: 'Tech Pack Creator', href: '/designer/tech-packs' },
  ] },
  { label: 'Operations', entries: [
    { key: 'billing', label: 'Billing', href: '/designer/billing' },
    { key: 'couriers', label: 'Courier Partners', href: '/designer/couriers' },
    { key: 'inventory', label: 'Inventory', href: '/designer/inventory' },
    { key: 'patterns', label: 'Patterns', href: '/designer/patterns' },
  ] },
];

export const DESIGNER_BUILT = DESIGNER_GROUPS.flatMap((g) => g.entries.filter((e) => e.href !== undefined).map((e) => e.key));

/**
 * DESIGNER HOUSE'S OWN TABS, exactly preview36's (layer 23: Overview ·
 * Projects · Team hierarchy · AI Research). Production Home (`/dashboard`, the
 * production you are in) was a fifth tab here; preview36 draws four, so it is
 * the projects strip's "Production Home" link instead (components/
 * DesignerHouse.tsx). It still lights Designer House and still shows this
 * strip. Overview is across productions.
 */
export const HOUSE_TABS = [
  { key: 'overview', label: 'Overview', href: '/designer' },
  { key: 'projects', label: 'Projects', href: '/designer/projects' },
  { key: 'hierarchy', label: 'Team hierarchy', href: '/designer/hierarchy' },
  { key: 'research', label: 'AI Research', href: '/designer/research' },
] as const;

/** The house tabs, with the Projects tab's count beside it only when it was read. */
export function houseTabs(projects: number | null): { key: string; label: string; href: string; count?: number | null }[] {
  return HOUSE_TABS.map((t) => (t.key === 'projects' ? { ...t, count: projects } : { ...t }));
}

/** The screens that are Designer House itself: they show its projects strip and its tabs. */
export const HOUSE_SCREENS: readonly string[] = ['overview', 'projects', 'hierarchy', 'research'];

/**
 * ARTICLES & KNOWLEDGE'S TABS, in preview36's order (layer 29 `KN_TABS`). The
 * knowledge base comes first, as the Menu bar's "Articles" opens it there.
 * E-commerce bookmarks and Favourite brands were pages of their own with
 * their tables before preview36 made them tabs; they stay those pages and
 * show this strip.
 */
export const KNOWLEDGE_TABS = [
  { key: 'kb', label: 'Knowledge base', href: '/designer/articles' },
  { key: 'links', label: 'Saved links', href: '/designer/articles?tab=links' },
  { key: 'ecom', label: 'E-commerce bookmarks', href: '/designer/shops' },
  { key: 'brands', label: 'Favourite brands', href: '/designer/brands' },
  { key: 'glossary', label: 'Glossary', href: '/designer/articles?tab=glossary' },
  { key: 'videos', label: 'Videos', href: '/designer/articles?tab=videos' },
  { key: 'refs', label: 'References', href: '/designer/articles?tab=refs' },
] as const;

/**
 * DESIGN & STYLING'S TABS (navigation as preview36, 23 November 2026). The
 * Embroidery Studio left the Menu bar, which preview36 does not give it, for
 * the page it belongs to: it puts embroidery on a costume, as Design &
 * styling puts a print or a picture on one. Each tab is its own page; the
 * sidebar's 3D design & styling stays current on both (`also` in lib/nav.ts).
 * Sir's 7 December "Design customizations and styling" took /designer/styling;
 * the try-on workspace is its `?tab=workspace`.
 */
export const STYLING_TABS = [
  { key: 'styling', label: '3D design & styling', href: '/designer/styling?tab=workspace' },
  { key: 'embroidery', label: 'Embroidery Studio', href: '/embroidery' },
] as const;

/**
 * MOOD BOARD'S TABS (navigation as preview36). Design Requests left the Menu
 * bar for Mood board, not the Image workspace: every request is made from a
 * mood-board picture (its detail panel's "Request a design"), and that
 * picture is the request's reference. The Image workspace keeps its own
 * briefs, a different record.
 */
export const MOOD_TABS = [
  { key: 'boards', label: 'Boards', href: '/moodboards' },
  { key: 'requests', label: 'Design requests', href: '/design-requests' },
] as const;
