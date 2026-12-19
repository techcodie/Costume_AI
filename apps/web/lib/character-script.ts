/**
 * ONE CHARACTER'S SCRIPT — their scenes, and their lines inside them.
 *
 * ── EVERY FACT HERE IS THE PARSER'S ──
 *
 * Who is in a scene is the scene's cast, which the parser wrote from character
 * cues. Which lines are theirs is `attributeSpeech`, the parser's own rule,
 * held by `speech-agrees-with-the-roster.test.ts` to the line counts the
 * parser stored — so the highlighted lines and the numbers printed above them
 * cannot come from two different rules. Nothing in this file asks a model, and
 * nothing in it reads names out of action prose.
 *
 * ── AND IT SAYS WHAT IT CANNOT SEE ──
 *
 * A character who is in a scene and never speaks has no cue, so the parser
 * cannot place them there. Detecting that from prose was measured and parked
 * (docs/parser-design.md §7). The page built on this says so in words rather
 * than letting a list of speaking scenes pass for every scene a person is in.
 *
 * ── IDENTITY ──
 *
 * A character is keyed by `cueIdentity` — the same normalised name the parser's
 * roster is keyed by — so `VESNA (CONT'D)` and `VESNA` are one person and the
 * key in a link means the same thing the Characters page means by it. Scenes
 * are addressed by their id, never by where they sit in a list.
 */
import { attributeSpeech, cueIdentity, cueName } from '@costume/screenplay-parser/speech';

import type { BodyElement, Scene } from './api';
import { storyDayLabel, type BreakdownExport } from './breakdown-export';
import { frameLabel, type FrameLabel } from './scene-frame';

/** One person in this draft, as the script shows them. */
export interface ScriptCharacter {
  /** The roster key. What a link carries and what every lookup matches on. */
  key: string;
  /** The name as first printed, extensions removed — what a reader calls them. */
  name: string;
  /** Every scene they have a cue in, by id, in document order. */
  sceneIds: string[];
  /** Of those, the scenes where every cue of theirs is (V.O.) — heard, not seen. */
  voiceOnlySceneIds: string[];
  /** Dialogue lines, by the parser's rule. Parentheticals are not lines. */
  lines: number;
  /** Every cue as printed, extensions and all: `VESNA (V.O.)`, `VESNA (CONT'D)`. */
  spellings: string[];
}

/** One line of a scene, with whose speech it is part of. */
export interface ScriptLine {
  element: BodyElement;
  /** The roster key of the speaker, or null for action, transitions and on-screen text. */
  speaker: string | null;
}

/** One of the character's scenes, ready to read. */
export interface CharacterScene {
  scene: Scene;
  lines: ScriptLine[];
  /** Their dialogue lines in this scene. */
  dialogue: number;
  /** Every cue of theirs here is (V.O.): heard, never seen — no costume needed in this scene. */
  voiceOnly: boolean;
  /** Everyone else with a cue in this scene, as printed. */
  others: string[];
}

/**
 * Consecutive lines grouped by whether they are the character's, so a speech
 * can be marked as ONE block — the way a part is highlighted on paper — rather
 * than as a stripe per printed line. Order is untouched; nothing is merged.
 */
export function runsOf<T>(
  items: readonly T[], mine: (item: T, at: number) => boolean,
): { mine: boolean; items: { item: T; at: number }[] }[] {
  const runs: { mine: boolean; items: { item: T; at: number }[] }[] = [];
  items.forEach((item, at) => {
    const isMine = mine(item, at);
    const last = runs[runs.length - 1];
    if (last !== undefined && last.mine === isMine) last.items.push({ item, at });
    else runs.push({ mine: isMine, items: [{ item, at }] });
  });
  return runs;
}

/**
 * A scene's number, as printed — or OUR count, marked as ours.
 *
 * One function for every place a scene is named on the character pages: a
 * heading, a jump list, a chart column. A `#` on one and not the other would
 * teach a reader that an unmarked number is the production's, and a spec
 * script prints none.
 */
