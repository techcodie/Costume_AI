/**
 * Formatting for values the parser produces. Every one of these exists because
 * the raw number is wrong to show a costume director.
 */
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
