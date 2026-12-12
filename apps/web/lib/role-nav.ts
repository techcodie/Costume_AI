/**
 * WHAT EACH ROLE SEES IN THE SIDEBAR AND THE MENU BAR — navigation as
 * preview36 (23 November 2026), on Update 5 Prompt 6's roles.
 *
 * ── THE LISTS ARE THE RENDERED PREVIEW'S ──
 *
 * Each role's sidebar below is preview36's for that role once every script
 * layer has run (`enterDemo(<role>)`, then the visible `.nav-section`s), item
 * for item and in its order: the same groups, the same items, preview36's
 * labels. `preview36-sidebar.spec.ts` renders the preview per role and holds
 * the app to it. The keys are the app's (`designer-house` is `designer`,
 * `vtrans` is `transcription`, `knowledge` is `dh-articles` and so on; the
 * spec's PREVIEW_KEY is the translation).
 *
 * Two labels differ on purpose, for every role that has them: "Design &
 * styling", not "3D design & styling" (D45: the try-on is flat), and a
 * student's "Styles", not "Styling AI" (no model makes anything on that page).
 *
 * ── INTERSECTED WITH WHAT THE ACCOUNT CAN USE ──
 *
 * HIDDEN IS NOT FORBIDDEN. This hides what a role does not use; the API
 * forbids what a guest may not touch (apps/api/src/auth/guests.ts).
 *
 *   - An account with a studio of its own (a designer, a production house, a
 *     tailor, a freelancer, a student) uses every page in its studio, so it
 *     gets preview36's whole list — every item names a page that exists.
 *   - A person invited to a production is a GUEST of that studio: their token
 *     reaches the guest allowlist and nothing else. A guest's list is the
 *     role's list cut down to GUEST_REACHES; `guest-pages.spec.ts` opens every
 *     link a guest is shown and fails on a refusal.
 *
 * A designer — and an account made before roles (no persona) — sees GROUPS,
 * the designer's sidebar, whole.
 */
import {
  DESIGNER_MENU, GROUPS, PORTAL_GROUP, ROLE_ITEMS, ROLE_MENU_LINKS, STUDENT_LIBRARY, WORKSHOP_GROUP, MENU_RESEARCH,
  currentIn, menuKeyFor, type MenuItem, type NavGroup, type NavItem,
} from './nav';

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

/** One item of a role's list: a nav key, or a key with preview36's label for that role. */
type RoleEntry = string | { key: string; label: string };
interface RoleGroup { label: string; slug: string; items: readonly RoleEntry[] }

/* preview36's Design Studio / Create group as every role but the designer has it (layer 34, then `mkSec`):
   Movie Merchandise, then the five Create screens — with My Canvas and Mood board where that role's list has them. */
const CREATE_SCREENS = ['dh-moodboards', 'dh-made-to-measure', 'dh-styling', 'dh-tech-packs', 'dh-measurements'] as const;
const designStudio = (...lead: string[]): RoleGroup => ({ label: 'Design Studio / Create', slug: 'design-studio', items: [...lead, ...CREATE_SCREENS] });
/* Resources: every role ends with Articles & knowledge, Clients, Vendors and the Image workspace (18146–18148, 18219–18221). */
const resources = (...lead: string[]): RoleGroup => ({ label: 'Resources', slug: 'resources', items: [...lead, 'dh-articles', 'dh-clients', 'dh-vendors', 'image-workspace'] });
const INSPIRATION: RoleGroup = { label: 'Inspiration', slug: 'inspiration', items: ['settings'] };

/**
 * preview36's sidebar per role, rendered (scratch dumps of `enterDemo(role)`;
 * ROLE_NAV 15092–15099, 16126, 16409, 17045, and the layers that add to every
 * role: 17720, 17924, 18146, 18154, 18219).
 */
