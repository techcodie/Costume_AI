/**
 * WHAT EACH ROLE SEES IN THE SIDEBAR AND THE MENU BAR (preview36 `ROLE_NAV`,
 * mapped to this app's nav keys) — Update 5, Prompt 6.
 *
 * HIDDEN IS NOT FORBIDDEN. This hides what a role does not use; the API
 * forbids what a guest may not touch (apps/api/src/auth/guests.ts). A
 * designer — and an account made before roles (no persona) — sees everything.
 *
 * The HTML's section keys, as mapped here: designer-house → designer,
 * budget-analytics → budget-overview, vendors-page → vendors, report-page →
 * report-library, leads → gigs, library → my-library, pricing → plans,
 * imgws → image-workspace, vtrans → transcription, knowledge → dh-articles.
 * The portals (`ph-portal`, `cast-portal`, look reviews) arrive in Prompt 8;
 * until then those entries are not drawn, rather than pointing nowhere.
 * Everyone's Home is the profile block's link to /home.
 */
const EVERYONE = ['my-library', 'plans', 'care'] as const;

export const ROLE_NAV: Record<string, readonly string[]> = {
  production: ['projects', 'houses', 'budget-overview', 'report-library', 'vendors', 'characters', 'moodboard'],
  cast: [],
  director: ['projects', 'scene', 'characters', 'moodboard', 'report-library'],
  crew: ['scene', 'characters', 'sizes', 'vendors'],
  tailor: ['tailor-requests', 'vendors'],
  freelancer: ['marketplace', 'graphic-designers', 'merchandise', 'moodboard', 'create', 'gigs'],
  student: ['moodboard', 'create', 'marketplace', 'graphic-designers'],
};

/** The nav keys a role sees, or null when it sees everything (a designer, or an account with no role). */
export function visibleNavKeys(persona: string | null | undefined): ReadonlySet<string> | null {
  if (persona === null || persona === undefined || persona === 'designer') return null;
  const own = ROLE_NAV[persona];
  return own === undefined ? null : new Set([...own, ...EVERYONE]);
}
