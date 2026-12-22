/**
 * Formatting for values the parser produces. Every one of these exists because
 * the raw number is wrong to show a costume director.
 */
import type { Framing } from '@costume/screenplay-parser/speech';

import type { Scene } from './api';

/**
 * Eighths as the industry writes them: 26 -> "3 2/8", 8 -> "1", 3 -> "3/8".
 *
 * A page is 8/8. Nobody in a production office says "26 eighths", and a
 * breakdown that does marks the tool as built by someone outside the industry.
 * Minimum is 1: every scene occupies at least one eighth even if it is a line.
 */
export function formatEighths(eighths: number | null): string | null {
  if (eighths === null || eighths <= 0) return null;
  const whole = Math.floor(eighths / 8);
  const part = eighths % 8;
  if (whole === 0) return `${part}/8`;
  if (part === 0) return `${whole}`;
  return `${whole} ${part}/8`;
}

/**
 * Page range, PRINTED numbers preferred and physical as the fallback.
 *
 * The two spaces disagree routinely and must never be reconciled: an extract
 * beginning on printed page 22 has pageStart 1. The physical index is for
 * arithmetic; the printed number is what a human looks for when you tell them
 * where to turn. So the printed one is what gets shown.
 */
export function formatPages(scene: Scene): { text: string; printed: boolean } | null {
  const ps = scene.printedPageStart;
  const pe = scene.printedPageEnd;
  if (ps !== null && ps !== '') {
    return { text: pe !== null && pe !== '' && pe !== ps ? `${ps}–${pe}` : ps, printed: true };
  }
  if (scene.pageStart === null) return null;
  const end = scene.pageEnd;
  return {
    text: end !== null && end !== scene.pageStart ? `${scene.pageStart}–${end}` : `${scene.pageStart}`,
    printed: false,
  };
}

/**
 * Time of day, showing the raw form when normalisation lost something.
 *
 * "NIGHT · MAGIC HOUR" rather than "NIGHT". A costume decision turns on magic
 * hour in a way it does not on dusk, and a scene printed CONTINUOUS must still
 * read CONTINUOUS on a breakdown even though the resolved value says NIGHT.
 */
export function formatTimeOfDay(scene: Scene): { text: string; inherited: boolean } | null {
  const resolved = scene.timeOfDay;
  const raw = scene.timeOfDayRaw;
  if (resolved === null && raw === null) return null;
  if (resolved === null) return { text: raw ?? '', inherited: scene.timeOfDayInherited };
  const differs = raw !== null && raw.toUpperCase() !== resolved.toUpperCase();
  return {
    text: differs ? `${resolved} · ${raw}` : resolved,
    inherited: scene.timeOfDayInherited,
  };
}

/** Setting line: "INT. WAR ROOM". Location alone is not enough to schedule from. */
export function formatSetting(scene: Scene): string | null {
  const parts = [scene.intExt, scene.location].filter((p): p is string => p !== null && p !== '');
  return parts.length === 0 ? null : parts.join('. ');
}

export const SCENE_KIND_LABEL: Record<string, string> = {
  montage: 'MONTAGE',
  series_of_shots: 'SERIES OF SHOTS',
  intercut: 'INTERCUT',
};

/**
 * Split a scene's cast into who needs a costume and who does not.
 *
 * A (V.O.) character is heard, not seen, and needs nothing made. "5 detected"
 * cannot express that two of them are voices — and a costume supervisor
 * budgeting from that number orders two costumes nobody wears.
 * (O.S.) counts as PRESENT: off-screen means out of frame, not absent.
 */
export function splitCast(scene: Scene): { present: string[]; voiceOnly: string[] } {
  const present: string[] = [];
  const voiceOnly: string[] = [];
  for (const c of scene.characters) {
    (c.physicallyPresent ? present : voiceOnly).push(c.cue);
  }
  return { present, voiceOnly };
}

/**
 * How a cast member is shown in a scene, in the words every screen prints
 * (`characterFraming` decides it, from the scene's cues).
 *
 * `physicallyPresent` is "needs a costume here", and (O.S.) rightly says yes —
 * but it is not "seen". Printing "on camera" for every present character put
 * a voice from down the corridor in shot. `unread` is the true, partial answer
 * when the lines that would decide it are not there: in the scene, framing not
 * read — never a guess at which.
 */
export const FRAMING_LABEL: Record<Framing, string> = {
  'on-camera': 'on camera',
  'off-screen': 'heard off-screen',
  voice: 'heard, not seen',
  unread: 'in the scene, framing not read',
};

