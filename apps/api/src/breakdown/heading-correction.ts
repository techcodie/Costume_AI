/**
 * A PERSON'S CORRECTION TO A SCENE HEADING — read, checked and attached.
 *
 * Pure, like the rest of the replay: no database, no clock. Three jobs:
 *
 *   1. `readHeadingRequest` — what a person asked for, checked with the
 *      PARSER'S OWN heading reader. A second set of INT/EXT and time-of-day
 *      rules here would be a second parser, and the two would disagree on the
 *      headings that matter.
 *   2. `correctionFields` — which of those differ from the script, which is
 *      all an entry stores.
 *   3. `attachHeadingCorrections` — at replay, hang the newest entry for each
 *      scene beside the scene, never over it.
 *
 * ── WHY BESIDE AND NOT OVER ──
 *
 * The scene keeps what the parser read in `intExt`, `location` and
 * `timeOfDay`. Every derivation (story day, costume spans, location counts)
 * reads those and so keeps reading the script, and a screen that does not draw
 * a correction shows the script's value WITHOUT a mark — which is true. Written
 * over the fields, a screen that forgot the mark would show a person's value
 * as the script's, and a partially applied marker teaches a reader that an
 * unmarked value is the script's.
 */
import { parseHeading } from '@costume/screenplay-parser';

import { breakdownKeyOf } from './keys.js';
import { resolveSceneKeyIndex } from './orphans.js';
import type {
  BreakdownScene, CorrectHeadingOperation, CorrectedField, HeadingCorrection,
  HeadingFieldCorrection, MergeableScene, Operation,
} from './types.js';

/** The four values the parser's heading reader can give INT/EXT. */
export const INT_EXT_VALUES = ['INT', 'EXT', 'INT/EXT', 'EST'] as const;

/** Longest a corrected place may be. A heading line, not a paragraph. */
export const LOCATION_MAX = 120;

/** The three heading facts, as a correction compares them. Null is "says nothing". */
export interface HeadingValues {
  intExt: string | null;
  /** The whole place: every segment, joined with " - " as a heading prints it. */
  location: string | null;
  timeOfDay: string | null;
}

export type HeadingField = keyof HeadingValues;