export const ROLE_SIDEBARS: Readonly<Record<string, readonly RoleGroup[]>> = {
  production: [
    { label: 'My Space', slug: 'my-space', items: [{ key: 'portal-house', label: 'Productions' }, 'transcription', 'projects', 'characters', 'size-universe', 'discussion', 'budget-overview'] },
    designStudio('merchandise', 'moodboard'),
    { label: 'Operations', slug: 'operations', items: ['report-library'] },
    resources('houses', 'vendors'),
    INSPIRATION,
  ],
  tailor: [
    { label: 'My Space', slug: 'my-space', items: ['tailor-desk', 'transcription', 'sizes', 'size-universe', 'discussion'] },
    designStudio('merchandise'),
    resources('vendors'),
    INSPIRATION,
    { label: 'Workshop', slug: 'workshop', items: ['desk-clientele', 'desk-gallery', 'desk-vendors', 'desk-proposals', 'desk-team'] },
  ],
  freelancer: [
    { label: 'My Space', slug: 'my-space', items: ['role-home', 'transcription', 'size-universe', 'discussion'] },
    designStudio('content-studio', 'merchandise', 'moodboard'),
    resources(),
    INSPIRATION,
  ],
  cast: [
    { label: 'My Space', slug: 'my-space', items: ['portal-cast', 'me-gallery', 'me-measurements', 'me-moodboards', 'transcription', 'size-universe', 'discussion'] },
    designStudio('merchandise'),
    resources(),
    INSPIRATION,
  ],
  crew: [
    { label: 'My Space', slug: 'my-space', items: ['portal-reviews', 'role-home', 'transcription', 'scene', 'characters', 'sizes', 'size-universe', 'discussion'] },
    designStudio('merchandise'),
    resources('vendors'),
    INSPIRATION,
  ],
  director: [
    { label: 'My Space', slug: 'my-space', items: ['portal-reviews', 'transcription', 'projects', 'scene', 'characters', 'size-universe', 'discussion'] },
    designStudio('merchandise', 'moodboard'),
    { label: 'Operations', slug: 'operations', items: ['report-library'] },
    resources(),
    INSPIRATION,
  ],
  student: [
    { label: 'My Space', slug: 'my-space', items: ['transcription', 'size-universe', 'discussion'] },
    designStudio('merchandise'),
    resources(),
    INSPIRATION,
    { label: 'Learn', slug: 'learn', items: ['student-assignments'] },
    { label: 'Library', slug: 'library', items: ['student-budgeting', 'student-patterns', 'student-prints', 'student-styles', 'student-closet'] },
    { label: 'My work', slug: 'my-work', items: ['student-moodboards', 'me-gallery', 'student-scene'] },
  ],
};

/**
 * preview36's Menu bar per role, rendered. The production house, freelancer,
 * cast, crew and director have the designer's bar (DESIGNER_MENU); a tailor's
 * is ✦ Research · Articles · Glossary · Notepad, and a student's ✦ Research ·
 * Assignments · Community · Chat · Fashion Laws · My Library ▾.
 */
export const ROLE_MENUS: Readonly<Record<string, readonly MenuItem[]>> = {
  tailor: [
    { kind: 'research', link: MENU_RESEARCH },
    { kind: 'link', link: ROLE_MENU_LINKS.articles },
    { kind: 'link', link: ROLE_MENU_LINKS.glossary },
    { kind: 'link', link: ROLE_MENU_LINKS.notepad },
  ],
  student: [
    { kind: 'research', link: MENU_RESEARCH },
    { kind: 'link', link: ROLE_MENU_LINKS.assignments },
    { kind: 'link', link: ROLE_MENU_LINKS.community },
    { kind: 'link', link: ROLE_MENU_LINKS.chat },
    { kind: 'link', link: ROLE_MENU_LINKS.laws },
    { kind: 'dropdown', dropdown: STUDENT_LIBRARY },
  ],
};

/**
 * The pages a guest's token can use, by nav key — each read only through the
 * guest allowlist (apps/api/src/auth/guests.ts): the portals (`/v1/portal/`),
 * the Discussion room (`/v1/discussion`, the guest's own groups), Customer
 * care (`/v1/care`, its two requests, the platform's training videos and the
 * state of a mail the guest sent), and Home (`/v1/me`, `/v1/roles`,
 * `/v1/needs-me`), which preview36 gives crew. Anything else a guest opens is
 * refused — Settings among them: it reads the studio's settings.
 */
export const GUEST_REACHES: ReadonlySet<string> = new Set([
  'portal-house', 'portal-cast', 'portal-reviews', 'me-gallery', 'me-measurements', 'me-moodboards',
  'discussion', 'care', 'role-home',
]);

