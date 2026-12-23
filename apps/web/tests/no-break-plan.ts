/**
 * WHICH PAGES THE NO-BREAK SWEEP OPENS, AS WHOM (sweep/no-break-sweep.spec.ts).
 *
 * Pure: no Playwright in it, so `unit/no-break-plan.test.ts` holds the coverage claims without a browser.
 *
 * ── EVERY PAGE ON DISK, ONCE ──
 *
 * `patterns()` walks app/ for page.tsx exactly as link-integrity.spec.ts does. Each pattern belongs to one bucket:
 * a public page is the signed-out visitor's, /admin/** the platform administrator's, the workshop desk's
 * /tailor/** the desk session's, and everything else the designer's (the organisation's owner, who reaches every
 * studio page). A pattern whose record is not in the seed is NOT walked, with the reason printed at run time; the
 * unit test fails on a pattern that is neither walked nor given a reason.
 *
 * ── EVERY OTHER ROLE: WHAT ITS OWN FRAME REACHES ──
 *
 * A production house, a tailor, a freelancer, a student and the invited guests open what their side menu, their
 * bar, the pages everyone has and their home link to — read from lib/role-nav.ts and lib/studio-roles.ts, the
 * libraries the frame draws from, never a copy (studio-roles.spec.ts holds the frame to them). A guest also opens
 * one studio page it is NOT shown, so the "not open to your role" panel is swept too.
 *
 * A teacher is not a role of its own: a teacher has the designer's frame plus /students/**, which the designer's
 * walk already opens.
 *
 * ── A SCREENPLAY IS NOT AN IDENTITY, AND NEITHER IS A POSITION ──
 *
 * Roles are named, pages are addresses, records are ids the seed returns. Nothing here indexes a list it did not
 * sort.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONSULT_KEYS } from '../lib/consult';
import { MENU_RESEARCH, navItem } from '../lib/nav';
import { EVERYONE, GUEST_REACHES, ROLE_MENUS, ROLE_SIDEBARS, homeFor, menuFor, sidebarFor, visibleNavKeys } from '../lib/role-nav';
import { SOON, SOON_BUILT, STUDIO_ORDER, STUDIO_ROLES, STUDIO_SIDE, STUDIO_TOP } from '../lib/studio';
import { toStudioBar, toStudioGroups } from '../lib/studio-roles';

export const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

/** The three widths: the common phone, a small laptop, a wide screen. */
export const WIDTHS: readonly { name: string; width: number; height: number }[] = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'wide', width: 1440, height: 900 },
];

/** Every page route, as its pattern (`/characters/[id]`) — link-integrity.spec.ts's walk. */
export function patterns(appDir: string = APP_DIR): string[] {
  const out: string[] = [];
  const walk = (dir: string, route: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (route === '' && name === 'api') continue;
        walk(full, name.startsWith('(') ? route : `${route}/${name}`);
      } else if (name === 'page.tsx') {
        out.push(route === '' ? '/' : route);
      }
    }
  };
  walk(appDir, '');
  return out.sort();
}

export type Bucket = 'visitor' | 'designer' | 'admin' | 'desk';

/** The pages anybody opens signed out. */
const PUBLIC: ReadonlySet<string> = new Set([
  '/', '/sign-in', '/sign-up', '/sign-up/[persona]', '/verify', '/forgot', '/roles', '/legal/[doc]',
  '/about', '/about/demo', '/about/innovations', '/about/us', '/unsubscribe', '/p/[slug]',
  '/reset/[token]', '/invite/[token]', '/students/join/[token]',
  // The way into a workshop's desk from its link: without a link it is the desk's gate.
  '/tailor/enter',
  // A director's link to one breakdown version (0233): the link is the credential, so it opens signed out.
  '/breakdown/approvals/link/[token]',
  // A website's chat corner (0242), shown in a frame on that website by public/embed.js.
  '/embed/[siteId]',
  // 0248 · the demo page "Book a demo" opens: Costume AI's own, and a website's under its embed address.
  '/demo', '/embed/[siteId]/demo',
]);

