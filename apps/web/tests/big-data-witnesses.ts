/**
 * THE PAGES THAT PROVE THE BIG DATA ARRIVED (sweep/no-break-sweep.spec.ts, big-data-seed.ts).
 *
 * Pure, so unit/big-data-witnesses.test.ts holds it. Each witness is a designer page whose own list reads one table
 * the seed fills with rows named after MARKER. "Big data" is a claim the run checks in two places:
 *
 *   the seed    every witness table must have GROWN (big-data.sql copied rows into it), or the seed fails;
 *   the page    the page's own content, the frame left out, must show at least WITNESS_FLOOR texts carrying MARKER.
 *
 * The frame is left out because it carries MARKER on every page whatever the list did: the crumbs name the
 * production (its title starts with the marker) and the side menu names the owner (so does the owner's name).
 */

/** The invented word every seeded row's name carries, so a page can be asked whether the seed reached it. */
export const MARKER = 'Quillfeather';

export interface Witness {
  /** The page, as no-break-plan.ts lists it. */
  path: string;
  /**
   * The table the page's FIRST view lists, which big-data.sql must have grown. The sweep opens the address and clicks
   * nothing, so this is the view the page opens on, not the one its name suggests.
   */
  table: string;
}

export const WITNESSES: readonly Witness[] = [
  { path: '/projects', table: 'projects' },
  { path: '/characters', table: 'characters' },
  { path: '/vendors', table: 'vendors' },
  // A designer lands on the workshop directory (the 'dir' pill): vendors of kind 'tailor'. The requests are the 'req' pill.
  { path: '/tailor-requests', table: 'vendors' },
  { path: '/notes', table: 'notepad_notes' },
  // Opens on the production houses (the 'houses' sub-tab); the personal clients are the other sub-tab.
  { path: '/designer/clients', table: 'production_houses' },
  { path: '/measurements/specs', table: 'measurement_specifications' },
  { path: '/houses', table: 'production_houses' },
];

/**
 * How many MARKER texts a witness page's own content must show. Before amplification each witness table holds one
 * or two MARKER rows, so even a row that names the marker three times (its own name, its production's, its
 * workshop's) shows six at most. After it, each MARKER row has 15 copies beside it (big-data.sql: a table of one or
 * two rows gets the most copies), so a list that drew them shows 16 or more.
 */
export const WITNESS_FLOOR = 10;

/**
 * The frame's own parts inside <main>. They draw on every page whatever the page's own content did, so text in
 * them neither makes a page "drawn" nor shows a witness's rows.
 */
export const FRAME_PARTS: readonly string[] = [
  '[data-testid="dev-banner"]', '[data-testid="announcements"]', '.pageshell__notices', '[data-testid="verify-banner"]',
  '.pageshell__crumbs', '.pageshell__svhead', '[data-testid="section-guide"]', '[data-testid="page-research"]',
  '[data-testid="ctxbar"]', '[data-testid="next-step"]', '[data-testid="sidebar"]',
];

/** The witness for a page address (its query left off), if that page is one. Matched by path, never by position. */
export function witnessFor(url: string): Witness | undefined {
  const pathOnly = url.split('?')[0] ?? url;
  return WITNESSES.find((w) => w.path === pathOnly);
}

/** The witness tables the amplifier did not grow: each one is a page that would be checked on a short list. */
export function witnessTablesNotGrown(
  amplified: readonly { table: string; added: number; note: string | null }[], witnesses: readonly Witness[] = WITNESSES,
): string[] {
  return witnesses.flatMap((w) => {
    const row = amplified.find((a) => a.table === w.table);
    if (row === undefined) return [`${w.table} (${w.path}): the amplifier returned no row for it`];
    return row.added > 0 ? [] : [`${w.table} (${w.path}): ${row.note ?? 'nothing added'}`];
  });
}