/**
 * THE PAGES A GUEST OPENS (the 12 December sweep). A guest is shown no link
 * into the studio's own pages, but one typed or pasted opened the page, every
 * read on it was refused, and each page drew that as "API UNREACHABLE" — an
 * outage that is not one, on 87 of a production house's pages. PageShell now
 * says "not open to your role" on any page outside this list.
 *
 * The list: what a guest's token reaches (GUEST_REACHES), the portal's looks,
 * Home and the roles pages, About (open to anybody), a production's pages
 * (they answer a guest themselves, with the way to that production's portal:
 * ProjectFrame), the CMS (its own gate), and the group, portal, My Space, site
 * and Coming soon pages, by their prefixes. Plans, plan billing and a new
 * production's setup are the studio's: a guest's every read there is refused.
 */
const GUEST_PAGES: ReadonlySet<string> = new Set([
  ...GUEST_REACHES, 'portal-looks', 'home', 'roles', 'about', 'studio-not-open', 'projects', 'project', 'admin',
]);
const GUEST_PAGE_PREFIXES = ['studio-', 'portal-', 'me-', 'p-', 'soon-'] as const;

/** Whether a guest may open the page PageShell is drawing, by its key. */
export function guestMayOpen(active: string): boolean {
  return GUEST_PAGES.has(active) || GUEST_PAGE_PREFIXES.some((p) => active.startsWith(p));
}

/** Accounts that only ever join a production by invitation (apps/api/src/accounts/roles.ts `OWN_ORGANISATION`), so are always a studio's guests. */
export const INVITED_ONLY: ReadonlySet<string> = new Set(['cast', 'crew', 'director']);

/**
 * Whether this account is a guest of the studio it is in. `membershipRole` is
 * its role there (`/v1/me`'s `role`); left out — a caller with no membership
 * to hand, such as the sign-in page's role cards — a role that only ever joins
 * by invitation is taken as the guest it always is.
 */
export function isGuest(persona: string | null | undefined, membershipRole?: string | null): boolean {
  return membershipRole === undefined
    ? persona !== null && persona !== undefined && INVITED_ONLY.has(persona)
    : membershipRole === 'guest';
}

/** Every item a role list can name: the designer's, the portals, the workshop's and the other roles' own. */
const CATALOGUE: ReadonlyMap<string, NavItem> = new Map(
  [...GROUPS.flatMap((g) => g.items), ...PORTAL_GROUP.items, ...WORKSHOP_GROUP.items, ...ROLE_ITEMS].map((i) => [i.key, i]),
);

function resolve(group: RoleGroup): NavGroup {
  return {
    label: group.label,
    slug: group.slug,
    items: group.items.map((entry) => {
      const key = typeof entry === 'string' ? entry : entry.key;
      const item = CATALOGUE.get(key);
      if (item === undefined) throw new Error(`role sidebar names "${key}", which no navigation item has`);
      return typeof entry === 'string' ? item : { ...item, name: entry.label };
    }),
  };
}

/** The roles with a list of their own; any other persona (or none) is a designer's. */
const ownList = (persona: string | null | undefined): readonly RoleGroup[] | undefined =>
  persona === null || persona === undefined ? undefined : ROLE_SIDEBARS[persona];

/**
 * THE SIDEBAR THIS ACCOUNT DRAWS: preview36's list for its role, cut down to
 * what a guest's token reaches when it is a guest. Groups left empty are not
 * drawn.
 */
export function sidebarFor(persona: string | null | undefined, membershipRole?: string | null): readonly NavGroup[] {
  const own = ownList(persona);
  const groups = own === undefined ? GROUPS : own.map(resolve);
  if (!isGuest(persona, membershipRole)) return groups;
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => GUEST_REACHES.has(i.key)) }))
    .filter((g) => g.items.length > 0);
}

/** THE MENU BAR THIS ACCOUNT DRAWS: preview36's for its role, cut down the same way for a guest. */
export function menuFor(persona: string | null | undefined, membershipRole?: string | null): readonly MenuItem[] {
  const menu = (persona === null || persona === undefined ? undefined : ROLE_MENUS[persona]) ?? DESIGNER_MENU;
  if (!isGuest(persona, membershipRole)) return menu;
  return menu.flatMap((item): MenuItem[] => {
    if (item.kind !== 'dropdown') return GUEST_REACHES.has(item.link.key) ? [item] : [];
    const entries = item.dropdown.entries.filter((e) => GUEST_REACHES.has(e.key));
    return entries.length === 0 ? [] : [{ kind: 'dropdown', dropdown: { ...item.dropdown, entries } }];
  });
}

