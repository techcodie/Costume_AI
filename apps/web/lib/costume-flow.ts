/**
 * THE COSTUME FLOW — who wears which costume in which scene, across the script.
 *
 * The prototype's Scene Studio had a "Shot-by-Shot Costume Flow" tab: five
 * stock photographs labelled SH-01 to SH-05 with invented timecodes. A script
 * has no shots and no timecodes, so that tab is not what is built here. What a
 * script DOES have is scenes in order, the people who speak in each, and the
 * places a costume changes — and a costume department plans from exactly that
 * grid: one row per character, one column per scene, a costume in each cell.
 *
 * ── NOTHING HERE IS NEW ──
 *
 * Every fact is read from something that already exists, so the chart cannot
 * disagree with the screens beside it:
 *
 *   who is in a scene     the parser's cast and cues (`appearancesIn`)
 *   costume N of M        the breakdown export — the numbering the costume
 *                         plot prints and the character script shows
 *   the story day         the same export, with its provenance
 *   why a costume starts  the span's own rule, from the budget payload, worded
 *                         by lib/costume-rules — the costume page's words
 *
 * Nothing is matched by position. Scenes are addressed by id, people by roster
 * key, costumes by their span key.
 *
 * ── AND IT SAYS WHAT IT CANNOT SEE ──
 *
 * A character in a scene without a line has no cue, so the parser cannot put
 * them in that column (docs/parser-design.md §7). An empty cell means "no
 * cue here", never "not in the scene", and the page says so.
 */
import type { Scene } from './api';
import {
  appearancesIn, charactersOf, sceneLabel, type CostumeFacts,
} from './character-script';
import { startedBy } from './costume-rules';
import { headingLabel, shownTime } from './heading-correction';
import { printsSceneNumbers } from './scene-frame';

/**
 * A heading's time, as light. The parser normalises a heading's time to one of
 * a closed set (`ABSOLUTE` in packages/screenplay-parser/src/heading.ts); this
 * sorts that set into the three conditions a costume is lit in. Anything the
 * parser could not resolve is `unknown`, never guessed into a bucket.
 */
const DAYLIGHT = new Set(['DAY', 'MORNING', 'AFTERNOON', 'NOON']);
const DARK = new Set(['NIGHT', 'MIDNIGHT', 'PRE-DAWN']);
const HALF_LIGHT = new Set(['DAWN', 'DUSK', 'SUNRISE', 'SUNSET', 'MAGIC HOUR', 'EVENING']);

export type Light = 'day' | 'night' | 'twilight' | 'unknown';

export function lightOf(timeOfDay: string | null): Light {
  if (timeOfDay === null) return 'unknown';
  const t = timeOfDay.toUpperCase();
  if (DAYLIGHT.has(t)) return 'day';
  if (DARK.has(t)) return 'night';
  if (HALF_LIGHT.has(t)) return 'twilight';
  return 'unknown';
}

export interface FlowColumn {
  sceneId: string;
  /** As printed, or our count marked as ours — `sceneLabel`, shared with the character script. */
  label: { text: string; ours: boolean };
  /** The heading as the frames show it — a corrected one says "(corrected)" (`headingLabel`). */
  slug: string;
  /**
   * The SCRIPT's time, which the costume-change rules read: "their last scene
   * was NIGHT" explains a rule, so it must be what the rule saw.
   */
  timeOfDay: string | null;
  /** The time as the frames show it, said corrected where a person corrected it. Drawn; never explains a rule. */
  timeShown: string | null;
  light: Light;
  /** Null where nothing fixes a time — never a guessed day. */
  day: { index: number; day: string; provenance: string } | null;
  /** Added by hand: not in the script, so nobody has a cue in it. */
  added: boolean;
  omitted: boolean;
}

/** Consecutive columns on one story day, drawn as one band over them. */
export interface FlowBand {
  /** Unique per band; a day can recur after a stretch with no day. */
  id: string;
  index: number | null;
  label: string;
  provenance: string | null;
  from: number;
  span: number;
}

export interface FlowCostume {
  key: string;
  ordinal: number;
  ofTotal: number;
  /** This scene is where the costume begins. */
  startsHere: boolean;
  /** The rule that started the span, or null when the rules could not be read. */
  rule: string | null;
  /**
   * The time of day of their PREVIOUS scene, where this costume starts after
   * another. The rule compares exactly these two, so it can be said in words
   * rather than as "time moved on". Null on a first costume and on a scene whose
   * time, or whose predecessor's, was not resolved.
   */
  movedFrom: string | null;
  /**
   * Either of those two times was corrected with Edit scene. The rule compared
   * the SCRIPT's times, so the reason then says they are the script's: the
   * column above it shows the corrected one.
   */
  timesCorrected: boolean;
}

