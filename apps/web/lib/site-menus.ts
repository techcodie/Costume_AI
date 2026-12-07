/**
 * THE STUDIO'S MENUS AS SIR'S CMS ARRANGES THEM (0169; his Menus and pages).
 *
 * The menus are the app's code (lib/studio.ts: STUDIO_TOP, STUDIO_SIDE, and
 * the utility links StudioShell draws). The CMS stores only what an admin
 * changed over them, keyed by the CODE KEY each item stands for, so a link,
 * its address and its test id (`menu-<k>`, `nav-<key>`, `studio-…`) stay the
 * code's:
 *
 *   - ORDER, LABEL, SHOWN — his arrows, Rename and switch;
 *   - DELETED — a code item kept as removed (the public read says hidden);
 *   - ADDED — an item with no code behind it opens the CMS page linked to it,
 *     and is listed only while that page is published.
 *
 * Nothing stored is the code, exactly. An item the code gains after the admin
 * arranged the menus is drawn at the end of its list until the Menus page
 * next stores it; an item the code drops is not drawn, whatever was stored.
 * When the read fails, the code is drawn: the menus never disappear because
 * the API did not answer.
 *
 * ── THE ROLES' OWN LISTS ──
 *
 * His menus are a costume designer's, and so is the frame a production house,
 * a freelancer, a cast member and anyone without a role draw (lib/role-nav.ts
 * gives them his bar). A tailor's, a student's and an invited guest's lists
 * are their own (preview36's), with their own order and labels. On those the
 * admin's HIDE and RENAME apply wherever the same key appears — hidden from
 * users means hidden from every user — and his ORDER and ADDED items do not:
 * those are arrangements of his designer's menus, not of a role's.
 */
import type { StudioBarItem } from '../components/studio/StudioShell';
import { STUDIO_LEFT, STUDIO_PASTELS, STUDIO_RIGHT, STUDIO_SIDE, STUDIO_TOP, type StudioGroup, type StudioItem } from './studio';

/** One row of GET /v1/site/menus: a code item (`key`) or one the admin added (`key` null, opening `href`). */
export interface SiteRow { id: string; key: string | null; label: string | null; hidden: boolean; href: string | null }
export interface SiteGroupRow extends SiteRow { items: SiteRow[] }
export interface SiteMenus { top: SiteRow[]; utility: SiteRow[]; side: SiteGroupRow[] }

/** His top menu as his CMS lists it: the bar's eight with Costume AI Research between them (`rs`). */
export const TOP_KEYS: readonly string[] = [...STUDIO_LEFT, 'rs', ...STUDIO_RIGHT];
export const RESEARCH_KEY = 'rs';
export const RESEARCH_LABEL = 'Costume AI Research';

/** His utility links (top right), in StudioShell's order. */
export const UTILITY = [
  { k: 'support', label: 'Support' }, { k: 'lead', label: 'Post a lead' }, { k: 'prop', label: 'Send proposal' },
  { k: 'lib', label: 'My Library' }, { k: 'notepad', label: 'Notepad' }, { k: 'reg', label: 'Register' },
] as const;
export type UtilityKey = (typeof UTILITY)[number]['k'];

/** His notes beside an item (DB.topMenu's `note`): how the frame draws it. */
export const MENU_NOTES: Readonly<Record<string, string>> = { rs: 'Centre, pastel gradient button' };

/** The code's own label for a stored row's key. */
export function codeLabel(menu: 'top' | 'utility' | 'group' | 'item', key: string): string {
  if (menu === 'top') return key === RESEARCH_KEY ? RESEARCH_LABEL : STUDIO_TOP[key]?.n ?? key;
  if (menu === 'utility') return UTILITY.find((u) => u.k === key)?.label ?? key;
  if (menu === 'group') return STUDIO_SIDE.find((g) => g.slug === key)?.n ?? key;
  return STUDIO_SIDE.flatMap((g) => g.items).find((i) => i.key === key)?.label ?? key;
}