/** Which role's walk a pattern belongs to. `/tailor/open` is a member's page (the desk a tailor's account keeps). */
export function bucketOf(pattern: string): Bucket {
  if (PUBLIC.has(pattern)) return 'visitor';
  if (pattern === '/admin' || pattern.startsWith('/admin/')) return 'admin';
  if (pattern === '/tailor/open') return 'designer';
  if (pattern === '/tailor' || pattern.startsWith('/tailor/')) return 'desk';
  return 'designer';
}

/** The records a route's slot can be filled from, as the seed returns them. */
export type SlotName =
  | 'project' | 'character' | 'performer' | 'vendor' | 'request' | 'spec' | 'script' | 'costume' | 'sceneKey'
  | 'note' | 'callSheet' | 'writtenScene' | 'voucher' | 'designRequest' | 'purchaseOrder' | 'salesBill'
  | 'billingVoucher' | 'techPack' | 'gig' | 'talent' | 'house' | 'listing' | 'sharedListing'
  | 'collection' | 'product' | 'bundle' | 'assignment' | 'studentBoard' | 'cmsPage' | 'publishedPage'
  | 'deskNote' | 'deskProposal' | 'shipment' | 'breakdownApproval';

export type Slots = Readonly<Partial<Record<SlotName, string>>>;

/** A record route's prefix and the slot its first `[param]` takes. Longer prefixes are listed before shorter ones. */
const RECORD_SLOTS: readonly (readonly [string, SlotName])[] = [
  ['/projects/[id]', 'project'], ['/characters/[id]', 'character'], ['/actors/[id]', 'performer'],
  ['/vendors/[id]', 'vendor'], ['/tailor-requests/[id]', 'request'], ['/tailor/requests/[id]', 'request'],
  ['/measurements/specs/[id]', 'spec'], ['/content-studio/[scriptId]', 'script'],
  ['/portal/house/[projectId]', 'project'], ['/portal/cast/[projectId]', 'project'], ['/portal/looks/[projectId]', 'project'],
  ['/notes/[id]', 'note'], ['/call-sheets/[id]', 'callSheet'], ['/write-scenes/[id]', 'writtenScene'],
  ['/budget/voucher/[id]', 'voucher'], ['/design-requests/[id]', 'designRequest'],
  ['/designer/billing/orders/[id]', 'purchaseOrder'], ['/designer/billing/sales/[id]', 'salesBill'],
  // The team-hierarchy workspace is a production's: its id is the project's (lib/designer-hierarchy.ts hierarchyHref).
  ['/designer/billing/vouchers/[id]', 'billingVoucher'], ['/designer/hierarchy/[id]', 'project'],
  ['/designer/tech-packs/[id]', 'techPack'], ['/gigs/[id]', 'gig'], ['/graphic-designers/[id]', 'talent'],
  ['/houses/[id]', 'house'], ['/marketplace/shared/[id]', 'sharedListing'], ['/marketplace/[id]', 'listing'],
  ['/merchandise/[collectionId]', 'collection'], ['/students/assignments/[id]', 'assignment'],
  ['/students/moodboards/[id]', 'studentBoard'], ['/admin/pages/[id]', 'cmsPage'], ['/p/[slug]', 'publishedPage'],
  ['/tailor/notes/[id]', 'deskNote'], ['/tailor/proposals/[id]', 'deskProposal'],
  // 0233 · one breakdown version sent for approval. The big-data seed freezes none yet, so a run names this page
  // as not walked ("no breakdownApproval in the seed") until it does.
  ['/breakdown/approvals/[id]', 'breakdownApproval'],
];

/**
 * The records the big-data seed leaves out on purpose, and why: each would reach past the one organisation the sweep
 * fills, into what every other test in the same database lists, or needs a ledger the seed does not keep.
 */
