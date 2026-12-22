import type { ClassifiedLine, Scene, SceneCharacter } from './types.js';
import { normalizeCharacterName } from './text-utils.js';
import { isDisabled } from './mutation.js';

/**
 * Extensions meaning the character is heard but never seen.
 *
 * `(O.S.)` and `(O.C.)` are NOT here: off-screen and off-camera mean out of
 * frame, not absent. Those characters are in the location and need a costume.
 * `(INTO PHONE)` is a direction to someone we can see, not an extension at all.
 */
export const ABSENT_EXTENSIONS: ReadonlySet<string> = new Set(['V.O.', 'VO', 'VOICE OVER', 'FILTERED', 'FILTER']);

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
    const normalized = normalizeCharacterName(cue);
    if (!normalized) continue;

    const isContinuation =
      line.isContinuation || extensions.some((e) => CONTINUATION_EXTENSIONS.has(e));
    const voiceOnly = extensions.some((e) => ABSENT_EXTENSIONS.has(e));

    // Count the dialogue that belongs to this cue: everything up to the next
    // cue or the end of the scene.
    //
    // Dual dialogue: two speeches side by side, each column complete — its
    // cue at the top, its lines beneath. In reading order the columns
    // interleave, so a dual cue's speech is ITS OWN COLUMN of its own block,
    // and ends with the block. A single-column speech ends where a dual block
    // begins: those lines belong to the block's own cues. `attributeSpeech`
    // in speech.ts applies the same rule line by line.
    const dual = line.dualGroupId !== null && line.column !== null;
    let spoken = 0;
    for (let j = i + 1; j < sceneLines.length; j += 1) {
      const next = sceneLines[j];
      if (!next) break;
      const nextDual = next.dualGroupId !== null && next.column !== null;
      if (dual) {
        if (!nextDual || next.dualGroupId !== line.dualGroupId) break;
        if (next.column !== line.column) continue;
      } else if (nextDual) {
        break;
      }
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

/**
 * The names in a joint cue, or null when the cue is not one.
 *
 * // Two or more characters speaking a line together are cued together:
 * // `ZOE AND KIKI`, `ZOE & KIKI`, `ZOE, KIKI AND LENA`. AND or & is what makes
 * // it joint; a comma alone is not (`SMITH, JR.`).
 */
function jointNames(cue: string): string[] | null {
  if (!/\s(?:AND|&)\s/i.test(cue)) return null;
  const names = cue.split(/\s+(?:AND|&)\s+|\s*,\s*/i).map((n) => n.trim()).filter((n) => n !== '');
  return names.length >= 2 ? names : null;
}

/**
 * Credit each speaker of a joint cue, and drop the joint cue as a person.
 *
 * // `ZOE AND KIKI` printed as a cue means ZOE and KIKI say the line together.
 * // Read as printed it is one more cast member — a costume list gains a person
 * // who does not exist — and the two who spoke are not in the scene.
 *
 * Split ONLY when every name in the cue is independently a SPEAKING cue
 * somewhere in the same script: the script itself vouches that each is a
 * person. A name never cued alone vouches for nothing — `MR. AND MRS. KAPOOR`
 * is one couple, and a name may simply contain AND — so the cue stays as
 * printed and nothing is claimed about it. A name cued alone with only a
 * parenthetical under it is a person, but not evidence that the name is one
 * speaker; it does not vouch either.
 *
 * Each name gains the joint cue in `jointCues`, is `speaking` if the joint cue
 * was, and is present unless the joint cue was voice-only. Its `lineCount`
 * does not take the joint lines (see SceneCharacter.lineCount). A name that
 * also speaks alone in the scene keeps its one entry and its first cue.
 * Scene order stays the order of first cue.
 */
export function creditJointCues(scenes: Scene[]): void {
  if (isDisabled('characters:joint-cue')) return;
  const speakers = new Set<string>();
  for (const scene of scenes) {
    for (const c of scene.characters) {
      if (c.speaking && jointNames(c.cue) === null) speakers.add(c.normalized);
    }
  }

  for (const scene of scenes) {
    const out: SceneCharacter[] = [];
    const byName = new Map<string, SceneCharacter>();
    const add = (c: SceneCharacter): void => {
      const existing = byName.get(c.normalized);
      if (existing === undefined) {
        byName.set(c.normalized, c);
        out.push(c);
        return;
      }
      existing.speaking ||= c.speaking;
      existing.physicallyPresent ||= c.physicallyPresent;
      existing.lineCount += c.lineCount;
      existing.firstLineIndex = Math.min(existing.firstLineIndex, c.firstLineIndex);
      for (const e of c.extensions) if (!existing.extensions.includes(e)) existing.extensions.push(e);
      for (const j of c.jointCues ?? []) {
        existing.jointCues = existing.jointCues ?? [];
        if (!existing.jointCues.includes(j)) existing.jointCues.push(j);
      }
    };

    let split = false;
    for (const c of scene.characters) {
      const names = jointNames(c.cue);
      const parts = names?.map((name) => ({ name, normalized: normalizeCharacterName(name) }));
      if (parts === undefined || !parts.every((p) => p.normalized !== '' && speakers.has(p.normalized))) {
        add(c);
        continue;
      }
      split = true;
      for (const part of parts) {
        add({
          cue: part.name,
          normalized: part.normalized,
          speaking: c.speaking,
          extensions: [...c.extensions],
          physicallyPresent: c.physicallyPresent,
          lineCount: 0,
          firstLineIndex: c.firstLineIndex,
          jointCues: [c.cue],
        });
      }
    }
    if (split) scene.characters = out.sort((a, b) => a.firstLineIndex - b.firstLineIndex);
  }
}