export function sceneLabel(
  scene: Scene,
  /** Does this script print a number for any scene? (lib/scene-frame.ts `printsSceneNumbers`) */
  numbered: boolean,
): FrameLabel {
  // The frame's scheme, so a scene reads the same here as in Scene Studio. Where the script numbers its scenes, one
  // it left unnumbered says "no number": `#N` there would claim the script prints none, and N can equal the next
  // printed number (a heading inserted after scene 12 is the 13th scene, beside the scene printed 13).
  return frameLabel(scene, numbered);
}

/** The scene's lines with the parser's attribution beside each. */
export function scriptLines(scene: Scene): ScriptLine[] {
  const speakers = attributeSpeech(scene.bodyElements);
  return scene.bodyElements.map((element, i) => ({ element, speaker: speakers[i] ?? null }));
}

/**
 * Who is in a scene, keyed: its cast (written by the parser from cues) UNION
 * any cue the stored lines carry.
 *
 * The union is deliberate. For a parsed scene the two are the same set — the
 * agreement test proves it on the corpus — but if they ever differed, taking
 * one would hide a scene from somebody's script, and a missing scene is the
 * failure a costume director never forgives. A merged scene carries both
 * halves' casts, and its lines are both halves' lines, so the same holds.
 *
 * EXCEPT A JOINT CUE THE PARSER SPLIT. `VESNA AND DRAGUTIN MILOSAVLJEVIC` keeps
 * its lines (attributeSpeech gives them to the joint cue, not to either name),
 * but the parser credited both names and stored the joint cue on each of them
 * in `jointCues`. Added back from the lines it would be one more person on the
 * costume list, somebody who does not exist. A joint cue the parser did NOT
 * split is stored as printed, as a cast member, and is not in any `jointCues`.
 */
function castOf(scene: Scene, lines: readonly ScriptLine[]): Map<string, { name: string; present: boolean }> {
  const cast = new Map<string, { name: string; present: boolean }>();
  const credited = new Set<string>();
  for (const c of scene.characters) {
    const key = cueIdentity(c.cue);
    if (key !== null) cast.set(key, { name: c.cue, present: c.physicallyPresent });
    for (const joint of c.jointCues) {
      const jointKey = cueIdentity(joint);
      if (jointKey !== null) credited.add(jointKey);
    }
  }
  for (const line of lines) {
    if (line.element.type !== 'character' || line.speaker === null) continue;
    if (credited.has(line.speaker)) continue;
    if (!cast.has(line.speaker)) {
      // Not in the stored cast, so the parser's presence flag is not available.
      // Counted as PRESENT: assuming a voice would drop a costume nobody costed.
      const printed = cueName(line.element.text);
      cast.set(line.speaker, { name: printed === '' ? line.speaker : printed, present: true });
    }
  }
  return cast;
}

/**
 * Everybody with a cue anywhere in the draft.
 *
 * Ordered by how much of the script they carry — scenes, then lines — and then
 * by first appearance, so the leads come first and a tie keeps the script's
 * own order rather than an alphabet's.
 */
export function charactersOf(scenes: readonly Scene[]): ScriptCharacter[] {
  const byKey = new Map<string, ScriptCharacter & { first: number }>();
  scenes.forEach((scene, at) => {
    const lines = scriptLines(scene);
    const cast = castOf(scene, lines);
    for (const [key, who] of cast) {
      let entry = byKey.get(key);
      if (entry === undefined) {
        entry = {
          key, name: who.name, sceneIds: [], voiceOnlySceneIds: [],
          lines: 0, spellings: [], first: at,
        };
        byKey.set(key, entry);
      }
      entry.sceneIds.push(scene.id);
      if (!who.present) entry.voiceOnlySceneIds.push(scene.id);
    }
    for (const line of lines) {
      if (line.speaker === null) continue;
      const entry = byKey.get(line.speaker);
      if (entry === undefined) continue;
      if (line.element.type === 'dialogue') entry.lines += 1;
      if (line.element.type === 'character' && !entry.spellings.includes(line.element.text.trim())) {
        entry.spellings.push(line.element.text.trim());
      }
    }
  });
  return [...byKey.values()]
    .sort((a, b) => b.sceneIds.length - a.sceneIds.length || b.lines - a.lines || a.first - b.first)
    .map(({ first: _first, ...character }) => character);
}

