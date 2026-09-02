/**
 * THE MASTER BREAKDOWN PAYLOAD, AND THE RULES FOR PUTTING IT ON PAPER.
 *
 * Types mirror `apps/api/src/breakdown/export-view.ts`. The helpers below are
 * the ones both printed documents share — the master sheet and the
 * per-character sheet must not describe the same garment two different ways,
 * and the only way to guarantee that is one function.
 */

export interface SpecifiedAttribute {
  kind: 'colour' | 'material' | 'pattern' | 'era' | 'condition' | 'fit';
  word: string;
}

export interface ExportGarment {
  item: string;
  specified: SpecifiedAttribute[];
  chosen: SpecifiedAttribute[];
  states: string[];
  contingent: boolean;
}

export interface ExportCostume {
  key: string;
  character: string;
  /** This character's Nth costume, in document order. DERIVED BY US, not the production's. */
  ordinal: number;
  ofTotal: number;
  /** The row where the garments are printed in full; others refer to it. */
  firstSceneIdentifier: string;
  isFirstScene: boolean;
  sceneCount: number;
  /**
   * §5's question for this span, or null. Taken from `continuityQuestions` on
   * the server, never recomputed here — a second implementation would be free
   * to disagree with the panel a designer reads on screen.
   */
  question: {
    fromDay: number;
    toDay: number;
    /** `exposed` — the DAY is unresolved too, so both are open. */
    boundary: 'settled' | 'exposed';
    saw: string;
  } | null;
  garments: ExportGarment[];
  note: string | null;
  described: boolean;
}

export interface ExportScene {
  id: string;
  key: string;
  identifier: string;
  identifierFrom: 'printed' | 'position';
  slug: string;
  intExt: string | null;
  location: string | null;
  timeOfDayRaw: string | null;
  timeOfDay: string | null;
  timeOfDayInherited: boolean;
  printedPageStart: string | null;
  pageStart: number;
  /** Whether the page number is the production's or our physical index. */
  pageFrom: 'printed' | 'physical';
  eighths: number;
  eighthsSource: 'measured' | 'estimated';
  omitted: boolean;
  storyDay: {
    index: number;
    provenance: 'observed' | 'assumed' | 'chosen';
    openTransitions: number;
    settledTransitions: number;
  } | null;
  cast: { name: string; speaking: boolean }[];
  costumes: ExportCostume[];
  brief: string | null;
  analysed: boolean;
}

export interface BreakdownExport {
  scriptId: string;
  filename: string | null;
  projectTitle: string;
  parserVersion: string | null;
  generatedAt: string;
  headingsTimed: { withTime: number; scenes: number };
  storyDayCount: number | null;
  scenes: ExportScene[];
  scenesNotAnalysed: number;
  unresolvableSpanKeys: number;
  allEighthsMeasured: boolean;
}

/** `3 2/8`. Mirrors `eighthsLabel` in the API — the industry's own unit. */
export function eighthsLabel(eighths: number): string {
  const pages = Math.floor(eighths / 8);
  const rest = eighths % 8;
  if (pages === 0) return `${rest}/8`;
  return rest === 0 ? `${pages}` : `${pages} ${rest}/8`;
}

/**
 * HOW A STORY DAY IS ALLOWED TO APPEAR ON PAPER.
 *
 * Never `Day 3` on its own. `docs/story-day.md` §8(b): the moment a bare day
 * number reaches a page, a costume department plans against it, and an assumed
 * day is a guess the parser made because the document started — not something
 * the script said.
 *
 * The word is spelled out rather than encoded in a symbol or a colour, because
 * the reader of this document has never seen the app and there is no legend
 * they are obliged to have read. "Day 1 · assumed" needs nothing explained.
 */
export function storyDayLabel(
  day: ExportScene['storyDay'],
): { day: string; provenance: string } | null {
  if (day === null) return null;
  const provenance = day.provenance === 'observed'
    ? 'observed'
    : day.provenance === 'chosen' ? 'set by a person' : 'assumed';
  return { day: `Day ${day.index}`, provenance };
}

/**
 * ONE GARMENT AS A LINE OF TEXT, WITH WHO DECIDED EACH ATTRIBUTE.
 *
 * ── WHY THE WORD AND NOT ONLY THE TYPEFACE ──
 *
 * The obligation is that the distinction survives a PHOTOCOPIER. Bold against
 * italic mostly survives one generation and reliably dies by the third; colour
 * dies immediately; a superscript symbol dies whenever somebody scales the page
 * to fit. A word does not degrade — it is either legible or the whole document
 * is not.
 *
 * So each attribute carries its source as a word, and the typeface is a second,
 * redundant channel rather than the only one. Redundancy is the point: this has
 * to work for a reader holding a fax of a scan.
 *
 * ── AND WHY `chosen` IS NEVER SILENT ──
 *
 * The tempting design is to mark only the designer's decisions and leave the
 * script's words plain. That makes "no mark" mean two things — the writer said
 * it, or nobody has decided — and those send a person to different places. Both
 * are marked; only genuinely unattributed text is bare.
 */
export function garmentParts(garment: ExportGarment): {
  item: string;
  attributes: { word: string; kind: string; from: 'script' | 'chosen' }[];
  states: string[];
} {
  return {
    item: garment.item,
    attributes: [
      ...garment.specified.map((a) => ({ word: a.word, kind: a.kind, from: 'script' as const })),
      ...garment.chosen.map((a) => ({ word: a.word, kind: a.kind, from: 'chosen' as const })),
    ],
    states: garment.states,
  };
}