export const NOT_SEEDED: Readonly<Partial<Record<SlotName, string>>> = {
  cmsPage: 'left out on purpose: a CMS page has no organisation, so a seeded one sits in the whole site\'s lists',
  publishedPage: 'left out on purpose: a published CMS page is the whole site\'s, not one organisation\'s',
  gig: 'left out on purpose: a gig is a published lead, which every studio in the database sees',
  sharedListing: 'left out on purpose: a shared listing is published to every studio in the database',
  voucher: 'left out on purpose: a budget voucher is an invoice on a costume\'s ledger, opened with its script',
};

/** Why a slot's page is not opened: the seed's stated reason, or that the record is missing. */
const missingWhy = (slot: SlotName): string => NOT_SEEDED[slot] ?? `no ${slot} in the seed`;

/** A `[param]` deeper in a route, by its name. */
const PARAM_SLOTS: Readonly<Record<string, SlotName>> = {
  '[costumeId]': 'costume', '[key]': 'sceneKey', '[sceneKey]': 'sceneKey', '[shipmentId]': 'shipment',
  '[productId]': 'product', '[bundleId]': 'bundle',
};

/** A link mailed to somebody, opened with a token nobody issued: the page's "this link is not valid" state. */
export const PLACEHOLDER_TOKEN = 'no-break-sweep-placeholder-token';
const TOKEN_ROUTES: ReadonlySet<string> = new Set([
  '/reset/[token]', '/invite/[token]', '/students/join/[token]', '/breakdown/approvals/link/[token]',
  // Not mailed, but opened the same way: an id nobody issued shows the page's "no such website" line.
  '/embed/[siteId]', '/embed/[siteId]/demo',
]);

/** The legal pages (app/legal/[doc]/page.tsx `DOCS`, which is not exported; the unit test holds the two equal). */
export const LEGAL_DOCS: readonly string[] = ['terms', 'privacy', 'refunds', 'cookies'];

/** Components' subjects: the addresses lib/studio.ts's SOON_BUILT says each old Coming-soon page became. */
export const COMPONENT_SUBJECTS: readonly string[] = [...new Set(Object.values(SOON_BUILT)
  .filter((href) => href.startsWith('/components/'))
  .map((href) => href.slice('/components/'.length)))].sort();

/** Patterns that open one page per value of a fixed list. */
const EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  '/components/[subject]': COMPONENT_SUBJECTS,
  '/consult/[service]': CONSULT_KEYS,
  '/studio/[group]': STUDIO_SIDE.map((g) => g.slug),
  '/legal/[doc]': LEGAL_DOCS,
  '/sign-up/[persona]': [...new Set(STUDIO_ROLES.map((r) => r.persona))].sort(),
  '/soon/[slug]': Object.keys(SOON).sort(),
};

/** Why a pattern with an empty expansion is not walked. */
const EMPTY_EXPANSION_WHY: Readonly<Record<string, string>> = {
  '/soon/[slug]': 'nothing is Coming soon (lib/studio.ts SOON is empty); every old address redirects to its page',
};

export type Concrete = { urls: string[] } | { missing: string };

/** The addresses a pattern opens with these records, or what is missing. */
export function concrete(pattern: string, slots: Slots): Concrete {
  const listed = EXPANSIONS[pattern];
  if (listed !== undefined) {
    if (listed.length === 0) return { missing: EMPTY_EXPANSION_WHY[pattern] ?? 'its list of pages is empty' };
    return { urls: listed.map((v) => pattern.replace(/\[[^\]]+\]/, encodeURIComponent(v))) };
  }
  if (TOKEN_ROUTES.has(pattern)) return { urls: [pattern.replace(/\[[^\]]+\]/, PLACEHOLDER_TOKEN)] };
  let url = pattern;
  for (const [prefix, slot] of RECORD_SLOTS) {
    if (url !== prefix && !url.startsWith(`${prefix}/`)) continue;
    const id = slots[slot];
    if (id === undefined || id === '') return { missing: missingWhy(slot) };
    url = prefix.replace(/\[[^\]]+\]/, encodeURIComponent(id)) + url.slice(prefix.length);
    break;
  }
  for (const [param, slot] of Object.entries(PARAM_SLOTS)) {
    if (!url.includes(param)) continue;
    const id = slots[slot];
    if (id === undefined || id === '') return { missing: missingWhy(slot) };
    url = url.replace(param, encodeURIComponent(id));
  }
  return url.includes('[') ? { missing: 'a slot this plan does not know how to fill' } : { urls: [url] };
}

