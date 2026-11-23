/**
 * THE SIDEBAR'S ICON TILES, AS PREVIEW36 DRAWS THEM (the look as preview36
 * draws it, 23–24 November 2026) — data, with no React in it.
 *
 * preview36 puts each sidebar item's icon in a 32px rounded tile of a soft
 * tint (`.sidebar .nav a .ico`, design 6319–6322). The tint is chosen by the
 * item's place in its group's FULL list — `a:nth-of-type(6n+k)`, hidden items
 * included — so the tint an item shows depends on items the reader never
 * sees. Reproducing that by position would give other tints, so each item's
 * tint is written here as preview36 renders it, read from the rendered page
 * for every role (`enterDemo(role)`, each item's computed tile colour; a home
 * item read with another item current, so its own tint shows). `tint` is
 * 1–6, the order of CHROME.tile1…tile6 in lib/tokens.ts.
 *
 * The icon is the Fluent colour icon nearest preview36's emoji
 * (public/icons/fluent). Where preview36 draws a plain symbol rather than an
 * emoji (◐ the portals, ⌂ a role's home, ✦ a student's Styles, ▧ Script
 * Breakdown), the tile carries that symbol, as preview36's does.
 *
 * An item with no entry (the Students workspace's own items, which preview36's
 * student sidebar does not have) takes preview36's own rule instead: the tint
 * of its place in its group, and the line icon NavIcon draws for it.
 */
import type { FluentName } from '../components/FluentIcon';

export type Tint = 1 | 2 | 3 | 4 | 5 | 6;

export interface NavTile {
  /** A Fluent colour icon, or one of preview36's plain symbols. */
  icon: { fluent: FluentName } | { glyph: string };
  tint: Tint;
}

const f = (fluent: FluentName, tint: Tint): NavTile => ({ icon: { fluent }, tint });
const g = (glyph: string, tint: Tint): NavTile => ({ icon: { glyph }, tint });

export const NAV_TILES: Readonly<Record<string, NavTile>> = {
  /* My Space */
  designer: f('classical-building', 1),
  'tailor-requests': f('inbox-tray', 3),
  transcription: f('film-frames', 4),
  projects: f('clapper-board', 5),
  scene: f('film-frames', 6),
  characters: f('performing-arts', 1),
  sizes: f('straight-ruler', 2),
  'size-universe': f('globe-with-meridians', 3),
  discussion: f('speech-balloon', 4),
  'budget-overview': f('bar-chart', 5),
  /* Design Studio / Create */
  'content-studio': f('artist-palette', 1),
  merchandise: f('shopping-bags', 2),
  moodboard: f('framed-picture', 3),
  'dh-moodboards': f('pushpin', 4),
  'dh-made-to-measure': f('triangular-ruler', 5),
  'dh-styling': f('ice', 6),
  'dh-tech-packs': f('package', 1),
  'dh-measurements': f('straight-ruler', 2),
  /* Operations */
  billing: f('receipt', 1),
  couriers: f('delivery-truck', 2),
  inventory: f('package', 3),
  patterns: f('scissors', 4),
  'report-library': f('chart-increasing', 5),
  /* Resources */
  houses: f('office-building', 1),
  vendors: f('thread', 2),
  'dh-articles': f('open-book', 3),
  'dh-clients': f('clapper-board', 4),
  'dh-vendors': f('factory', 5),
  'image-workspace': f('framed-picture', 6),
  /* Inspiration */
  content: f('card-index-dividers', 1),
  settings: f('gear', 2),
  /* The portals and a role's own space */
  'portal-house': f('classical-building', 4),
  'portal-cast': g('◐', 5),
  'portal-reviews': g('◐', 5),
  'role-home': g('⌂', 3),
  'me-gallery': f('framed-picture', 6),
  'me-measurements': f('straight-ruler', 1),
  'me-moodboards': f('pushpin', 2),
  /* The tailor's Workshop */
  'tailor-desk': f('inbox-tray', 3),
  'desk-clientele': f('busts-in-silhouette', 1),
  'desk-gallery': f('framed-picture', 2),
  'desk-vendors': f('factory', 3),
  'desk-proposals': f('page-facing-up', 4),
  'desk-team': f('thread', 5),
  /* A student's Learn, Library and My work */
  'student-assignments': f('clipboard', 1),
  'student-budgeting': f('money-bag', 1),
  'student-patterns': f('scissors', 2),
  'student-prints': f('printer', 3),
  'student-styles': g('✦', 4),
  'student-closet': f('coat', 5),
  'student-moodboards': f('pushpin', 1),
  'student-scene': g('▧', 3),
};

/**
 * One key, two tints: preview36's student sidebar lists My Gallery (the cast's
 * page, `me-gallery`) second in "My work", where it takes the second tint.
 */
const BY_PERSONA: Readonly<Record<string, Readonly<Record<string, Tint>>>> = {
  student: { 'me-gallery': 2 },
};

/** The Students workspace's own items: preview36's nearest emoji, as Fluent icons. Their tint is their place. */
const OWN_ICONS: Readonly<Record<string, FluentName>> = {
  students: 'graduation-cap',
  'student-library': 'books',
  'student-measurements': 'straight-ruler',
  'student-community': 'busts-in-silhouette',
  'student-chat': 'speech-balloon',
  'student-design-requests': 'pencil',
  'student-feedback': 'speech-balloon',
  'student-laws': 'scroll',
  'student-glossary': 'open-book',
  'student-costume': 'thread',
  'student-embroidery': 'sewing-needle',
  'student-merchandise': 't-shirt',
};

/** preview36's rule for an item it does not list: the tint of its place (1-based) in its group. */
export function tintAt(position: number): Tint {
  return ((((position - 1) % 6) + 6) % 6 + 1) as Tint;
}

/** The tile for `key`, drawn for `persona`, at `position` (1-based) in its group. */
export function navTile(key: string, position: number, persona?: string | null): NavTile | { icon: null; tint: Tint } {
  const own = NAV_TILES[key];
  const override = persona == null ? undefined : BY_PERSONA[persona]?.[key];
  if (own !== undefined) return override === undefined ? own : { ...own, tint: override };
  const icon = OWN_ICONS[key];
  return { icon: icon === undefined ? null : { fluent: icon }, tint: tintAt(position) };
}