export type FlowCell =
  /** No cue here. Not "absent" — a silent appearance is not detected. */
  | { kind: 'none' }
  /**
   * No cue here, between two scenes in the SAME costume. Drawn as a thread so
   * a span reads as one costume; it claims nothing about this scene.
   */
  | { kind: 'thread'; ordinal: number }
  | {
    kind: 'in';
    /** Every cue of theirs here is (V.O.): heard, not seen — no costume in this scene. */
    voiceOnly: boolean;
    lines: number;
    /** Null when the export has no costume for them here, or could not be read. */
    costume: FlowCostume | null;
  };

export interface FlowRow {
  key: string;
  name: string;
  scenes: number;
  lines: number;
  /** Distinct costumes across their scenes; null when the export could not be read. */
  costumes: number | null;
  /**
   * Every cue of theirs in the draft is (V.O.): a voice nobody ever sees.
   *
   * The export still numbers spans for them, because it derives a span for
   * everyone who speaks, and those numbers are kept as data. But nobody dresses
   * a voice, so a row like this is not counted as costumes, its spans are not
   * listed as changes, and its cells draw no number or ribbon. Saying "heard,
   * not seen — no costume" beside "2 costumes" would be two claims about one
   * person.
   */
  heardOnly: boolean;
  /** One per column, in column order. */
  cells: FlowCell[];
}

/** A costume starting after the first — the moments a wardrobe team plans for. */
export interface FlowChange {
  sceneId: string;
  column: number;
  key: string;
  name: string;
  ordinal: number;
  ofTotal: number;
  rule: string | null;
  /** Their previous scene's time, and this scene's. See `changeWhy`. */
  movedFrom: string | null;
  timeOfDay: string | null;
  timesCorrected: boolean;
}

export interface CostumeFlowModel {
  columns: FlowColumn[];
  bands: FlowBand[];
  rows: FlowRow[];
  /** In script order, then cast order within a scene. Nobody heard-only is on it. */
  changes: FlowChange[];
  /**
   * Distinct costumes somebody could be seen in; null when the export could not
   * be read. Heard-only people are left out and counted in `heardOnly`.
   */
  costumeCount: number | null;
  /** How many people are a voice and nothing else. */
  heardOnly: number;
}

const TIME_BREAK = 'costume.split.time_break.v1';

/**
 * WHY A COSTUME CHANGES HERE, IN THE FEWEST TRUE WORDS.
 *
 * The time rule compares the character's previous scene with this one, so where
 * it fired on a flip those two times ARE the reason, and they are printed instead
 * of a general sentence: `DUSK → NIGHT, assumed`. "Assumed" stays, on every one:
 * nothing in the script describes the change, and a marker on some of them would
 * teach a reader that the unmarked ones were described.
 *
 * A heading that states a jump ("the next morning") can fire the same rule between
 * two equal times, so equal or unknown times fall back to the rule's own words.
 */
export function changeWhy(change: {
  rule: string | null; movedFrom: string | null; timeOfDay: string | null; timesCorrected?: boolean;
}): { short: string; sentence: string } {
  if (change.rule === null) return { short: 'reason not read', sentence: 'Why could not be read.' };
  if (
    change.rule === TIME_BREAK
    && change.movedFrom !== null && change.timeOfDay !== null
    && change.movedFrom !== change.timeOfDay
  ) {
    /* A corrected time shows above this as "DAY (corrected)". The rule read the
       script's words, so where either was corrected the reason says whose they are. */
    const ours = change.timesCorrected === true;
    return {
      short: `${change.movedFrom} → ${change.timeOfDay}${ours ? ' in the script' : ''}, assumed`,
      sentence: `${ours ? 'In the script, their' : 'Their'} last scene was ${change.movedFrom}; this one is ${change.timeOfDay}. `
        + 'A change is assumed, not described.',
    };
  }
  const words = startedBy(change.rule);
  return { short: words.short, sentence: `${words.label}.` };
}