/** The roles swept, by name. A teacher is the designer's frame plus /students/**, which the designer's walk opens. */
export type RoleKind = 'visitor' | 'designer' | 'admin' | 'desk' | 'member' | 'guest';
export interface Role { name: string; kind: RoleKind; persona: string | null; guestAs?: string }

export const ROLES: readonly Role[] = [
  { name: 'visitor', kind: 'visitor', persona: null },
  { name: 'designer', kind: 'designer', persona: null },
  { name: 'platform-admin', kind: 'admin', persona: null },
  { name: 'workshop-desk', kind: 'desk', persona: null },
  { name: 'production-own', kind: 'member', persona: 'production' },
  { name: 'production-invited', kind: 'guest', persona: 'production', guestAs: 'production_house' },
  { name: 'tailor', kind: 'member', persona: 'tailor' },
  { name: 'freelancer', kind: 'member', persona: 'freelancer' },
  { name: 'student', kind: 'member', persona: 'student' },
  { name: 'cast', kind: 'guest', persona: 'cast', guestAs: 'cast' },
  { name: 'crew', kind: 'guest', persona: 'crew', guestAs: 'crew' },
  { name: 'director', kind: 'guest', persona: 'director', guestAs: 'director' },
];

/** Signed out, three pages that refuse rather than render: a studio page's panel, a print refusal, the desk's gate. */
export const VISITOR_REFUSALS: readonly string[] = ['/projects', '/size-universe/print', '/tailor'];

/** A studio page no guest is shown, so the guest's "not open to your role" panel is swept. */
export const GUEST_PROBE = '/budget';

/** An address as the sweep opens it: no `#section` (the page is the same page). */
const bare = (href: string): string => href.split('#')[0] ?? href;

/** The href of a nav key; a key with none is a drift between this plan and lib/nav.ts, so it throws. */
function hrefOfKey(key: string): string {
  const href = navItem(key)?.href;
  if (href === undefined) throw new Error(`no navigation item has the key "${key}"`);
  return href;
}

/**
 * WHAT A ROLE'S FRAME LINKS TO: its side menu, its bar, the pages everyone has, Settings where it may open it, and
 * its home. The same choice studio-roles.spec.ts makes: a role with a list of its own (or any guest) draws that
 * list in the frame; a designer, and a role with no bar of its own, draws his.
 */
export function frameReach(persona: string | null, membership: 'designer' | 'guest'): string[] {
  const guest = membership === 'guest';
  const ownSide = guest || (persona !== null && ROLE_SIDEBARS[persona] !== undefined);
  const side = (ownSide ? toStudioGroups(sidebarFor(persona, membership)) : [...STUDIO_SIDE]).flatMap((g) => g.items.map((i) => i.href));
  const ownBar = guest || (persona !== null && ROLE_MENUS[persona] !== undefined);
  const bar = ownBar
    ? toStudioBar(menuFor(persona, membership)).flatMap((b) => (b.kind === 'link' ? [b.href]
      : b.kind === 'menu' ? [b.menu.home, ...b.menu.items.map((i) => i.href)] : [MENU_RESEARCH.href]))
    : STUDIO_ORDER.flatMap((k) => {
      const m = STUDIO_TOP[k];
      return m === undefined ? [] : [m.home, ...m.items.map((i) => i.href)];
    });
  const everyone = EVERYONE.filter((k) => !guest || GUEST_REACHES.has(k)).map(hrefOfKey);
  const visible = visibleNavKeys(persona, membership);
  const settings = visible === null || visible.has('settings') ? ['/settings'] : [];
  return [...new Set([...side, ...bar, ...everyone, ...settings, homeFor(persona, membership)].map(bare))].sort();
}

