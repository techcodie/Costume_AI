/**
 * WHERE ✕ CLOSE GOES: the page's section in his side menu (`/studio/<slug>`) only when that section is a page for
 * this account, decided as app/studio/[group]/page.tsx decides it; otherwise home.
 *
 * One rule for every Close. PageShell's own Close followed it from the 12 December crawl, but Components, Billing
 * and Inventory draw their own and linked their section outright, so a student who opened one of them closed onto a
 * 404 (the member sweep, 12 December 2026).
 */
import { ROLE_SIDEBARS, isGuest, sidebarFor, visibleNavKeys } from './role-nav';
import { STUDIO_SIDE } from './studio';
import { applyToRoleGroups, arrangeSide, type SiteMenus } from './site-menus';
import { toStudioGroups } from './studio-roles';

/** Who is closing: their persona and their role in the studio; null when that could not be read. */
export interface CloseWho { persona?: string | null; role?: string | null }

export function closeHrefFor(slug: string | undefined, me: CloseWho | null, site: SiteMenus | null): string {
  if (slug === undefined) return '/';
  const persona = me?.persona ?? null;
  const guest = me !== null && isGuest(persona, me.role);
  const ownSide = guest || (persona !== null && ROLE_SIDEBARS[persona] !== undefined);
  const hub = arrangeSide(STUDIO_SIDE, site).some((x) => x.slug === slug && x.hub !== false);
  if (!hub) return '/';
  const groups = ownSide ? applyToRoleGroups(toStudioGroups(sidebarFor(persona, me?.role)), site) : arrangeSide(STUDIO_SIDE, site);
  const own = groups.find((x) => x.slug === slug);
  if (own === undefined) return '/';
  const visible = visibleNavKeys(persona, me?.role);
  const open = ownSide ? own.items.length > 0 : visible === null || own.items.some((i) => visible.has(i.key));
  return open ? `/studio/${slug}` : '/';
}
