/**
 * THE LOOK STUDIO'S CONTRACT — sir's 10 December "Scene intelligence & Look studio", Scene Studio's fifth view.
 * Mirrors apps/api/src/routes/look-studio.ts; every write there answers with the whole LookStudio again, so the page
 * shows what its change produced rather than what it hoped.
 */

export const CATEGORIES = [
  ['outerwear', 'Outerwear'], ['top', 'Top / inner'], ['bottom', 'Bottom'],
  ['footwear', 'Footwear'], ['accessories', 'Accessories'], ['colour', 'Colour'],
] as const;
export type Category = (typeof CATEGORIES)[number][0];

export interface LsLook {
  label: string;
  costumeId: string | null;
  rows: Record<Category, string | null>;
  colours: string[];
  fabric: string | null;
  garments: string[];
}
export interface LsCast { characterId: string; name: string; speaking: boolean; lines: number; changeKey: string | null; look: LsLook }
export interface LsScene {
  key: string;
  number: string | null;
  position: number;
  slug: string; intExt: string | null; location: string | null; timeOfDay: string | null;
  mood: { label: string | null; declined: boolean } | null;
  brief: { text: string | null; fake: boolean; model: string } | null;
  story: { happens: string | null; matters: string | null; light: string | null; emotion: string | null; intent: string | null };
  excerpt: { type: string; text: string }[];
  excerptMore: number;
  cast: LsCast[];
}
export interface LsRender {
  id: string; source: 'image_service' | 'sample_art'; modelLabel: string | null; fileId: string;
  triedOn: boolean; triedOnAt: string | null; createdAt: string;
  /** The try-on's picture is the character's photo now (null when not tried on). */
  onCurrentPhoto: boolean | null;
}
export interface LsPrompt {
  id: string; sceneKey: string; characterId: string; lookNumber: number; body: string; edited: boolean;
  locked: boolean; lockedAt: string | null; referenceLabel: string; costumeId: string | null; render: LsRender | null;
}
export interface LsBoardItem { id: string; renderId: string; variant: 'look' | 'box'; promptId: string; sceneKey: string; characterId: string; lookNumber: number; addedAt: string }
export interface LookStudioData {
  script: { id: string; filename: string } | null;
  title: string;
  archived: boolean;
  scenes: LsScene[];
  characters: { id: string; name: string; photo: boolean }[];
  prompts: LsPrompt[];
  board: LsBoardItem[];
}

export type LookStep = 'scenes' | 'costumes' | 'looks' | 'board';
export const STEPS: readonly { key: LookStep; label: string }[] = [
  { key: 'scenes', label: 'Scenes' },
  { key: 'costumes', label: 'Costumes by scene' },
  { key: 'looks', label: 'Looks generated' },
  { key: 'board', label: 'Mood board & share' },
];
export function isStep(v: unknown): v is LookStep {
  return v === 'scenes' || v === 'costumes' || v === 'looks' || v === 'board';
}

/**
 * THE NUMBER A PERSON READS FOR A SCENE. The script's own when it prints one; otherwise our count, marked `#` — on
 * every surface and in every accessible name, never one without the other (CLAUDE.md, a partially applied marker).
 */
export function sceneMark(s: Pick<LsScene, 'number' | 'position'>): string {
  return s.number ?? `#${s.position}`;
}
export function sceneName(s: Pick<LsScene, 'number' | 'position'>): string {
  return `Scene ${sceneMark(s)}`;
}
export const OUR_COUNT = 'Our count — this script prints no scene numbers';

/** "WAR ROOM" from its slug, as his chips print it; the parser's location when it has one. */
export function placeOf(s: Pick<LsScene, 'location' | 'slug'>): string {
  if (s.location !== null && s.location !== '') return s.location;
  return s.slug.replace(/^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|INT\.?|EXT\.?|I\/E\.?)\s+/i, '').split(' - ')[0] ?? s.slug;
}
export function timeWord(t: string | null): string | null {
  if (t === null || t === '') return null;
  return t.charAt(0) + t.slice(1).toLowerCase();
}

/** The prompts of one character in one scene, by look number. */
export function promptsOf(data: LookStudioData, sceneKey: string, characterId: string): LsPrompt[] {
  return data.prompts
    .filter((p) => p.sceneKey === sceneKey && p.characterId === characterId)
    .sort((a, b) => a.lookNumber - b.lookNumber);
}

/** Pictures, all from our own origin (app/api/look-media). */
export const renderSrc = (renderId: string): string => `/api/look-media/render/${renderId}`;
export const tryonSrc = (renderId: string): string => `/api/look-media/tryon/${renderId}`;
export const photoSrc = (characterId: string): string => `/api/look-media/photo/${characterId}`;

export interface LookResult { ok: boolean; status: number; data: LookStudioData | null; error: string | null }

/** One call to the look studio's API, through the production-stamping proxy. */
export async function lookCall(method: 'GET' | 'POST' | 'PATCH', path: string, scriptId: string | null, body?: unknown): Promise<LookResult> {
  const q = scriptId === null ? '' : `${path.includes('?') ? '&' : '?'}script=${encodeURIComponent(scriptId)}`;
  try {
    const res = await fetch(`/api/look-studio${path}${q}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await res.json().catch(() => null)) as (LookStudioData & { error?: unknown; message?: unknown }) | null;
    if (!res.ok) {
      const said = typeof json?.message === 'string' ? json.message : typeof json?.error === 'string' ? json.error : null;
      return { ok: false, status: res.status, data: null, error: said ?? `The studio answered ${res.status}.` };
    }
    return { ok: true, status: res.status, data: json, error: null };
  } catch {
    return { ok: false, status: 0, data: null, error: 'The studio could not be reached. Nothing was changed.' };
  }
}
