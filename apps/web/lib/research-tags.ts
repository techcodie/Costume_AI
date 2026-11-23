/**
 * THE RESEARCH PANEL'S TAG TRAY (preview36 `crMenus`, `crTrayHTML`) — data,
 * with no React in it, so a spec can import it.
 *
 * The tray lists the places a piece of research can be tagged to, in the
 * design's three groups:
 *
 *   Left menu   every page of this person's sidebar (lib/role-nav.ts `sidebarFor`)
 *   Top menus   every entry of their Menu bar's dropdowns, "My Library › Closet"
 *   Projects    every production, all of them (`GET /api/projects` reads every page)
 *
 * A tag is an IDENTITY: a page by its navigation key, a production by its id
 * (`research_tags`, migration 0130). A page listed in both the sidebar and a
 * dropdown is one place with two spellings; choosing either chooses it.
 */
import { navItem } from './nav';
import { menuFor, sidebarFor } from './role-nav';

export type TagKind = 'menu' | 'project';
export interface Place { kind: TagKind; ref: string }
export interface TrayEntry extends Place { label: string }
export type TrayGroupName = 'Left menu' | 'Top menus' | 'Projects';
export interface TrayGroup { name: TrayGroupName; entries: TrayEntry[] }

/** The same sentence the API refuses with (`PICK_A_TAG`, apps/api/src/routes/research-tags.ts). */
export const PICK_A_TAG = 'Pick where to tag it — choose menus or projects in the Tag tray.';

export const samePlace = (a: Place, b: Place): boolean => a.kind === b.kind && a.ref === b.ref;
export const placeKey = (p: Place): string => `${p.kind}:${p.ref}`;

/** This persona's sidebar pages and Menu bar dropdown entries (lib/role-nav.ts), in the menus' own order — as preview36's `crMenus` reads its own. */
export function menuGroups(persona: string | null): TrayGroup[] {
  const left: TrayEntry[] = sidebarFor(persona).flatMap((g) => g.items)
    .filter((i) => i.href !== undefined)
    .map((i) => ({ kind: 'menu', ref: i.key, label: i.name }));
  const top: TrayEntry[] = menuFor(persona).flatMap((item) => (item.kind !== 'dropdown' ? [] : item.dropdown.entries
    .map((e) => ({ kind: 'menu' as const, ref: e.key, label: `${item.dropdown.name} › ${e.name}` }))));
  return [{ name: 'Left menu', entries: left }, { name: 'Top menus', entries: top }];
}

/** The three groups, filtered by what is typed in the tray's search (case-insensitive, anywhere in the name). */
export function trayGroups(persona: string | null, projects: readonly { id: string; title: string }[], query: string): TrayGroup[] {
  const q = query.trim().toLowerCase();
  const all: TrayGroup[] = [
    ...menuGroups(persona),
    { name: 'Projects', entries: projects.map((p) => ({ kind: 'project', ref: p.id, label: p.title })) },
  ];
  return all.map((g) => ({ ...g, entries: g.entries.filter((e) => q === '' || e.label.toLowerCase().includes(q)) }));
}

/** A chosen place's name for its pill: a page by its sidebar name first, a production by its title. */
export function placeLabel(p: Place, persona: string | null, projects: readonly { id: string; title: string }[]): string {
  if (p.kind === 'project') return projects.find((x) => x.id === p.ref)?.title ?? 'A production';
  for (const g of menuGroups(persona)) {
    const hit = g.entries.find((e) => e.ref === p.ref);
    if (hit !== undefined) return hit.label;
  }
  /* A page tagged from a menu it has since left (Embroidery Studio, Design Requests, the Library) keeps its name. */
  return navItem(p.ref)?.name ?? p.ref;
}

/** Choose a place, or un-choose it when it is already chosen. */
export function togglePlace(chosen: readonly Place[], p: Place): Place[] {
  return chosen.some((c) => samePlace(c, p)) ? chosen.filter((c) => !samePlace(c, p)) : [...chosen, { kind: p.kind, ref: p.ref }];
}

/** Where a place's tagged research is read in the knowledge base: `?research=project:<id>` or `menu:<key>`. */
export const researchHref = (p: Place): string => `/designer/articles?research=${encodeURIComponent(placeKey(p))}`;

/** `menu:<key>` / `project:<id>` from the address, or null when it is anything else. */
export function readPlace(raw: string | undefined | null): Place | null {
  if (raw === undefined || raw === null) return null;
  const m = /^(menu|project):([A-Za-z0-9-]{1,64})$/.exec(raw);
  return m === null ? null : { kind: m[1] as TagKind, ref: m[2] ?? '' };
}