/** What the Menus page sends to store the code's menus (keys only: the code keeps its labels and addresses). */
export function codeCatalogue(): { top: string[]; utility: string[]; side: { key: string; items: string[] }[] } {
  return {
    top: [...TOP_KEYS],
    utility: UTILITY.map((u) => u.k),
    side: STUDIO_SIDE.map((g) => ({ key: g.slug, items: g.items.map((i) => i.key) })),
  };
}

const isRow = (x: unknown): x is SiteRow => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['id'] === 'string' && (r['key'] === null || typeof r['key'] === 'string') && (r['label'] === null || typeof r['label'] === 'string')
    && typeof r['hidden'] === 'boolean' && (r['href'] === null || typeof r['href'] === 'string');
};

/** The API's answer, checked; null when it is not the shape (then the code is drawn). */
export function asSiteMenus(raw: unknown): SiteMenus | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const rows = (v: unknown): SiteRow[] | null => (Array.isArray(v) && v.every(isRow) ? v : null);
  const top = rows(o['top']), utility = rows(o['utility']);
  const side = Array.isArray(o['side']) && (o['side'] as unknown[]).every((g) => isRow(g) && rows((g as unknown as Record<string, unknown>)['items']) !== null)
    ? o['side'] as SiteGroupRow[] : null;
  return top === null || utility === null || side === null ? null : { top, utility, side };
}

/**
 * The stored order over the code's list: shown rows in their order (a code
 * item with its label), then any code item nothing stored mentions.
 */
function arrange<C extends { key: string }, T>(
  code: readonly C[], rows: readonly SiteRow[], fromCode: (c: C, label: string | null) => T, added: (id: string, label: string, href: string) => T,
): T[] {
  if (rows.length === 0) return code.map((c) => fromCode(c, null));
  const byKey = new Map(code.map((c) => [c.key, c] as const));
  const stored = new Set(rows.flatMap((r) => (r.key === null ? [] : [r.key])));
  const out: T[] = [];
  for (const r of rows) {
    if (r.hidden) continue;
    if (r.key !== null) {
      const c = byKey.get(r.key);
      if (c !== undefined) out.push(fromCode(c, r.label));
    } else if (r.label !== null && r.href !== null) {
      out.push(added(r.id, r.label, r.href));
    }
  }
  for (const c of code) if (!stored.has(c.key)) out.push(fromCode(c, null));
  return out;
}

export type TopEntry =
  | { kind: 'menu'; k: string; label: string }
  | { kind: 'research'; label: string }
  | { kind: 'link'; id: string; label: string; href: string };
export type UtilityEntry =
  | { kind: 'code'; k: UtilityKey; label: string }
  | { kind: 'link'; id: string; label: string; href: string };
/** His top bar and utility links, as drawn: the order, the labels, what is shown. */
export interface Frame { top: readonly TopEntry[]; utility: readonly UtilityEntry[] }

/** A short, stable test id for an item the admin added. */
export const addedKey = (id: string): string => `cms-${id.slice(0, 8)}`;

export function frameOf(site: SiteMenus | null): Frame {
  const top = arrange(TOP_KEYS.map((key) => ({ key })), site?.top ?? [],
    (c, label): TopEntry => (c.key === RESEARCH_KEY ? { kind: 'research', label: label ?? RESEARCH_LABEL } : { kind: 'menu', k: c.key, label: label ?? codeLabel('top', c.key) }),
    (id, label, href): TopEntry => ({ kind: 'link', id, label, href }));
  const utility = arrange(UTILITY.map((u) => ({ key: u.k, label: u.label })), site?.utility ?? [],
    (c, label): UtilityEntry => ({ kind: 'code', k: c.key, label: label ?? c.label }),
    (id, label, href): UtilityEntry => ({ kind: 'link', id, label, href }));
  return { top, utility };
}

/** The code's frame, exactly: what is drawn when nothing is stored or the read failed. */
export const CODE_FRAME: Frame = frameOf(null);

