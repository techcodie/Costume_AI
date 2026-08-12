import type { ClassifiedLine, SceneCharacter } from './types.js';
import { normalizeName } from './text-utils.js';

/**
 * Extensions meaning the character is heard but never seen.
 *
 * `(O.S.)` and `(O.C.)` are NOT here: off-screen and off-camera mean out of
 * frame, not absent. Those characters are in the location and need a costume.
 * `(INTO PHONE)` is a direction to someone we can see, not an extension at all.
 */
const ABSENT_EXTENSIONS = new Set(['V.O.', 'VO', 'VOICE OVER', 'FILTERED', 'FILTER']);

/** Marks a speech resuming, not a new appearance. */
const CONTINUATION_EXTENSIONS = new Set(["CONT'D", 'CONTD', 'CONTINUED']);

interface CueParts {
  cue: string;
  extensions: string[];
}

/** Split `CAPT. VIKTORIA (V.O.) (CONT'D)` into its name and its extensions. */
export function parseCue(text: string): CueParts {
  const extensions: string[] = [];
  const cue = text
    .replace(/\(([^)]*)\)/g, (_match, inner: string) => {
      const value = inner.trim().toUpperCase();
      if (value) extensions.push(value);
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { cue, extensions };
}

/**
 * Build the character roster for one scene from its 'character' lines only.
 *
 * Names in action prose are deliberately ignored. A costume breakdown built
 * from prose mentions invents appearances, and an invented appearance is
 * indistinguishable from a real one by the time it reaches a fitting.
 */
export function extractCharacters(sceneLines: ClassifiedLine[]): SceneCharacter[] {
  interface Accumulator {
    cue: string;
    normalized: string;
    extensions: Set<string>;
    /** True once any appearance in this scene is NOT voice-only. */
    seenPresent: boolean;
    lineCount: number;
    firstLineIndex: number;
  }
  const byName = new Map<string, Accumulator>();

  for (let i = 0; i < sceneLines.length; i += 1) {
    const line = sceneLines[i];
    if (!line || line.type !== 'character') continue;

    const { cue, extensions } = parseCue(line.text);
    if (!cue) continue;
    const normalized = normalizeName(cue);
    if (!normalized) continue;

    const isContinuation =
      line.isContinuation || extensions.some((e) => CONTINUATION_EXTENSIONS.has(e));
    const voiceOnly = extensions.some((e) => ABSENT_EXTENSIONS.has(e));

    // Count the dialogue that belongs to this cue: everything up to the next
    // cue or the end of the scene.
    let spoken = 0;
    for (let j = i + 1; j < sceneLines.length; j += 1) {
      const next = sceneLines[j];
      if (!next) break;
      if (next.type === 'character' || next.type === 'slugline') break;
      if (next.type === 'dialogue') spoken += 1;
    }

    const existing = byName.get(normalized);
    if (existing) {
      for (const e of extensions) existing.extensions.add(e);
      if (!voiceOnly) existing.seenPresent = true;
      existing.lineCount += spoken;
      continue;
    }
    byName.set(normalized, {
      cue,
      normalized,
      extensions: new Set(extensions),
      seenPresent: !voiceOnly,
      lineCount: spoken,
      firstLineIndex: line.index,
    });
    // A (CONT'D) cue that opens a scene is still that character's first
    // appearance in it; the flag only prevents double-counting, it never
    // suppresses the character.
    void isContinuation;
  }

  return [...byName.values()].map((entry) => ({
    cue: entry.cue,
    normalized: entry.normalized,
    speaking: entry.lineCount > 0,
    extensions: [...entry.extensions],
    physicallyPresent: entry.seenPresent,
    lineCount: entry.lineCount,
    firstLineIndex: entry.firstLineIndex,
  }));
}