/** The script's own heading facts for a scene. */
export function scriptHeadingValues(
  scene: Pick<MergeableScene, 'intExt' | 'locationParts' | 'timeOfDay'>,
): HeadingValues {
  return {
    intExt: scene.intExt,
    location: scene.locationParts.length === 0 ? null : scene.locationParts.join(' - '),
    timeOfDay: scene.timeOfDay,
  };
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** A refusal a person reads. `field` says which box it is about. */
export interface HeadingRefusal {
  ok: false;
  field: HeadingField | null;
  message: string;
}

/**
 * The place a person typed, split the way the parser splits a heading.
 *
 * Read as the place in `INT. <typed>` so the parser's own segmenting decides
 * where the dashes fall. Three things a typed place must not carry, each said
 * in words, because each is a different heading fact that has its own box.
 */
export function readLocation(typed: string): { ok: true; parts: string[] } | HeadingRefusal {
  const text = collapse(typed);
  if (text === '') return { ok: false, field: 'location', message: 'Type the location, or cancel to keep what the script says.' };
  if (text.length > LOCATION_MAX) {
    return { ok: false, field: 'location', message: `A location is at most ${LOCATION_MAX} characters; this one is ${text.length}.` };
  }
  if (parseHeading(text).intExt !== null) {
    return { ok: false, field: 'location', message: 'The location starts with INT or EXT. Choose that in Inside / outside and type only the place.' };
  }
  const read = parseHeading(`INT. ${text}`);
  if (read.time !== null) {
    return {
      ok: false,
      field: 'location',
      message: `The location ends with a time of day (${read.timeOfDayRaw ?? 'a time'}). Choose the time in Time of day and type only the place.`,
    };
  }
  if (read.storyDay !== null) {
    return { ok: false, field: 'location', message: 'The location starts with a story day. Story days are corrected with their own controls; type only the place.' };
  }
  if (read.locationParts.length === 0) {
    return { ok: false, field: 'location', message: 'Type the location, or cancel to keep what the script says.' };
  }
  return { ok: true, parts: read.locationParts };
}

/**
 * A time of day a person chose, as the parser resolves it.
 *
 * Read in the time slot of a heading, so the vocabulary is the parser's and
 * nobody keeps a second list in step with it. Only an ABSOLUTE time is a
 * correction: CONTINUOUS means "the same as the scene before" and LATER means
 * "the parser cannot say" — choosing either would ask the parser to resolve
 * what the person is here to state.
 */
export function readTimeOfDay(typed: string): { ok: true; value: string } | HeadingRefusal {
  const text = collapse(typed).toUpperCase();
  if (text === '') return { ok: false, field: 'timeOfDay', message: 'Choose a time of day, or cancel to keep what the script says.' };
  const read = parseHeading(`INT. PLACE - ${text}`).time;
  if (read === null) {
    return { ok: false, field: 'timeOfDay', message: `${text} is not a time of day the script reader knows. Choose one from the list.` };
  }
  if (read.kind !== 'absolute') {
    return {
      ok: false,
      field: 'timeOfDay',
      message: `${text} does not say what time it is; it points at the scene before. Choose the time it actually is.`,
    };
  }
  return { ok: true, value: read.value };
}

/**
 * What a person asked the heading to say, checked.
 *
 * Every field is the WHOLE desired value — the form sends all three — and null
 * means "says nothing". Clearing a value the script has is refused: the
 * heading prints one, and "nothing" is not a correction of it.
 */
export function readHeadingRequest(
  raw: { intExt?: unknown; location?: unknown; timeOfDay?: unknown },
  script: HeadingValues,
): { ok: true; values: HeadingValues; locationParts: string[] | null } | HeadingRefusal {
  for (const field of ['intExt', 'location', 'timeOfDay'] as const) {
    const value = raw[field];
    if (value !== null && value !== undefined && typeof value !== 'string') {
      return { ok: false, field, message: `${field} must be text or null.` };
    }
  }
  const asked = (value: unknown): string | null =>
    typeof value === 'string' && collapse(value) !== '' ? value : null;

  const intExtAsked = asked(raw.intExt);
  let intExt: string | null = null;
  if (intExtAsked !== null) {
    const upper = collapse(intExtAsked).toUpperCase();
    const known = INT_EXT_VALUES.find((v) => v === upper);
    if (known === undefined) {
      return { ok: false, field: 'intExt', message: 'Inside / outside must be INT, EXT, INT/EXT or EST.' };
    }
    intExt = known;
  } else if (script.intExt !== null) {
    return { ok: false, field: 'intExt', message: `The script says ${script.intExt}. Choose INT, EXT, INT/EXT or EST; it cannot be left empty.` };
  }

  let location: string | null = null;
  let locationParts: string[] | null = null;
  const locationAsked = asked(raw.location);
  if (locationAsked !== null) {
    const read = readLocation(locationAsked);
    if (!read.ok) return read;
    locationParts = read.parts;
    location = read.parts.join(' - ');
  } else if (script.location !== null) {
    return { ok: false, field: 'location', message: 'Type the location, or cancel to keep what the script says.' };
  }

  let timeOfDay: string | null = null;
  const timeAsked = asked(raw.timeOfDay);
  if (timeAsked !== null) {
    const read = readTimeOfDay(timeAsked);
    if (!read.ok) return read;
    timeOfDay = read.value;
  } else if (script.timeOfDay !== null) {
    return { ok: false, field: 'timeOfDay', message: `The script says ${script.timeOfDay}. Choose a time of day; it cannot be left empty.` };
  }

  return { ok: true, values: { intExt, location, timeOfDay }, locationParts };
}

/** The fields of a request that differ from the script — all an entry stores. */
export function correctionFields(
  asked: HeadingValues, script: HeadingValues,
): Partial<Record<HeadingField, HeadingFieldCorrection>> {
  const out: Partial<Record<HeadingField, HeadingFieldCorrection>> = {};
  for (const field of ['intExt', 'location', 'timeOfDay'] as const) {
    const value = asked[field];
    if (value !== null && value !== script[field]) out[field] = { script: script[field], corrected: value };
  }
  return out;
}

/** The fields an entry corrects, in the same shape `correctionFields` returns. */
export function storedFields(op: CorrectHeadingOperation): Partial<Record<HeadingField, HeadingFieldCorrection>> {
  const out: Partial<Record<HeadingField, HeadingFieldCorrection>> = {};
  if (op.intExt !== undefined) out.intExt = op.intExt;
  if (op.location !== undefined) out.location = op.location;
  if (op.timeOfDay !== undefined) out.timeOfDay = op.timeOfDay;
  return out;
}

/**
 * A heading line from its facts, the way a screenplay prints one:
 * `INT. RADIO ROOM - NIGHT`, `INT./EXT. CAR - DAY`.
 *
 * Only ever drawn for a CORRECTED scene. An uncorrected scene shows its own
 * printed heading, which this cannot reproduce exactly — capitals, dashes and a
 * montage prefix are the writer's — and has no reason to.
 */
export function composeHeading(facts: {
  intExt: string | null; storyDay: number | null; parts: readonly string[]; time: string | null;
}): string {
  const prefix = facts.intExt === null ? null : facts.intExt === 'INT/EXT' ? 'INT./EXT.' : `${facts.intExt}.`;
  const head = [prefix, facts.storyDay === null ? null : `DAY ${facts.storyDay}`, facts.parts.join(' - ')]
    .filter((x): x is string => x !== null && x !== '')
    .join(' ');
  if (facts.time === null || facts.time === '') return head;
  return head === '' ? facts.time : `${head} - ${facts.time}`;
}

/** The corrected place's segments, read exactly as the request was. Pure and deterministic, so replay agrees with the write. */
function partsOf(location: string): string[] {
  const read = readLocation(location);
  return read.ok ? read.parts : [collapse(location).toUpperCase()];
}

/**
 * Attach the newest live correction for each scene, beside the scene.
 *
 * `scenes` is the FINAL breakdown — after merges and adds — because a
 * correction names a breakdown scene by its derived key, and that is the list
 * those keys describe. An entry whose key resolves to nothing is skipped HERE
 * and reported by `orphanedOperations` over the same list with the same
 * resolver: one predicate, two halves, so a correction is always either drawn
 * or listed as unresolved, never neither.
 *
 * A field that now equals the script — a newer parse reads it the way the
 * person said — carries no mark; a correction left with no field is none.
 */
export function attachHeadingCorrections<S extends MergeableScene>(
  scenes: BreakdownScene<S>[], live: readonly Operation[],
): { scenes: BreakdownScene<S>[]; applied: number } {
  const newest = new Map<number, { op: Operation; body: CorrectHeadingOperation }>();
  let applied = 0;
  for (const op of live) {
    if (op.body.kind !== 'correct_heading') continue;
    const at = resolveSceneKeyIndex(op.body.sceneKey, scenes);
    if (at < 0) continue;
    newest.set(at, { op, body: op.body });
    applied += 1;
  }
  if (newest.size === 0) return { scenes, applied };

  const out = scenes.slice();
  for (const [at, { op, body }] of newest) {
    const scene = out[at];
    if (scene === undefined) throw new Error(`impossible: correction for scene ${at} resolved past the breakdown`);
    const script = scriptHeadingValues(scene);
    const field = (name: HeadingField): CorrectedField | null => {
      const stored = storedFields(body)[name];
      if (stored === undefined || stored.corrected === script[name]) return null;
      return { script: script[name], corrected: stored.corrected };
    };
    const intExt = field('intExt');
    const place = field('location');
    const timeOfDay = field('timeOfDay');
    if (intExt === null && place === null && timeOfDay === null) continue;

    const location = place === null ? null : { ...place, parts: partsOf(place.corrected) };
    const correction: HeadingCorrection = {
      seq: op.seq,
      createdBy: op.createdBy,
      createdAt: op.createdAt,
      intExt,
      location,
      timeOfDay,
      heading: composeHeading({
        intExt: intExt?.corrected ?? scene.intExt,
        storyDay: parseHeading(scene.slug).storyDay,
        parts: location?.parts ?? scene.locationParts,
        // Uncorrected, the time is what the heading PRINTED, not what it resolved to.
        time: timeOfDay?.corrected ?? scene.timeOfDayRaw,
      }),
      scriptHeading: scene.slug,
    };
    out[at] = { ...scene, headingCorrection: correction };
  }
  return { scenes: out, applied };
}

/**
 * A scene's heading as ONE LINE OF TEXT, for a label a person picks a scene by
 * (a schedule, a call sheet, an email): the corrected heading says it is
 * corrected, so it is never read as what the script prints. The same words as
 * the web's `headingLabel` (apps/web/lib/heading-correction.ts) — a label built
 * here and one built there must not disagree about one scene.
 */
export function headingLabelOf(scene: { slug: string; headingCorrection: HeadingCorrection | null }): string {
  return scene.headingCorrection === null ? scene.slug : `${scene.headingCorrection.heading} (corrected)`;
}

/**
 * Each corrected scene's correction, by its DERIVED key, from a breakdown the
 * replay has already run over. For a view that reads scene ROWS rather than
 * the breakdown (a character's appearances): it looks its rows up here by the
 * key each row derives, never by position or row uuid, so a correction is on
 * the scene it names or on none. A key that names no scene of this breakdown
 * finds nothing — the replay already listed that correction as unresolved.
 *
 * ── A MERGED SCENE'S CORRECTION IS ALSO FOUND BY THE ROW WHOSE HEADING IT IS ──
 *
 * A row is always a PARSED scene (`p:`), and a correction made on a merged
 * scene names it `m:`, so an exact-key lookup found nothing for any row of a
 * merged scene: a character's appearances and search showed the script's
 * heading unmarked while every breakdown view showed the correction. A merged
 * scene's heading IS its first constituent's (`mergeScenes` keeps `first`'s
 * slug, place and time), so that constituent's `p:` key maps to the correction
 * too — and its `scriptHeading` is that row's own slug, so the mark tells the
 * truth there. A later constituent's slug is text inside the merged scene, not
 * its heading, and a person correcting the heading did not correct it: its key
 * finds nothing, and its row shows the script's heading unmarked, which is true.
 */
export function correctionsByKey<S extends MergeableScene>(
  scenes: readonly BreakdownScene<S>[],
): Map<string, HeadingCorrection> {
  const out = new Map<string, HeadingCorrection>();
  for (const s of scenes) {
    if (s.headingCorrection === null) continue;
    out.set(breakdownKeyOf(s), s.headingCorrection);
    const bearer = s.isMerged ? s.mergedFrom?.[0] : undefined;
    if (bearer !== undefined) out.set(`p:${bearer.fingerprint}`, s.headingCorrection);
  }
  return out;
}

/** Does a log hold a heading correction at all? The cheap test before a replay is worth running. */
export function logCorrectsHeadings(log: readonly Operation[]): boolean {
  return log.some((op) => op.body.kind === 'correct_heading');
}
