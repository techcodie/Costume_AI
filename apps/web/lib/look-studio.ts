/**
 * THE LOOK STUDIO'S CONTRACT — sir's 10 December "Scene intelligence & Look studio", Scene Studio's fifth view.
 * Mirrors apps/api/src/routes/look-studio.ts; every write there answers with the whole LookStudio again, so the page
 * shows what its change produced rather than what it hoped.
 */
import { kindBadge, madeOn } from './board-generations';
import { changedByHand, refusedPointOf } from './prompt-points';
import { NO_NUMBER } from './format';
import { scriptTimeWords, shownLocation, shownTime, withCorrectedText, type HeadingCorrection, type Shown } from './heading-correction';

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
  /** The garments the costume's look lists, each with its newest picture. Empty when there is no look yet. */
  wardrobe: LsGarment[];
}
/** One garment a costume's look lists (src/routes/look-studio.ts LsGarment). `item` is null when the entry names several. */
export interface LsGarment {
  item: string | null; label: string;
  /** Its newest picture, and which of that picture's prompt points a person changed (0239). */
  picture: { id: string; model: string; createdAt: string; pointsChanged: string[] } | null;
}
export interface LsCast {
  characterId: string; name: string; speaking: boolean; lines: number; changeKey: string | null;
  /** The span's id (src/routes/look-studio.ts LsCast): what the costume's look and garment pictures are stored and drawn under. */
  costumeKey: string | null;
  look: LsLook;
}
export interface LsScene {
  key: string;
  number: string | null;
  position: number;
  slug: string; intExt: string | null; location: string | null; timeOfDay: string | null;
  /**
   * `slug`/`intExt`/`location`/`timeOfDay` are the script's; a person's correction rides beside them (✎ Edit scene).
   * Optional: an older payload has none, read as "not corrected".
   */
  headingCorrection?: HeadingCorrection | null; locationParts?: string[]; timeOfDayRaw?: string | null; timeOfDayInherited?: boolean;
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
  /** Does the script print a number for any scene? From the API, over its whole breakdown. */
  numbersScenes: boolean;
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
export function sceneMark(s: Pick<LsScene, 'number' | 'position'>, numbersScenes: boolean): string {
  // The frame's scheme (lib/scene-frame.ts frameLabel): in a script that numbers its scenes, `#N` would
  // read as a printed number and could equal one, so an unnumbered scene there says NO_NUMBER.
  if (s.number !== null) return s.number;
  return numbersScenes ? NO_NUMBER : `#${s.position}`;
}
export function sceneName(s: Pick<LsScene, 'number' | 'position'>, numbersScenes: boolean): string {
  return s.number === null && numbersScenes ? `Scene with ${NO_NUMBER}` : `Scene ${sceneMark(s, numbersScenes)}`;
}
/** Is this scene's mark our count, the one place OUR_COUNT is said? */
export function sceneMarkIsOurs(s: Pick<LsScene, 'number'>, numbersScenes: boolean): boolean {
  return s.number === null && !numbersScenes;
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

/** The place as the page shows it: the one a person corrected (`shownLocation`), else `placeOf`. */
export function placeShown(s: Pick<LsScene, 'location' | 'slug' | 'locationParts' | 'headingCorrection'>): Shown {
  const fixed = shownLocation(s);
  return fixed.corrected ? fixed : { value: placeOf(s), corrected: false, script: placeOf(s) };
}
/** The time as the page shows it (`timeWord`), the corrected one when a person corrected it; `script` is what the mark says. */
export function timeShown(s: Pick<LsScene, 'slug' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited' | 'headingCorrection'>): Shown {
  const t = shownTime(s);
  return { value: timeWord(t.value), corrected: t.corrected, script: t.corrected ? scriptTimeWords(s) : timeWord(t.script) };
}
/** A scene chip's small line, as plain text: a corrected place or time carries its mark in words. */
export function chipLine(s: Pick<LsScene, 'location' | 'slug' | 'locationParts' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited' | 'headingCorrection'>): string {
  const time = timeShown(s);
  return `${withCorrectedText(placeShown(s))}${time.value === null ? '' : ` · ${withCorrectedText(time)}`}`;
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

/* ── a garment the costume's look lists, drawn on its own ─────────────────── */

/**
 * A garment picture's caption, which is also its alt text: what kind of picture it is (a model drew it, or it is the
 * fake's sample), of what, and the day it was made — the same words for the eye and the ear.
 */
export function garmentCaption(label: string, picture: { model: string; createdAt: string; pointsChanged: readonly string[] }): string {
  return [kindBadge(picture), label, madeOn(picture.createdAt), changedByHand(picture.pointsChanged.length)].filter((s) => s !== '').join(' · ');
}

/** The garment button's words: drawing, a first picture, or another. */
export function garmentAction(hasPicture: boolean, drawing: boolean): string {
  if (drawing) return 'Drawing…';
  return hasPicture ? 'Draw it again' : 'Draw this garment';
}

/**
 * No answer came back, or only a gateway's (a proxy that stopped waiting, or the web app failing to reach the API).
 * The picture may still have been drawn and kept, so this never says nothing was made: the studio is read again, and
 * a picture that was kept shows.
 */
export const GARMENT_NO_ANSWER = 'No answer came back, so whether a picture was made is not known. The studio is read again to show it if it was.';

/** Why a garment was not drawn, in the server's own sentence when it gave one. */
export function garmentRefusal(status: number, body: unknown): string {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  for (const k of ['message', 'detail', 'error'] as const) {
    const v = b[k];
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  // A server error with none of the API's own words is a gateway's: what happened behind it is not known.
  if (status >= 500) return GARMENT_NO_ANSWER;
  return `The picture could not be made (the server answered ${status}).`;
}

/**
 * One garment drawn through the costume page's own route (POST /v1/scripts/:id/images), which checks the garment is
 * in the costume's look, builds the prompt and records the spend. `points` are a person's words for some of the
 * prompt's points (0239), by key; none is the record's own prompt. The answer is ok, or the reason in plain words —
 * and, when the API refused one point, which, so the screen can mark it.
 */
export async function drawGarment(
  scriptId: string, costumeKey: string, item: string, points: readonly { key: string; text: string }[] = [],
): Promise<{ ok: true } | { ok: false; error: string; point: { key: string; message: string } | null; stale: boolean }> {
  try {
    const res = await fetch(`/api/scripts/${encodeURIComponent(scriptId)}/images`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(points.length === 0 ? { costumeKey, item } : { costumeKey, item, points }),
    });
    if (res.ok) return { ok: true };
    const body: unknown = await res.json().catch(() => null);
    const code = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['error'] : null;
    return { ok: false, error: garmentRefusal(res.status, body), point: refusedPointOf(body), stale: code === 'point_not_on_garment' };
  } catch {
    return { ok: false, error: GARMENT_NO_ANSWER, point: null, stale: false };
  }
}