/** One person's part in one scene. */
export interface Appearance {
  /** As printed, extensions removed. */
  name: string;
  /** False when every cue of theirs here is (V.O.) — heard, not seen. */
  present: boolean;
  /** Their dialogue lines here, by the parser's rule. */
  dialogue: number;
}

/**
 * Everybody with a cue in one scene, keyed by roster key — the same cast and
 * the same line rule `scenesFor` reads, computed once per scene rather than
 * once per scene per person.
 */
export function appearancesIn(scene: Scene): Map<string, Appearance> {
  const lines = scriptLines(scene);
  const out = new Map<string, Appearance>();
  for (const [key, who] of castOf(scene, lines)) {
    out.set(key, { name: who.name, present: who.present, dialogue: 0 });
  }
  for (const line of lines) {
    if (line.element.type !== 'dialogue' || line.speaker === null) continue;
    const entry = out.get(line.speaker);
    if (entry !== undefined) entry.dialogue += 1;
  }
  return out;
}

/** The character's scenes, in document order, each with its lines and who else speaks. */
export function scenesFor(scenes: readonly Scene[], key: string): CharacterScene[] {
  const out: CharacterScene[] = [];
  for (const scene of scenes) {
    const lines = scriptLines(scene);
    const cast = castOf(scene, lines);
    const me = cast.get(key);
    if (me === undefined) continue;
    out.push({
      scene,
      lines,
      dialogue: lines.filter((l) => l.speaker === key && l.element.type === 'dialogue').length,
      voiceOnly: !me.present,
      others: [...cast].filter(([k]) => k !== key).map(([, who]) => who.name),
    });
  }
  return out;
}

/**
 * THE CUE SCRIPT: only their speeches, each with the line that cues it.
 *
 * An actor learning a part works from exactly this — their own speeches and
 * the last line spoken before each one — and a costume director reading for
 * one person wants the same thing with the noise taken out. It is the scene's
 * own lines, filtered; nothing is reworded or summarised.
 *
 * A speech is a run of lines with the same speaker. Action between two runs of
 * the same person's dialogue splits them, because on the page it does too.
 */
/** At most this many words of the speech before theirs. A cue is the end of a speech, not all of it. */
const CUE_WORDS = 24;

export type CueEntry =
  /**
   * The end of the speech before theirs, by `name` (as printed, extensions
   * removed). Its dialogue lines are joined with a space — they are one speech
   * wrapped across printed lines — and cut to the last words, with `trimmed`
   * saying so, so an excerpt never reads as the whole speech.
   */
  | { kind: 'cue'; name: string; text: string; trimmed: boolean }
  | { kind: 'mine'; lines: ScriptLine[] }
  /** Something in the scene was left out here. Said, so a cut never reads as continuous. */
  | { kind: 'gap' };

