/**
 * THE SIGN-IN'S FIXED WORDS AND PICTURES (Update 5, Prompt 18; the pack's
 * Appendix D copy deck) — data, with no React in it, so a spec can import it.
 *
 * Nothing here is a fact about anybody's work: the industries are the ones the
 * product is for, and the four feature lines are what the app does today
 * (D31: no "239 countries", no flags — flags are not a fact about the product
 * and Windows draws none). The eight roles' words are the API's (`GET
 * /v1/roles`); only their colours and icons are the web's.
 */
import type { FluentName } from '../components/FluentIcon';
import { HELP } from './help';
import { visibleNavKeys } from './role-nav';
import { SECTION_BANNERS } from './section-banners';

export const INDUSTRIES = ['Hollywood', 'Bollywood', 'Tollywood', 'Kollywood', 'Mollywood', 'Nollywood'] as const;

export const FEATURES: readonly (readonly [FluentName, string])[] = [
  ['clapper-board', 'Plan characters, looks and scenes'],
  ['busts-in-silhouette', 'Collaborate across studios and cast'],
  ['sewing-needle', 'Manage wardrobes, fittings and sizes'],
  ['bar-chart', 'Track production, budgets and delivery'],
];

/** Each role's icon (the HTML's own emoji, as Fluent) and its colour tokens' key. */
export const ROLE_LOOK: Readonly<Record<string, { icon: FluentName; tone: string }>> = {
  production: { icon: 'classical-building', tone: 'house' },
  designer: { icon: 'artist-palette', tone: 'designer' },
  tailor: { icon: 'sewing-needle', tone: 'tailor' },
  freelancer: { icon: 'sparkles', tone: 'freelancer' },
  cast: { icon: 'performing-arts', tone: 'cast' },
  crew: { icon: 'clapper-board', tone: 'crew' },
  director: { icon: 'movie-camera', tone: 'director' },
  student: { icon: 'graduation-cap', tone: 'student' },
};

/**
 * "INSIDE THE STUDIO" — the eight areas the teacher's picture lines up above
 * the roles. Not links (nothing opens before sign-in). Each one's tooltip is
 * the HTML's section banner where that sentence is true (lib/section-banners,
 * D42), else the page's own purpose line (lib/help.ts). Choosing one lights
 * the roles that use it, read from what each role sees (lib/role-nav.ts's
 * ROLE_NAV, where a designer sees everything): `keys` are the nav keys of
 * the area's pages.
 */
export interface StudioArea { key: string; label: string; icon: FluentName; tip: string; keys: readonly string[]; gold?: boolean }

const tip = (banner: string | null, help: string): string =>
  (banner === null ? undefined : SECTION_BANNERS[banner]?.line) ?? HELP[help]?.purpose ?? '';

export const STUDIO_AREAS: readonly StudioArea[] = [
  { key: 'scene', label: 'Scene Studio', icon: 'clapper-board', tip: tip(null, 'scene'), keys: ['scene'] },
  { key: 'design', label: 'Design Studio', icon: 'sparkles', tip: tip(null, 'dh-moodboards'), keys: ['create', 'dh-moodboards'] },
  { key: 'merchandise', label: 'Movie Merchandise', icon: 'shopping-bags', tip: tip(null, 'merchandise'), keys: ['merchandise'] },
  { key: 'community', label: 'Community', icon: 'busts-in-silhouette', tip: tip('graphic-designers', 'graphic-designers'), keys: ['graphic-designers'] },
  { key: 'research', label: 'Costume Research', icon: 'magnifying-glass-tilted-left', tip: tip(null, 'ai-research'), keys: ['ai-research'] },
  { key: 'marketplace', label: 'Marketplace', icon: 'convenience-store', tip: tip('marketplace', 'marketplace'), keys: ['marketplace'] },
  { key: 'content', label: 'Content Studio', icon: 'books', tip: tip(null, 'content-studio'), keys: ['content-studio'] },
  /* A production house accepts or declines proposals in its portal (D36), so the portal counts. */
  { key: 'proposals', label: 'Proposals', icon: 'page-facing-up', tip: tip(null, 'designer-proposal'), keys: ['designer-proposal', 'portal-house'], gold: true },
];

/** The roles that use an area: those whose navigation shows any of its pages. */
export function rolesUsing(area: StudioArea, roleKeys: readonly string[]): Set<string> {
  return new Set(roleKeys.filter((r) => {
    const sees = visibleNavKeys(r);
    return sees === null || area.keys.some((k) => sees.has(k));
  }));
}

/**
 * The navy panel's video (D28), read on the server at request time. Each is a
 * URL on object storage (`brand/hero-<version>.webm`, `.mp4`, `-poster.jpg`;
 * the pack's Appendix G), never a file in the repository. With neither video
 * set, the panel draws the canvas reel instead.
 */
export interface HeroVideo { webm: string | null; mp4: string | null; poster: string | null; credit: string | null }

export function heroVideo(env: Record<string, string | undefined> = process.env): HeroVideo {
  const read = (name: string): string | null => {
    const v = env[name]?.trim();
    return v === undefined || v === '' ? null : v;
  };
  return {
    webm: read('NEXT_PUBLIC_HERO_VIDEO_WEBM'),
    mp4: read('NEXT_PUBLIC_HERO_VIDEO_MP4'),
    poster: read('NEXT_PUBLIC_HERO_POSTER'),
    credit: read('NEXT_PUBLIC_HERO_CREDIT'),
  };
}