/** The portal pages of one production a guest opens, by what the guest was invited as. */
function portalRecords(guestAs: string, slots: Slots): string[] {
  const p = slots.project;
  if (p === undefined) return [];
  const id = encodeURIComponent(p);
  if (guestAs === 'production_house') return [`/portal/house/${id}`];
  if (guestAs === 'cast') {
    const key = slots.sceneKey;
    return [`/portal/cast/${id}`, ...(key === undefined ? [] : [`/portal/cast/${id}/scenes/${encodeURIComponent(key)}`])];
  }
  return [`/portal/looks/${id}`];
}

/** The pattern an address opens, or null when no page.tsx answers it. */
export function patternOf(url: string, all: readonly string[]): string | null {
  const route = decodeURIComponent(url.split(/[?#]/)[0] ?? url);
  const exact = all.find((p) => p === route);
  if (exact !== undefined) return exact;
  // A literal folder wins over a [param] one, as the router resolves it: test the patterns with fewer params first.
  const ranked = [...all].sort((a, b) => (a.match(/\[/g)?.length ?? 0) - (b.match(/\[/g)?.length ?? 0) || a.localeCompare(b));
  return ranked.find((p) => new RegExp(`^${p.replace(/[.*+?^${}()|\\]/g, '\\$&').replace(/\[[^\]]+\]/g, '[^/]+')}$`).test(route)) ?? null;
}

export interface RolePlan { role: Role; urls: string[] }
export interface Plan { roles: RolePlan[]; notWalked: { pattern: string; why: string }[]; patterns: string[] }

/**
 * THE WHOLE PLAN for one seeded organisation. Each role's addresses are sorted and unique; `notWalked` names each
 * pattern the walk leaves out and why.
 */
export function planFor(slots: Slots, all: readonly string[] = patterns()): Plan {
  const byBucket: Record<Bucket, string[]> = { visitor: [], designer: [], admin: [], desk: [] };
  const notWalked: { pattern: string; why: string }[] = [];
  for (const pattern of all) {
    const c = concrete(pattern, slots);
    if ('missing' in c) { notWalked.push({ pattern, why: c.missing }); continue; }
    byBucket[bucketOf(pattern)].push(...c.urls);
  }
  const inBucket = (bucket: Bucket) => (url: string): boolean => {
    const p = patternOf(url, all);
    return p !== null && bucketOf(p) === bucket;
  };
  const roles = ROLES.map((role): RolePlan => {
    const urls: string[] = [];
    switch (role.kind) {
      case 'visitor': urls.push(...byBucket.visitor, ...VISITOR_REFUSALS); break;
      case 'admin': urls.push(...byBucket.admin); break;
      case 'desk': urls.push(...byBucket.desk); break;
      // The designer opens every studio page, and the tab addresses his own frame links to (`?tab=`, `?mod=`).
      case 'designer': urls.push(...byBucket.designer, ...frameReach(null, 'designer').filter(inBucket('designer'))); break;
      case 'member': urls.push(...frameReach(role.persona, 'designer')); break;
      case 'guest': urls.push(...frameReach(role.persona, 'guest'), ...portalRecords(role.guestAs ?? '', slots), GUEST_PROBE); break;
    }
    return { role, urls: [...new Set(urls)].sort() };
  });
  return { roles, notWalked, patterns: [...all] };
}

/** The legal page's own list, read from its source, for the unit test that holds LEGAL_DOCS to it. */
export function legalDocsOnDisk(appDir: string = APP_DIR): string[] {
  const src = readFileSync(path.join(appDir, 'legal', '[doc]', 'page.tsx'), 'utf8');
  const list = /const DOCS = \[([^\]]*)\]/.exec(src)?.[1] ?? '';
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
}