/** His side menu (a designer's), as arranged. Groups left with nothing to show are not drawn. */
export function arrangeSide(code: readonly StudioGroup[], site: SiteMenus | null): StudioGroup[] {
  const rows = site?.side ?? [];
  if (rows.length === 0) return [...code];
  const placed = new Set(rows.flatMap((g) => g.items.flatMap((i) => (i.key === null ? [] : [i.key]))));
  const groupsPlaced = new Set(rows.flatMap((g) => (g.key === null ? [] : [g.key])));
  const codeItems = new Map(code.flatMap((g) => g.items.map((i) => [i.key, i] as const)));
  const byslug = new Map(code.map((g) => [g.slug, g] as const));
  const itemsOf = (g: SiteGroupRow, home: StudioGroup | undefined): StudioItem[] => [
    ...g.items.flatMap((r): StudioItem[] => {
      if (r.hidden) return [];
      if (r.key !== null) {
        const it = codeItems.get(r.key);
        return it === undefined ? [] : [r.label === null ? it : { ...it, label: r.label }];
      }
      return r.label === null || r.href === null ? [] : [{ label: r.label, icon: 'arrow', caption: '', href: r.href, key: addedKey(r.id) }];
    }),
    // An item the code gained since the admin arranged the menus: at the end of its own group.
    ...(home?.items ?? []).filter((i) => !placed.has(i.key)),
  ];
  let added = 0;
  const out: StudioGroup[] = [];
  for (const g of rows) {
    if (g.hidden) continue;
    if (g.key !== null) {
      const home = byslug.get(g.key);
      if (home !== undefined) out.push({ ...home, n: g.label ?? home.n, items: itemsOf(g, home) });
      continue;
    }
    const pastel = STUDIO_PASTELS[added % STUDIO_PASTELS.length];
    added += 1;
    if (g.label === null || pastel === undefined) continue;
    out.push({ n: g.label, slug: addedKey(g.id), i: pastel.i, c: pastel.c, bg: pastel.bg, cap: '', items: itemsOf(g, undefined), hub: false });
  }
  // A group the code gained since: at the end.
  for (const home of code) if (!groupsPlaced.has(home.slug)) out.push(home);
  return out.filter((g) => g.items.length > 0);
}

/** The admin's hides and renames by key, for the lists that are a role's own. */
function overrides(site: SiteMenus | null): { hiddenItems: Set<string>; hiddenGroups: Set<string>; itemLabel: Map<string, string>; groupLabel: Map<string, string> } {
  const hiddenItems = new Set<string>(), hiddenGroups = new Set<string>(), itemLabel = new Map<string, string>(), groupLabel = new Map<string, string>();
  for (const r of [...(site?.top ?? []), ...(site?.side ?? []).flatMap((g) => g.items)]) {
    if (r.key === null) continue;
    if (r.hidden) hiddenItems.add(r.key); else if (r.label !== null) itemLabel.set(r.key, r.label);
  }
  for (const g of site?.side ?? []) {
    if (g.key === null) continue;
    if (g.hidden) hiddenGroups.add(g.key); else if (g.label !== null) groupLabel.set(g.key, g.label);
  }
  return { hiddenItems, hiddenGroups, itemLabel, groupLabel };
}

/** A role's own side menu with the admin's hides and renames. */
export function applyToRoleGroups(groups: readonly StudioGroup[], site: SiteMenus | null): StudioGroup[] {
  const o = overrides(site);
  return groups
    .filter((g) => !o.hiddenGroups.has(g.slug))
    .map((g) => ({
      ...g,
      n: o.groupLabel.get(g.slug) ?? g.n,
      items: g.items.filter((i) => !o.hiddenItems.has(i.key)).map((i) => {
        const l = o.itemLabel.get(i.key);
        return l === undefined ? i : { ...i, label: l };
      }),
    }))
    .filter((g) => g.items.length > 0);
}

/** A role's own bar with the admin's hides and renames. */
export function applyToRoleBar(bar: readonly StudioBarItem[], site: SiteMenus | null): StudioBarItem[] {
  const o = overrides(site);
  return bar.flatMap((b): StudioBarItem[] => {
    const key = b.kind === 'research' ? RESEARCH_KEY : b.kind === 'menu' ? b.menu.k : b.key;
    if (o.hiddenItems.has(key)) return [];
    const l = o.itemLabel.get(key);
    if (l === undefined || b.kind === 'research') return [b];
    return b.kind === 'menu' ? [{ ...b, menu: { ...b.menu, n: l } }] : [{ ...b, label: l }];
  });
}
