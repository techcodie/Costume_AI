/**
 * ── A HEADING A PERSON CORRECTED, SAID THE SAME WAY EVERYWHERE ──
 *
 * The API attaches a person's correction BESIDE a scene (`headingCorrection`):
 * the scene's own `intExt`, `location`, `timeOfDay` and `slug` stay what the
 * parser read. Every screen that shows a heading fact asks here for the value
 * to show and whether it is corrected, and draws the "corrected" mark when it
 * is — so the mark cannot be on one screen and missing from the next, and an
 * unmarked value always means the script's.
 *
 * A screen that does not ask here shows the script's value with no mark,
 * which is still true. That is the reason the correction sits beside the parse
 * rather than over it.
 */

/** One corrected heading fact: the value a person set, and what the script says now. */
export interface CorrectedField {
  /** What the script says, or null where it says nothing (the parser read no value). */
  script: string | null;
  corrected: string;
}

/** As the API sends it on a scene and in a breakdown document. */
export interface HeadingCorrection {
  /** The log entry. Absent in a frozen document. */
  seq?: number;
  createdAt?: string;
  intExt: CorrectedField | null;
  location: (CorrectedField & { parts: string[] }) | null;
  timeOfDay: CorrectedField | null;
  /** The heading with the corrections in it. */
  heading: string;
  /** The heading exactly as the script prints it. */
  scriptHeading: string;
}

/**
 * What a scene carries for these helpers. `headingCorrection` is optional: a
 * payload or a frozen version from before corrections existed has no key, and
 * that is read as "not corrected".
 */
export interface Correctable {
  slug: string;
  headingCorrection?: HeadingCorrection | null;
}

export function correctionOf(scene: Correctable): HeadingCorrection | null {
  return scene.headingCorrection ?? null;
}

/** A value to show, whether a person set it, and what the script says. */
export interface Shown {
  value: string | null;
  corrected: boolean;
  /** What the script says. Equal to `value` when not corrected. */
  script: string | null;
}

/** The heading line: the corrected one, or the script's own. */
export function shownHeading(scene: Correctable): Shown & { value: string; script: string } {
  const c = correctionOf(scene);
  return c === null
    ? { value: scene.slug, corrected: false, script: scene.slug }
    : { value: c.heading, corrected: true, script: c.scriptHeading };
}

export function shownIntExt(scene: Correctable & { intExt: string | null }): Shown {
  const c = correctionOf(scene)?.intExt ?? null;
  return c === null ? { value: scene.intExt, corrected: false, script: scene.intExt } : { value: c.corrected, corrected: true, script: c.script };
}

export function shownTime(scene: Correctable & { timeOfDay: string | null }): Shown {
  const c = correctionOf(scene)?.timeOfDay ?? null;
  return c === null ? { value: scene.timeOfDay, corrected: false, script: scene.timeOfDay } : { value: c.corrected, corrected: true, script: c.script };
}

/**
 * What the script says about a corrected time, IN WORDS for the mark. Where
 * the heading printed no time of its own (CONTINUOUS, LATER) and the time was
 * carried from the scene before, it says so — "the script says NIGHT" would
 * put a word in the script's mouth. Null when the time is not corrected.
 */
export function scriptTimeWords(
  scene: Correctable & { timeOfDay: string | null; timeOfDayRaw?: string | null; timeOfDayInherited?: boolean },
): string | null {
  const shown = shownTime(scene);
  if (!shown.corrected) return null;
  if (scene.timeOfDayInherited !== true || shown.script === null) return shown.script;
  const raw = scene.timeOfDayRaw ?? null;
  return raw === null || raw === ''
    ? `${shown.script}, carried from the scene before`
    : `${raw}, read as ${shown.script} from the scene before`;
}

/**
 * The place. `value` is the FIRST segment — what `location` means everywhere
 * on a scene — and `parts` is every segment, for the screens that show them.
 * `script` is the whole place as the script has it, for "the script says".
 */
export function shownLocation(
  scene: Correctable & { location: string | null; locationParts?: readonly string[] },
): Shown & { parts: string[] } {
  const c = correctionOf(scene)?.location ?? null;
  const scriptParts = [...(scene.locationParts ?? (scene.location === null ? [] : [scene.location]))];
  const scriptWhole = scriptParts.length === 0 ? scene.location : scriptParts.join(' - ');
  if (c === null) return { value: scene.location, parts: scriptParts, corrected: false, script: scriptWhole };
  return { value: c.parts[0] ?? c.corrected, parts: c.parts, corrected: true, script: c.script };
}

/** "the script says WAR ROOM", or that it says nothing there. Lower case: it follows a dash. */
export function scriptSays(script: string | null): string {
  return script === null || script === '' ? 'the script says nothing here' : `the script says ${script}`;
}

/** The mark's full sentence, for a tooltip and for paper. */
export function correctedSentence(script: string | null): string {
  return `Corrected by hand — ${scriptSays(script)}`;
}

/**
 * For PLAIN TEXT — a printed sheet, a copied line: the value with the mark
 * written into it, because paper carries no tooltip.
 */
export function withCorrectedText(shown: Shown): string {
  if (shown.value === null) return '';
  return shown.corrected ? `${shown.value} (corrected; ${scriptSays(shown.script)})` : shown.value;
}

/**
 * A scene's heading as ONE LINE OF TEXT for a picker or a label, where there
 * is no room for the script's words: the corrected heading says it is
 * corrected, so it is never read as what the script prints.
 */
export function headingLabel(scene: Correctable): string {
  const shown = shownHeading(scene);
  return shown.corrected ? `${shown.value} (corrected)` : shown.value;
}

/**
 * A scene's PLACE as one line of text — a group name, a chart label — the way
 * `headingLabel` is its heading: the corrected place says it is corrected, so
 * a corrected scene is never counted under the script's place unmarked, nor
 * silently folded into a place the script names. Null where neither the script
 * nor a person names a place.
 */
export function placeLabel(scene: Correctable & { location: string | null; locationParts?: readonly string[] }): string | null {
  const shown = shownLocation(scene);
  if (shown.value === null || shown.value === '') return null;
  return shown.corrected ? `${shown.value} (corrected)` : shown.value;
}

/** Does any of these scenes carry a correction? For a printed key: explain a mark only where one is drawn. */
export function anyCorrected(scenes: readonly Correctable[]): boolean {
  return scenes.some((s) => correctionOf(s) !== null);
}
