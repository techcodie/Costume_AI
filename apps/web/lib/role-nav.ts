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
 * The portals (`ph-portal`, `cast-portal`, the reviewer's view and the cast's
 * own space) are PORTAL_GROUP in lib/nav.ts, drawn for these roles only.
 * Everyone's Home is the profile block's link to /home.
 */
/** Size Universe is every role's (preview36 adds it to every ROLE_NAV; Update 5, Prompt 13f). */
/** Sections every role sees, whatever its own list. Exported so a spec reads this list rather than keeping a copy. */
export const EVERYONE = ['my-library', 'plans', 'care', 'size-universe'] as const;

export const ROLE_NAV: Record<string, readonly string[]> = {
  production: ['portal-house', 'projects', 'houses', 'budget-overview', 'report-library', 'vendors', 'characters', 'moodboard'],
  cast: ['portal-cast', 'me-gallery', 'me-measurements', 'me-moodboards'],
  director: ['portal-reviews', 'projects', 'scene', 'characters', 'moodboard', 'report-library'],
  crew: ['portal-reviews', 'scene', 'characters', 'sizes', 'vendors'],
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
