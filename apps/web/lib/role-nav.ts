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
 *
 * ── A GUEST SEES ONLY WHAT A GUEST'S TOKEN CAN USE (preview36 completion) ──
 *
 * The lists below are what the design gives each role. A person invited to a
 * production is a GUEST of that studio, and their token reaches the guest
 * allowlist and nothing else — so offering them Projects, Scene Studio,
 * Characters or Sizes drew a link to a refusal. A guest's list is the role's
 * list cut down to GUEST_REACHES: their portal and its pages, the Discussion
 * room (their own groups) and Customer care. `guest-pages.spec.ts` opens every
 * link a guest is shown and fails on a refusal.
 */
/** Size Universe is every role's (preview36 adds it to every ROLE_NAV; Update 5, Prompt 13f). */
/** Sections every role sees, whatever its own list. Exported so a spec reads this list rather than keeping a copy. */
export const EVERYONE = ['my-library', 'plans', 'care', 'size-universe'] as const;

/**
 * The four preview36 adds to every role's list (layer 29's `knowledge` and
 * `discuss`, design 17720; `mkSec`'s `vtrans` and `imgws`, 18154–18270):
 * Articles & knowledge, the Discussion room, Video transcription and the Image
 * workspace. A role with a studio of its own uses all four there; a guest
 * keeps only what GUEST_REACHES allows.
 */
export const EVERY_ROLE_TOOLS = ['discussion', 'dh-articles', 'transcription', 'image-workspace'] as const;

export const ROLE_NAV: Record<string, readonly string[]> = {
  production: ['portal-house', 'projects', 'houses', 'budget-overview', 'report-library', 'vendors', 'characters', 'moodboard'],
  cast: ['portal-cast', 'me-gallery', 'me-measurements', 'me-moodboards'],
  director: ['portal-reviews', 'projects', 'scene', 'characters', 'moodboard', 'report-library'],
  crew: ['portal-reviews', 'scene', 'characters', 'sizes', 'vendors'],
  /* preview36 completion (D34): a tailor's own account gets the design's Tailor Desk and Workshop group (WORKSHOP_GROUP). */
  tailor: ['tailor-requests', 'vendors', 'tailor-desk', 'desk-clientele', 'desk-gallery', 'desk-vendors', 'desk-proposals', 'desk-team'],
  freelancer: ['marketplace', 'graphic-designers', 'merchandise', 'moodboard', 'create', 'gigs'],
  student: ['moodboard', 'create', 'marketplace', 'graphic-designers'],
};

/**
 * The pages a guest's token can use, by nav key — each read only through the
 * guest allowlist (apps/api/src/auth/guests.ts): the portals (`/v1/portal/`),
 * the Discussion room (`/v1/discussion`, the guest's own groups), and Customer
 * care (`/v1/care`, its two requests, the platform's training videos and the
 * state of a mail the guest sent). Anything else a guest opens is refused.
 */
export const GUEST_REACHES: ReadonlySet<string> = new Set([
  'portal-house', 'portal-cast', 'portal-reviews', 'me-gallery', 'me-measurements', 'me-moodboards',
  'discussion', 'care',
]);

/** Accounts that only ever join a production by invitation (apps/api/src/accounts/roles.ts `OWN_ORGANISATION`), so are always a studio's guests. */
export const INVITED_ONLY: ReadonlySet<string> = new Set(['cast', 'crew', 'director']);

/**
 * The nav keys a role sees, or null when it sees everything (a designer, or an
 * account with no role, in a studio of its own).
 *
 * `membershipRole` is the account's role in the studio it is in (`/v1/me`'s
 * `role`); given, it decides whether this is a guest. Left out — a caller with
 * no membership to hand, such as the sign-in page's role cards — a role that
 * only ever joins by invitation is taken as the guest it always is.
 */
export function visibleNavKeys(persona: string | null | undefined, membershipRole?: string | null): ReadonlySet<string> | null {
  const guest = membershipRole === undefined
    ? persona !== null && persona !== undefined && INVITED_ONLY.has(persona)
    : membershipRole === 'guest';
  if (guest) {
    const own = persona === null || persona === undefined ? [] : ROLE_NAV[persona] ?? [];
    return new Set([...own, ...EVERYONE, ...EVERY_ROLE_TOOLS].filter((k) => GUEST_REACHES.has(k)));
  }
  if (persona === null || persona === undefined || persona === 'designer') return null;
  const own = ROLE_NAV[persona];
  return own === undefined ? null : new Set([...own, ...EVERYONE, ...EVERY_ROLE_TOOLS]);
}