/** The sidebar item this account's sidebar marks current on a page, or undefined. */
export function currentSidebarKey(persona: string | null | undefined, membershipRole: string | null | undefined, active: string): string | undefined {
  return currentIn(sidebarFor(persona, membershipRole), active);
}

/** The Menu bar item this account's bar marks current on a page; a page its sidebar holds is the sidebar's. */
export function currentMenuKey(persona: string | null | undefined, membershipRole: string | null | undefined, active: string): string | undefined {
  return menuKeyFor(active, menuFor(persona, membershipRole), sidebarFor(persona, membershipRole));
}

/**
 * The item of this account's OWN sidebar or Menu bar a page lights, with its
 * name and address — the breadcrumb's section on a Students page, which the
 * designer's lists do not hold (a student's Assignments, Community, Chat…).
 */
export function litRoleItem(
  persona: string | null | undefined, membershipRole: string | null | undefined, active: string,
): { key: string; name: string; href: string } | undefined {
  const groups = sidebarFor(persona, membershipRole);
  const key = currentIn(groups, active);
  const inSidebar = key === undefined ? undefined : groups.flatMap((g) => g.items).find((i) => i.key === key);
  if (inSidebar?.href !== undefined) return { key: inSidebar.key, name: inSidebar.name, href: inSidebar.href };
  for (const item of menuFor(persona, membershipRole)) {
    if (item.kind === 'link' && item.link.key === active) return { key: item.link.key, name: item.link.name, href: item.link.href };
    if (item.kind === 'dropdown') {
      const entry = item.dropdown.entries.find((e) => e.key === active);
      if (entry !== undefined) return { key: entry.key, name: entry.name, href: entry.href };
    }
  }
  return undefined;
}

/** The keys a Menu bar's items name: dropdowns, their entries and links. */
function menuKeys(menu: readonly MenuItem[]): string[] {
  return menu.flatMap((item) => (item.kind === 'dropdown' ? [item.dropdown.key, ...item.dropdown.entries.map((e) => e.key)] : [item.link.key]));
}

/**
 * The nav keys a role sees — its sidebar's items, its Menu bar's, and
 * everyone's — or null when it sees everything (a designer, or an account
 * with no role, in a studio of its own).
 *
 * `membershipRole` is the account's role in the studio it is in (`/v1/me`'s
 * `role`); given, it decides whether this is a guest. Left out, a role that
 * only ever joins by invitation is taken as the guest it always is.
 */
export function visibleNavKeys(persona: string | null | undefined, membershipRole?: string | null): ReadonlySet<string> | null {
  const guest = isGuest(persona, membershipRole);
  if (!guest && ownList(persona) === undefined) return null;
  const keys = [
    ...sidebarFor(persona, membershipRole).flatMap((g) => g.items.map((i) => i.key)),
    ...menuKeys(menuFor(persona, membershipRole)),
    ...EVERYONE,
  ];
  return new Set(guest ? keys.filter((k) => GUEST_REACHES.has(k)) : keys);
}

/**
 * EACH ROLE'S HOME — where `/` and signing in open (navigation as preview36):
 * preview36's `ROLE_DEFS[role].home` as its last layers leave it (15040–15082,
 * then 15602 for the tailor and 16410 for the student): designer → Designer
 * House, production house → its portal (`ph-portal`), cast → My Projects,
 * director → Look Reviews (`cast-portal`), freelancer and crew → Home
 * (`role-home`), tailor → Tailor Desk, student → Assignments (`st-assign`).
 * Production Home (`/dashboard`) is Designer House's tab and nobody's home.
 *
 * A guest opens only what a guest's token can use: a role whose home is a
 * studio page — a designer invited to someone else's production — opens Home.
 */
export function homeFor(persona: string | null | undefined, membershipRole?: string | null): string {
  const home: Record<string, string> = {
    production: '/portal/house', cast: '/portal/cast', director: '/portal/reviews',
    freelancer: '/home', crew: '/home', tailor: '/tailor/open', student: '/students/assignments',
  };
  const path = (persona === null || persona === undefined ? undefined : home[persona]) ?? '/designer';
  if (!isGuest(persona, membershipRole)) return path;
  return ['/portal/house', '/portal/cast', '/portal/reviews', '/home'].includes(path) ? path : '/home';
}
