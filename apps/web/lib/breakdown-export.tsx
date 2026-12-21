/**
 * THE MASTER BREAKDOWN PAYLOAD, AND THE RULES FOR PUTTING IT ON PAPER.
 *
 * Types mirror `apps/api/src/breakdown/export-view.ts`. The helpers below are
 * the ones both printed documents share — the master sheet and the
 * per-character sheet must not describe the same garment two different ways,
 * and the only way to guarantee that is one function.
 */
import type { HeadingCorrection } from './heading-correction';
import { MODEL_GARMENTS, MODEL_NOTE } from './model-marks';
import { headingFractionWords } from './breakdown-sheet-words';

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
  /** Whether that reference is the production's number or our position. */
  firstSceneFrom: 'printed' | 'position';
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

/**
 * One category's elements on one scene, every one TAGGED BY A PERSON in Scene
 * Studio — highlighted and categorised, never detected. `text` is what they
 * highlighted.
 */
export interface ExportElementGroup {
  category: string;
  /** `seq` is the log entry that applied it — the element's identity. */
  items: { text: string; propagated: boolean; seq: number }[];
}

/**
 * A category somebody tagged in this script. ONLY those: a category nobody
 * tagged is not in the payload, so a sheet cannot draw a column that would be
 * blank on every row and read as "this film has none".
 */
export interface ExportElementCategory {
  key: string;
  label: string;
  /** Scenes with at least one element of this category. Never 0. */
  scenes: number;
  /** Elements across the script. Never 0. */
  elements: number;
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
  /**
   * A person's correction to the heading, or null — beside the fields above,
   * which stay what the script says. Absent on a version frozen before
   * corrections existed, read as null. See lib/heading-correction.
   */
  headingCorrection?: HeadingCorrection | null;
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
  /** Tagged elements, grouped by category in the vocabulary's order. Empty = nobody tagged here. */
  elements: ExportElementGroup[];
}

export interface BreakdownExport {
  scriptId: string;
  filename: string | null;
  projectTitle: string;
  parserVersion: string | null;
  generatedAt: string;
  /**
   * TWO FIGURES, NAMED FOR WHAT THEY ARE.
   *
   * `printed` is §8(c)'s "headings that carried a time at all"; `resolved` is
   * how many of those the rule could pin to a definite time of day. They are
   * 18 and 6 on one real script and 83 and 83 on the other — which is why the
   * sheet once showed the second under a label promising the first, and why
   * both are carried now.
   */
  headingsTimed: { printed: number; resolved: number; scenes: number };
  storyDayCount: number | null;
  scenes: ExportScene[];
  scenesNotAnalysed: number;
  unresolvableSpanKeys: number;
  allEighthsMeasured: boolean;
  /** The categories tagged in this script, in the vocabulary's order. One column each, and no others. */
  elementCategories: ExportElementCategory[];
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
 * THE HEADING FRACTION, WORDED SO IT CANNOT BE MISREAD.
 *
 * ── THE SENTENCE THIS REPLACES WAS WRONG IN TWO WAYS AT ONCE ──
 *
 * It read `6 of 112 headings carried a time`, and 6 was the RESOLVED count.
 * A reader takes "carried a time" to mean "printed a time", which is 18. So
 * the number was the wrong one AND the label promised the other one — either
 * defect alone would mislead, and together they told a supervisor the script
 * was three times more timeless than it is.
 *
 * ── WHY BOTH NUMBERS, AND IN THIS ORDER ──
 *
 * §8(c) asks for "how many headings carried a time at all", so `printed` is
 * the headline and matches the doc's own worked example. `resolved` follows,
 * because it is what the day derivation actually had to work with, and the
 * gap between them is the interesting quantity: twelve headings on that
 * script print a time the rule cannot pin to a clock, and a designer who
 * knows that knows where the uncertainty lives.
 *
 * The second clause is OMITTED when the two are equal — on the other real
 * script both are 83, and "83 printed, 83 resolved" is noise that makes the
 * important case harder to spot.
 *
 * ONE COMPONENT, both sheets. Two copies of this sentence is how the master
 * and the per-character plot would come to describe one script two ways.
 */
export function HeadingFraction(
  { timed }: { timed: BreakdownExport['headingsTimed'] },
): React.ReactElement {
  // The words are lib/breakdown-sheet-words.ts's, so the approval PDF says the same sentence.
  const words = headingFractionWords(timed);
  return (
    <span className="bd__fraction" data-testid="bd-heading-fraction">
      {words.printed}
      {words.unresolved !== null ? (
        <span data-testid="bd-heading-unresolved">{words.unresolved}</span>
      ) : null}
    </span>
  );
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

export { MODEL_BRIEF, MODEL_GARMENTS } from './model-marks';

/** The mark over a garment list (lib/model-marks.ts). Every list of garments a model named carries it. */
export function ModelGarmentsNote(): React.ReactElement {
  return <span className="bd__from bd__model" data-testid="bd-model-garments">({MODEL_GARMENTS})</span>;
}

/**
 * A COSTUME'S NOTE FOR THE DESIGNER, as the character plot prints it. The model
 * that named the garments wrote it in the same call, so it is marked on the row
 * exactly as the garments and the scene's brief are: marking the garments and
 * not the sentence under them would read as the designer's own words.
 */
export function CostumeNote({ note }: { note: string }): React.ReactElement {
  return (
    <p className="bd__brief" data-testid="bd-note">
      <span className="bd__from" data-testid="bd-note-model">{MODEL_NOTE}:</span>{' '}
      {note}
    </p>
  );
}

/**
 * EVERY GARMENT, WITH WHO DECIDED EACH ATTRIBUTE — the one rendering of a
 * costume's garments on paper, shared by the master sheet and the scene sheet
 * so a garment cannot print one way on one and another way on the other.
 * The list opens with the model mark, so no sheet can print one without it.
 */
export function GarmentList({ garments }: { garments: ExportGarment[] }): React.ReactElement {
  return (
    <>
    <ModelGarmentsNote />
    <ul className="bd__garments">
      {garments.map((garment) => {
        const parts = garmentParts(garment);
        return (
          <li key={garment.item} data-testid="bd-garment">
            <span className="bd__item">{parts.item}</span>
            {parts.attributes.map((a) => (
              <span
                key={`${a.from}-${a.kind}-${a.word}`}
                className={a.from === 'script' ? 'bd__attr bd__attr--script' : 'bd__attr bd__attr--chosen'}
                data-testid={a.from === 'script' ? 'bd-attr-script' : 'bd-attr-chosen'}
                data-from={a.from}
              >
                {' '}{a.word}
                {/* The WORD, not only the typeface. Bold-against-italic
                    survives one photocopy generation and reliably dies
                    by the third; this does not degrade. */}
                <span className="bd__attr-from">({a.from})</span>
              </span>
            ))}
            {parts.states.map((state) => (
              <span className="bd__attr bd__attr--state" key={state} data-testid="bd-attr-state">
                {' '}{state}<span className="bd__attr-from">(state)</span>
              </span>
            ))}
          </li>
        );
      })}
    </ul>
    </>
  );
}