export function costumeFlow(
  scenes: readonly Scene[],
  costumes: CostumeFacts | null,
  /** Costume span key -> the rule that started it. Null when it could not be read. */
  rules: Readonly<Record<string, string>> | null,
): CostumeFlowModel {
  const numbered = printsSceneNumbers(scenes);
  const columns: FlowColumn[] = scenes.map((scene) => ({
    sceneId: scene.id,
    label: sceneLabel(scene, numbered),
    slug: headingLabel(scene),
    timeOfDay: scene.timeOfDay,
    timeShown: shownTime(scene).corrected ? `${shownTime(scene).value ?? ''} (corrected)` : scene.timeOfDay,
    light: lightOf(shownTime(scene).value),
    day: costumes?.scenes[scene.id]?.storyDay ?? null,
    added: scene.origin === 'added',
    omitted: scene.omitted,
  }));

  const bands: FlowBand[] = [];
  columns.forEach((column, at) => {
    const last = bands[bands.length - 1];
    const index = column.day?.index ?? null;
    if (last !== undefined && last.index === index) {
      last.span += 1;
      return;
    }
    bands.push({
      id: `${bands.length}-${index ?? 'none'}`,
      index,
      label: column.day?.day ?? 'No story day',
      provenance: column.day?.provenance ?? null,
      from: at,
      span: 1,
    });
  });

  const present = scenes.map((scene) => appearancesIn(scene));
  const changes: FlowChange[] = [];
  const rows: FlowRow[] = charactersOf(scenes).map((character) => {
    const cells: FlowCell[] = scenes.map((scene, at) => {
      const me = present[at]?.get(character.key);
      if (me === undefined) return { kind: 'none' };
      const fact = costumes?.scenes[scene.id]?.costumes[character.key];
      return {
        kind: 'in',
        voiceOnly: !me.present,
        lines: me.dialogue,
        costume: fact === undefined ? null : {
          key: fact.key,
          ordinal: fact.ordinal,
          ofTotal: fact.ofTotal,
          startsHere: fact.startsHere,
          rule: rules === null ? null : rules[fact.key] ?? null,
          movedFrom: null,
          timesCorrected: false,
        },
      };
    });

    const heardOnly = cells.every((cell) => cell.kind !== 'in' || cell.voiceOnly);

    /*
     * THE THREAD. Between two of their scenes in the same costume, the cells
     * where they have no cue are drawn as the costume continuing. Matched on
     * the costume's KEY, not its number: two different costumes can never
     * share a key, and ordinals are only unique within one person.
     *
     * Along the way, each costume that follows another is told the time of the
     * scene before it, by walking THEIR scenes rather than the document — the
     * same comparison `splitRule` makes.
     */
    let lastAt = -1;
    let lastKey: string | null = null;
    let lastTime: string | null = null;
    let lastCorrected = false;
    cells.forEach((cell, at) => {
      if (cell.kind !== 'in') return;
      const scene = scenes[at];
      const time = scene?.timeOfDay ?? null;
      const corrected = scene === undefined ? false : shownTime(scene).corrected;
      if (cell.costume === null) {
        lastTime = time;
        lastCorrected = corrected;
        return;
      }
      if (cell.costume.startsHere && cell.costume.ordinal > 1) {
        cell.costume.movedFrom = lastTime;
        cell.costume.timesCorrected = lastCorrected || corrected;
      }
      lastTime = time;
      lastCorrected = corrected;
      if (!heardOnly && lastKey === cell.costume.key) {
        for (let between = lastAt + 1; between < at; between += 1) {
          if (cells[between]?.kind === 'none') {
            cells[between] = { kind: 'thread', ordinal: cell.costume.ordinal };
          }
        }
      }
      lastAt = at;
      lastKey = cell.costume.key;
    });

    const keys = new Set<string>();
    cells.forEach((cell, at) => {
      if (cell.kind !== 'in' || cell.costume === null) return;
      keys.add(cell.costume.key);
      if (!heardOnly && cell.costume.startsHere && cell.costume.ordinal > 1) {
        changes.push({
          sceneId: scenes[at]?.id ?? '',
          column: at,
          key: character.key,
          name: character.name,
          ordinal: cell.costume.ordinal,
          ofTotal: cell.costume.ofTotal,
          rule: cell.costume.rule,
          movedFrom: cell.costume.movedFrom,
          timeOfDay: scenes[at]?.timeOfDay ?? null,
          timesCorrected: cell.costume.timesCorrected,
        });
      }
    });

    return {
      key: character.key,
      name: character.name,
      scenes: character.sceneIds.length,
      lines: character.lines,
      costumes: costumes === null ? null : keys.size,
      heardOnly,
      cells,
    };
  });

  // Script order; within one scene, the cast order the rows already have.
  const rowOrder = new Map(rows.map((row, i) => [row.key, i]));
  changes.sort((a, b) => a.column - b.column
    || (rowOrder.get(a.key) ?? 0) - (rowOrder.get(b.key) ?? 0));

  const all = new Set<string>();
  for (const row of rows) {
    if (row.heardOnly) continue;
    for (const cell of row.cells) {
      if (cell.kind === 'in' && cell.costume !== null) all.add(cell.costume.key);
    }
  }

  return {
    columns,
    bands,
    rows,
    changes,
    costumeCount: costumes === null ? null : all.size,
    heardOnly: rows.filter((row) => row.heardOnly).length,
  };
}
