/**
 * ── ✎ EDIT SCENE: THE FORM'S LOGIC, AND THE ONE CALL IT MAKES ──
 *
 * Sir's 10 December Scene Studio has an "Edit scene" form: inside / outside,
 * location, time of day, story day, the scene text and its characters. Ours
 * corrects the HEADING FACTS — inside / outside, location, time of day — as a
 * logged correction (`correct_heading`) that sits beside what the parser read,
 * so every screen can say "corrected — the script says …" and Undo takes it
 * back. The text, the number and the cast are the script's and the parser's,
 * and are not edited here; story day has its own corrections.
 *
 * Pure apart from `saveHeadingCorrection`, which takes its `fetch` as an
 * argument, so all of it is testable without a browser.
 *
 * The SERVER is the authority on what is acceptable: it reads the request with
 * the parser's own heading reader. The checks here are the same sentences,
 * caught before a round trip; anything they miss the server refuses in words.
 */
import { shownIntExt, shownLocation, shownTime, type Correctable } from './heading-correction';

/** The four values the parser can read INT/EXT as. */
export const INT_EXT_CHOICES = ['INT', 'EXT', 'INT/EXT', 'EST'] as const;

/**
 * The times of day the parser reads as STATED (its absolute vocabulary). Not
 * CONTINUOUS or LATER: those point at the scene before, and a correction
 * states the time. The API test `heading-correction.test.ts` holds every one of
 * these to the parser's reading.
 */
export const TIME_CHOICES = [
  'DAY', 'NIGHT', 'DAWN', 'DUSK', 'MORNING', 'AFTERNOON', 'EVENING',
  'MIDNIGHT', 'NOON', 'SUNRISE', 'SUNSET', 'MAGIC HOUR', 'PRE-DAWN',
] as const;

/** Longest a place may be — the server's figure. */
export const LOCATION_MAX = 120;

export type EditField = 'intExt' | 'location' | 'timeOfDay';

/** What the three boxes hold. An empty string is "nothing chosen". */
export interface EditSceneValues {
  intExt: string;
  location: string;
  timeOfDay: string;
}

/** What the script says for each. Null where the parser read nothing. */
export interface EditSceneScript {
  intExt: string | null;
  location: string | null;
  timeOfDay: string | null;
}

type EditableScene = Correctable & {
  intExt: string | null;
  location: string | null;
  locationParts: readonly string[];
  timeOfDay: string | null;
};

/** The boxes, filled with what the scene shows now: a correction if there is one, else the script. */
export function initialValues(scene: EditableScene): EditSceneValues {
  const place = shownLocation(scene);
  return {
    intExt: shownIntExt(scene).value ?? '',
    location: place.parts.join(' - '),
    timeOfDay: shownTime(scene).value ?? '',
  };
}

/** What the script itself says, whatever is corrected. */
export function scriptValues(scene: EditableScene): EditSceneScript {
  return {
    intExt: shownIntExt(scene).script,
    location: shownLocation(scene).script,
    timeOfDay: shownTime(scene).script,
  };
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const norm = (text: string): string => collapse(text).toUpperCase();

/** A refusal a person reads, and which box it is about. */
export interface EditSceneError {
  field: EditField | null;
  message: string;
}

/** Words the parser takes as a time in a heading's last segment, for the early check. */
const TIME_WORDS = new Set<string>([...TIME_CHOICES, 'CONTINUOUS', 'LATER', 'SAME', 'SAME TIME', 'MOMENTS LATER']);

/**
 * The same refusals the server makes, in the same words, before a round trip.
 * Null when the boxes are fine to send.
 */
export function validateEditScene(values: EditSceneValues, script: EditSceneScript): EditSceneError | null {
  if (values.intExt === '' && script.intExt !== null) {
    return { field: 'intExt', message: `The script says ${script.intExt}. Choose INT, EXT, INT/EXT or EST; it cannot be left empty.` };
  }
  if (values.intExt !== '' && !(INT_EXT_CHOICES as readonly string[]).includes(norm(values.intExt))) {
    return { field: 'intExt', message: 'Inside / outside must be INT, EXT, INT/EXT or EST.' };
  }
  const place = collapse(values.location);
  if (place === '' && script.location !== null) {
    return { field: 'location', message: 'Type the location, or cancel to keep what the script says.' };
  }
  if (place.length > LOCATION_MAX) {
    return { field: 'location', message: `A location is at most ${LOCATION_MAX} characters; this one is ${place.length}.` };
  }
  if (/^(?:INT|EXT|EST|I\s*\/\s*E)\b/i.test(place)) {
    return { field: 'location', message: 'The location starts with INT or EXT. Choose that in Inside / outside and type only the place.' };
  }
  const last = place.split(/\s+-\s*|\s*-\s+/).pop() ?? '';
  const lastWord = norm(last.replace(/\([^)]*\)/g, ''));
  if (place.includes('-') && TIME_WORDS.has(lastWord)) {
    return {
      field: 'location',
      message: `The location ends with a time of day (${collapse(last)}). Choose the time in Time of day and type only the place.`,
    };
  }
  if (values.timeOfDay === '' && script.timeOfDay !== null) {
    return { field: 'timeOfDay', message: `The script says ${script.timeOfDay}. Choose a time of day; it cannot be left empty.` };
  }
  return null;
}