/*
 * ── ONE DATE FORMAT FOR THE WHOLE PRODUCT ──
 *
 * The product showed three at once. Revision History rendered
 * `2026-09-16 15:35 UTC`; the printed master rendered `9/16/2026, 9:21:35 PM`;
 * the measurements form rendered `9/7/2026` on the server and `07/09/2026` in
 * the browser — which is also a React hydration error, because the two do not
 * match and React throws the subtree away and rebuilds it.
 *
 * TWO SEPARATE PROBLEMS, and only one of them is about consistency:
 *
 *   1. AMBIGUITY. `9/7/2026` is 7 September in one office and 9 July in
 *      another. A costume breakdown is read alongside a call sheet by people in
 *      different countries, and a date that means two things is worse than no
 *      date. `HistoryPage` had already reasoned this out and its format is the
 *      one adopted here.
 *
 *   2. HYDRATION. `toLocaleDateString()` with no arguments asks the RUNTIME for
 *      its locale and zone. Node answers one way and the browser another, so
 *      server HTML and first client render differ by construction. Pinning the
 *      format is what makes them identical; there is no argument to
 *      `toLocaleDateString` that fixes it, because the zone is genuinely
 *      unknown to the server.
 *
 * So: ISO order, UTC, labelled as UTC. Sortable, unambiguous in every locale,
 * and identical on both sides of hydration.
 *
 * NOT A SILENT LOCAL TIME. A reader in Mumbai seeing `15:35` with no zone will
 * read it as their own, and be five and a half hours out. The label is the
 * point, not decoration.
 *
 * `DraftPicker` deliberately does something else — it renders UTC first and
 * re-renders in the reader's own zone after mount, with the zone named in both
 * states. That is a live control rather than a record, and its own comment sets
 * out the reasoning. Records are the thing this function is for.
 */

/** An unparseable timestamp, returned verbatim rather than as "Invalid Date". */
function readable(iso: string): Date | null {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** `2026-09-16 15:35 UTC` — for a record with a meaningful time of day. */
export function utcDateTime(iso: string): string {
  const at = readable(iso);
  if (at === null) return iso;
  const s = at.toISOString();
  return `${s.slice(0, 10)} ${s.slice(11, 16)} UTC`;
}

/**
 * THE ONE SPELLING, ON PAPER, OF "THIS NUMBER IS OUR COUNT, NOT THE
 * PRODUCTION'S": every printed breakdown sheet and the approval document put it
 * beside a scene or page number derived from position. The print spelled it
 * three ways — "(our count)", "(position)", "(pos)" — and a reader who has
 * learned one spelling reads another as a different fact.
 */
export const OUR_COUNT_MARK = '(our count)';

/** What a scene the script left unnumbered says, in a script that numbers its scenes: on the frame and on paper. */
export const NO_NUMBER = 'no number';

/**
 * A scene's number ON PAPER, by the scheme the frame uses (lib/scene-frame.ts
 * `frameLabel`), from the breakdown export's `identifier` and `identifierFrom`:
 *
 * - printed: as printed;
 * - a script that numbers no scene: our count, with OUR_COUNT_MARK;
 * - a scene left unnumbered in a script that numbers its scenes: NO_NUMBER.
 *   Our count there reads as a printed number and can equal one: a scene
 *   inserted unnumbered after scene 12 is the 13th, beside the scene printed 13.
 */
export function paperSceneNumber(
  scene: { identifier: string; identifierFrom: 'printed' | 'position' },
  scriptNumbersScenes: boolean,
): { text: string; mark: string | null } {
  if (scene.identifierFrom === 'printed') return { text: scene.identifier, mark: null };
  if (scriptNumbersScenes) return { text: NO_NUMBER, mark: null };
  return { text: scene.identifier, mark: OUR_COUNT_MARK };
}

/** Does any scene of this breakdown carry a printed number? Read from its own scenes. */
export function numbersAnyScene(scenes: readonly { identifierFrom: 'printed' | 'position' }[]): boolean {
  return scenes.some((s) => s.identifierFrom === 'printed');
}

/** `paperSceneNumber` as one string: "12", "12 (our count)", "no number". `gap` sits between number and mark. */
export function paperSceneText(
  scene: { identifier: string; identifierFrom: 'printed' | 'position' },
  scriptNumbersScenes: boolean,
  gap = ' ',
): string {
  const n = paperSceneNumber(scene, scriptNumbersScenes);
  return n.mark === null ? n.text : `${n.text}${gap}${n.mark}`;
}

/** `2026-09-16` — where the time of day carries nothing a reader would use. */
export function utcDate(iso: string): string {
  const at = readable(iso);
  if (at === null) return iso;
  return at.toISOString().slice(0, 10);
}

/*
 * ── WHERE A SCENE ROW CAME FROM, FROM ITS KEY ──
 *
 * The scene key is the product's identity for a scene and it already encodes
 * this: `p:` parsed out of the document, `m:` two or more scenes merged by
 * hand, `a:` a scene added by hand. Nothing else needs to be stored or passed
 * around to know which of the three a row is.
 *
 * NULL FOR A PARSED SCENE, deliberately. Almost every row is parsed, and
 * marking all of them would bury the two that are not — a marker earns its
 * place by being rare. The rule this serves is the opposite one: a marker must
 * appear EVERYWHERE the fact appears, so every surface that prints a scene row
 * calls this rather than deciding for itself.
 *
 * An unrecognised prefix returns null rather than guessing. A key shape nobody
 * has seen before is not evidence that a human made the scene.
 */
export function sceneOriginLabel(key: string | null | undefined): string | null {
  if (typeof key !== 'string') return null;
  if (key.startsWith('a:')) return 'added by hand';
  if (key.startsWith('m:')) return 'merged by hand';
  return null;
}
