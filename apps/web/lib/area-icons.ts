/**
 * EACH SECTION'S COLOUR ICON, FOR ITS EMPTY STATES (Update 5, Prompt 17.4).
 *
 * "Empty states: the HTML's icons for each section" — preview36's section
 * banners (`SB`) open each section with an emoji, and this is that emoji drawn
 * as its Fluent version, keyed by the sidebar item a page lights. PageShell
 * sets it as `--area-icon` on the page, and `.panel--empty` draws it at 48px,
 * so every empty state in a section carries the section's icon without each
 * screen naming one. A section the banners do not name takes the banners' own
 * fallback, the light bulb. No React here.
 */
import type { FluentName } from '../components/FluentIcon';

export const AREA_ICON: Readonly<Record<string, FluentName>> = {
  designer: 'clapper-board',
  projects: 'film-frames',
  scene: 'scroll',
  'content-studio': 'framed-picture',
  characters: 'performing-arts',
  sizes: 'straight-ruler',
  'size-universe': 'globe-with-meridians',
  houses: 'office-building',
  vendors: 'thread',
  'tailor-requests': 'inbox-tray',
  moodboard: 'pushpin',
  'dh-moodboards': 'pushpin',
  content: 'card-index-dividers',
  'budget-overview': 'money-bag',
  'report-library': 'chart-increasing',
  billing: 'receipt',
  couriers: 'delivery-truck',
  inventory: 'package',
  patterns: 'scissors',
  'dh-articles': 'open-book',
  shop: 'yarn',
  discussion: 'speech-balloon',
  merchandise: 't-shirt',
  'graphic-designers': 'artist-palette',
  marketplace: 'shopping-bags',
  'portal-cast': 'performing-arts',
  'portal-house': 'clapper-board',
  'portal-reviews': 'performing-arts',
  'image-workspace': 'framed-picture',
  transcription: 'play-button',
};

/** The banners' fallback (`SB_FALLBACK`: 💡). */
export const AREA_ICON_FALLBACK: FluentName = 'light-bulb';

export function areaIcon(key: string | undefined): FluentName {
  return (key === undefined ? undefined : AREA_ICON[key]) ?? AREA_ICON_FALLBACK;
}

/**
 * A role-home tile's colour icon (17.4: "role-home tiles"), by where the tile
 * leads — the same icon the area carries everywhere else. A tile to a look
 * review (`looks`, filled in per production) takes the performing arts.
 */
const TILE_ICON: Readonly<Record<string, FluentName>> = {
  houses: 'office-building', projects: 'film-frames', looks: 'performing-arts', budget: 'money-bag',
  reports: 'chart-increasing', designer: 'clapper-board', scene: 'scroll', characters: 'performing-arts',
  vendors: 'thread', 'tailor-requests': 'inbox-tray', measurements: 'straight-ruler',
  marketplace: 'convenience-store', gigs: 'megaphone', 'graphic-designers': 'busts-in-silhouette',
  merchandise: 'shopping-bags', moodboards: 'pushpin', students: 'graduation-cap', 'content-studio': 'books',
};

export function tileIcon(href: string): FluentName {
  const first = href.replace(/^\//, '').split(/[/?#]/)[0] ?? '';
  return TILE_ICON[first] ?? AREA_ICON_FALLBACK;
}