/** True when the boxes say what the scene already shows. Compared as the server reads them. */
export function isUnchanged(values: EditSceneValues, shown: EditSceneValues): boolean {
  return norm(values.intExt) === norm(shown.intExt)
    && norm(values.location) === norm(shown.location)
    && norm(values.timeOfDay) === norm(shown.timeOfDay);
}

/**
 * The request. The WHOLE heading the person wants; the server stores only what
 * differs from the script. A type, not an interface, so the page's Undo can
 * keep it as the plain record it keeps every other request as.
 */
export type EditScenePayload = {
  kind: 'correct_heading';
  sceneId: string;
  intExt: string | null;
  location: string | null;
  timeOfDay: string | null;
};

export function editScenePayload(sceneId: string, values: EditSceneValues): EditScenePayload {
  const orNull = (text: string): string | null => (collapse(text) === '' ? null : collapse(text));
  return {
    kind: 'correct_heading',
    sceneId,
    intExt: orNull(values.intExt),
    location: orNull(values.location),
    timeOfDay: orNull(values.timeOfDay),
  };
}

/** "Use the script's heading": the script's own values, which the server records as no correction. */
export function restorePayload(sceneId: string, script: EditSceneScript): EditScenePayload {
  return { kind: 'correct_heading', sceneId, intExt: script.intExt, location: script.location, timeOfDay: script.timeOfDay };
}

export type SaveResult =
  | { ok: true; out: unknown }
  | { ok: false; field: EditField | null; message: string };

/**
 * POST the correction. The server's own words come back on a refusal — a
 * friendlier sentence written here would be a second explanation of a rule
 * this code does not implement.
 */
export async function saveHeadingCorrection(
  scriptId: string,
  payload: EditScenePayload,
  fetcher: typeof fetch = fetch,
): Promise<SaveResult> {
  let response: Response;
  try {
    response = await fetcher(`/api/scripts/${scriptId}/operations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    return { ok: false, field: null, message: `The correction was not saved: ${error instanceof Error ? error.message : String(error)}` };
  }
  const out: unknown = await response.json().catch(() => ({}));
  if (response.ok) return { ok: true, out };
  const body = (typeof out === 'object' && out !== null ? out : {}) as { message?: unknown; error?: unknown; field?: unknown };
  const field = body.field === 'intExt' || body.field === 'location' || body.field === 'timeOfDay' ? body.field : null;
  const message = typeof body.message === 'string' ? body.message
    : typeof body.error === 'string' ? body.error
      : `The correction was refused (${response.status}).`;
  return { ok: false, field, message };
}

/**
 * Which story day a scene falls in, from the derivation the page already runs
 * — or null when the script gives none. Found by the day's RANGE, never by
 * counting.
 */
export function storyDayAt(
  days: readonly { index: number; startsAtScene: number; endsAtScene: number }[],
  sceneIndex: number,
): number | null {
  if (sceneIndex < 0) return null;
  return days.find((d) => d.startsAtScene <= sceneIndex && sceneIndex <= d.endsAtScene)?.index ?? null;
}

/**
 * The places already in this script, for the location box to offer: each
 * scene's place as the page shows it, once each, in the order the script
 * first reaches it. Added scenes are not the script's and are left out.
 */
export function placesIn(scenes: readonly (EditableScene & { origin?: string })[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const scene of scenes) {
    if (scene.origin === 'added') continue;
    const place = shownLocation(scene).parts.join(' - ');
    if (place === '' || seen.has(place)) continue;
    seen.add(place);
    out.push(place);
  }
  return out;
}