export function cueScript(lines: readonly ScriptLine[], key: string): CueEntry[] {
  // Runs of consecutive lines that share a non-null speaker.
  const runs: { speaker: string | null; lines: ScriptLine[] }[] = [];
  for (const line of lines) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.speaker === line.speaker && line.speaker !== null) {
      last.lines.push(line);
    } else {
      runs.push({ speaker: line.speaker, lines: [line] });
    }
  }
  const out: CueEntry[] = [];
  /** The last run already on the page, so nothing is shown twice. */
  let shownUpTo = -1;
  runs.forEach((run, i) => {
    if (run.speaker !== key) return;
    // The cue: the last spoken line of the nearest earlier speech, if nothing
    // of theirs came between. Action is skipped over; another speech stops it.
    let cueAt = -1;
    let cue: CueEntry | null = null;
    for (let j = i - 1; j > shownUpTo; j -= 1) {
      const before = runs[j];
      if (before === undefined || before.speaker === null) continue;
      const words = before.lines
        .filter((l) => l.element.type === 'dialogue')
        .map((l) => l.element.text.trim())
        .join(' ')
        .split(/\s+/)
        .filter((w) => w !== '');
      if (words.length > 0) {
        const cueLine = before.lines.find((l) => l.element.type === 'character');
        const name = cueLine === undefined ? before.speaker : cueName(cueLine.element.text);
        cue = {
          kind: 'cue',
          name: name === '' ? before.speaker : name,
          text: words.slice(-CUE_WORDS).join(' '),
          trimmed: words.length > CUE_WORDS,
        };
        cueAt = j;
      }
      break;
    }
    if (cue !== null) {
      if (cueAt > shownUpTo + 1) out.push({ kind: 'gap' });
      out.push(cue);
      if (i > cueAt + 1) out.push({ kind: 'gap' });
    } else if (i > shownUpTo + 1) {
      out.push({ kind: 'gap' });
    }
    out.push({ kind: 'mine', lines: run.lines });
    shownUpTo = i;
  });
  if (out.length > 0 && shownUpTo < runs.length - 1) out.push({ kind: 'gap' });
  return out;
}

/* ── costume changes and story days, from the breakdown export ─────────── */

/** One character's costume change, as it covers one scene. */
export interface SceneCostume {
  /** The change's own key. Two scenes in one change share it. */
  key: string;
  /** This character's Nth change, in document order — OUR numbering, not the production's. */
  ordinal: number;
  ofTotal: number;
  /** This scene is where the change begins. */
  startsHere: boolean;
  /** Whether any garment has been described for it yet. */
  described: boolean;
}

/** What the breakdown says about one scene, beyond its text. */
export interface SceneCostumeFacts {
  /** Day 3 — its number, its label, and how it was arrived at; null where nothing fixes a time. */
  storyDay: { index: number; day: string; provenance: string } | null;
  /** Roster key -> the change covering this scene for that character. */
  costumes: Record<string, SceneCostume>;
}

export interface CostumeFacts {
  /** By scene ID — the breakdown's own, the same ids the scenes listing carries. */
  scenes: Record<string, SceneCostumeFacts>;
  /** How many headings printed a time at all — owed wherever a story day is shown. */
  headingsTimed: BreakdownExport['headingsTimed'];
}

/**
 * The export, cut down to what a character's script shows and keyed for it.
 *
 * ── THE SAME CHANGES THE COSTUME PLOT PRINTS ──
 *
 * Not re-derived. The breakdown export is what the master sheet and the
 * per-character costume plot print from, so a character's script cannot
 * number their changes differently from the plot on the desk beside it. Run
 * on the server, so the browser is sent a few numbers per scene rather than
 * every garment in the production.
 *
 * A costume names its character as the cue was spelled; `cueIdentity` turns
 * that into the roster key everything on the page matches on.
 */
export function costumeFactsFrom(data: BreakdownExport): CostumeFacts {
  const scenes: Record<string, SceneCostumeFacts> = {};
  for (const scene of data.scenes) {
    const costumes: Record<string, SceneCostume> = {};
    for (const costume of scene.costumes) {
      const who = cueIdentity(costume.character);
      if (who === null) continue;
      costumes[who] = {
        key: costume.key,
        ordinal: costume.ordinal,
        ofTotal: costume.ofTotal,
        startsHere: costume.isFirstScene,
        described: costume.described,
      };
    }
    // The label from the helper both printed sheets use, so a day reads the same everywhere.
    const label = storyDayLabel(scene.storyDay);
    scenes[scene.id] = {
      storyDay: scene.storyDay === null || label === null
        ? null
        : { index: scene.storyDay.index, day: label.day, provenance: label.provenance },
      costumes,
    };
  }
  return { scenes, headingsTimed: data.headingsTimed };
}
