/**
 * THE BODY VIEW'S NUMBERS AND WORDS — pure, no React (Update 5, Prompt 14c).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * Everything the Body view says is decided here, from a person's own record,
 * so the screen, its accessible name and its tests read one answer:
 *
 *   - which build the figure is drawn on, and why (D48: the stored build, else
 *     the recorded gender, else nothing — a body nobody chose is not drawn);
 *   - the numbers, in the pack's Appendix I order, each marked measured, drawn
 *     from the build, or following the thigh;
 *   - where they came from, in one line under the list.
 *
 * The figure itself is `drawBody` in `lib/body-figure.ts`, the croquis's own
 * model. Nothing here draws.
 */
import {
  drawBody,
  type BodyNumberField, type BodyNumbers, type DrawnBody, type DrawnRegion, type DrawnView, type FigureBuild,
} from './body-figure';
import { toDisplay, type MeasurementUnit } from './units';

/** A character's recorded gender (0107), when the team recorded one. */
export type RecordedGender = 'female' | 'male' | 'non_binary' | 'other';

export interface ChosenBuild {
  build: FigureBuild;
  /** `chosen`: somebody picked it; `gender`: it follows the recorded gender. */
  why: 'chosen' | 'gender';
}

/**
 * WHICH BODY IS DRAWN (D48).
 *
 * The stored build wins. Without one, a recorded male or female gender gives
 * the adult man's or woman's build, and says so. Anything else — non-binary,
 * other, or nothing recorded — draws NOTHING until somebody picks a build: a
 * body we guessed is a claim nobody made. A child's build is never inferred,
 * from age or from anything else.
 */
export function chosenBuild(stored: FigureBuild | null, gender: RecordedGender | null): ChosenBuild | null {
  if (stored !== null) return { build: stored, why: 'chosen' };
  if (gender === 'male') return { build: 'man', why: 'gender' };
  if (gender === 'female') return { build: 'woman', why: 'gender' };
  return null;
}

export const BUILD_NAME: Record<FigureBuild, string> = {
  man: 'an adult man’s build', woman: 'an adult woman’s build', child: 'a child’s build',
};

export const BUILD_BUTTON: Record<FigureBuild, string> = { man: 'Adult man', woman: 'Adult woman', child: 'Child' };

/** "Drawn on an adult man's build (from the character's gender)"; "Shown on …" over a stand-in photograph, which is not drawn. */
export function buildLine(chosen: ChosenBuild, whose: 'character' | 'actor', verb: 'Drawn' | 'Shown' = 'Drawn'): string {
  return `${verb} on ${BUILD_NAME[chosen.build]}${chosen.why === 'gender' ? ` (from the ${whose}’s gender)` : ''}`;
}

export interface BodyRow {
  field: BodyNumberField;
  label: string;
  kind: 'length' | 'weight';
  /** Whether the figure's shape uses this number (Appendix I's "drawn"). */
  drawn: boolean;
}

/** Every number the Body view lists, in the order the form shows them (Appendix I). */
export const BODY_ROWS: readonly BodyRow[] = [
  { field: 'heightCm', label: 'Height', kind: 'length', drawn: true },
  { field: 'weightKg', label: 'Weight', kind: 'weight', drawn: false },
  { field: 'headCm', label: 'Head', kind: 'length', drawn: false },
  { field: 'neckCm', label: 'Neck', kind: 'length', drawn: true },
  { field: 'shoulderWidthCm', label: 'Shoulder width', kind: 'length', drawn: true },
  { field: 'chestCm', label: 'Chest', kind: 'length', drawn: true },
  { field: 'upperBustCm', label: 'Upper bust', kind: 'length', drawn: false },
  { field: 'underBustCm', label: 'Under bust', kind: 'length', drawn: false },
  { field: 'waistCm', label: 'Waist', kind: 'length', drawn: true },
  { field: 'hipsCm', label: 'Hips', kind: 'length', drawn: true },
  { field: 'sleeveLengthCm', label: 'Sleeve length', kind: 'length', drawn: true },
  { field: 'armLengthCm', label: 'Arm length', kind: 'length', drawn: true },
  { field: 'bicepCm', label: 'Bicep', kind: 'length', drawn: false },
  { field: 'wristCm', label: 'Wrist', kind: 'length', drawn: false },
  { field: 'backLengthCm', label: 'Back length', kind: 'length', drawn: false },
  { field: 'thighCm', label: 'Thigh', kind: 'length', drawn: true },
  { field: 'kneeCm', label: 'Knee', kind: 'length', drawn: true },
  { field: 'calfCm', label: 'Calf', kind: 'length', drawn: false },
  { field: 'ankleCm', label: 'Ankle', kind: 'length', drawn: true },
  { field: 'inseamCm', label: 'Inseam', kind: 'length', drawn: true },
  { field: 'outseamCm', label: 'Outseam', kind: 'length', drawn: false },
];

/** The fields a person can type — the record's own numbers, in centimetres. */
export function numbersOf(record: Partial<Record<BodyNumberField, number | null>> | null): BodyNumbers {
  const out: BodyNumbers = {};
  if (record === null) return out;
  for (const row of BODY_ROWS) {
    const v = record[row.field];
    if (typeof v === 'number' && Number.isFinite(v)) out[row.field] = v;
  }
  return out;
}

/** The marker each source wears, on the figure and in the list. */
export const MARKER: Record<DrawnRegion['source'], string> = { measured: '●', build: '○', 'follows-thigh': '◐' };

/** The one-line legend for the markers. */
export const MARKER_LEGEND = '● measured · ○ drawn from the build · ◐ follows the thigh';

export type BodyDrawing =
  | { state: 'unmeasured' }
  | { state: 'no-build' }
  | { state: 'drawn'; body: DrawnBody; chosen: ChosenBuild }
  | { state: 'failed'; reason: string };

/**
 * What the view shows, decided once.
 *
 * Unmeasured comes first: with no drawn number there is no body to draw, so
 * nothing is drawn whatever the build. Then the build (D48). Then the library,
 * whose refusal of a malformed number is reported, never papered over.
 */
export function bodyDrawing(numbers: BodyNumbers, chosen: ChosenBuild | null, view: DrawnView): BodyDrawing {
  const drawnFields = BODY_ROWS.filter((r) => r.drawn && r.field !== 'heightCm').map((r) => r.field);
  if (!drawnFields.some((f) => numbers[f] !== undefined && numbers[f] !== null)) return { state: 'unmeasured' };
  if (chosen === null) return { state: 'no-build' };
  try {
    return { state: 'drawn', body: drawBody({ numbers, build: chosen.build, view }), chosen };
  } catch (error) {
    return { state: 'failed', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** A length in the page's unit, the way every other number on the page is shown. */
export function lengthText(cm: number, unit: MeasurementUnit, kind: 'length' | 'weight' = 'length'): string {
  return kind === 'weight' ? `${toDisplay(cm, unit, 'weight')} kg` : `${toDisplay(cm, unit, 'length')} ${unit}`;
}

const VIEW_NAME: Record<DrawnView, string> = { front: 'Front', side: 'Side', back: 'Back' };

/**
 * THE FIGURE'S ACCESSIBLE NAME, built from the same regions its callouts are.
 *
 * An accessible name is a second rendering of the same fact (the project's rules), so it
 * is made from the drawing's own measured regions and height, in the page's
 * unit — never restated by hand beside it.
 */
export function figureName(body: DrawnBody, unit: MeasurementUnit): string {
  const parts = body.regions
    .filter((r) => r.source === 'measured')
    .map((r) => `${REGION_WORD[r.region]} ${lengthText(r.drawnCm, unit)}`);
  if (body.height !== null) parts.push(`height ${lengthText(body.height.cm, unit)}`);
  return `${VIEW_NAME[body.view]} view of a body drawn at ${parts.join(', ')}`;
}

/** How a region is named in a sentence. */
export const REGION_WORD: Record<DrawnRegion['region'], string> = {
  neck: 'neck', shoulder: 'shoulder', chest: 'chest', waist: 'waist', hip: 'hip', sleeve: 'sleeve',
  inseam: 'inseam', thigh: 'thigh', knee: 'knee', ankle: 'ankle', length: 'length',
};

/** The region a drawn row is shown as — the arm length draws the sleeve only when no sleeve length was given. */
const ROW_REGION: Partial<Record<BodyNumberField, DrawnRegion['region']>> = {
  neckCm: 'neck', shoulderWidthCm: 'shoulder', chestCm: 'chest', waistCm: 'waist', hipsCm: 'hip',
  sleeveLengthCm: 'sleeve', armLengthCm: 'sleeve', thighCm: 'thigh', kneeCm: 'knee', ankleCm: 'ankle', inseamCm: 'inseam',
};

export interface RowReading {
  row: BodyRow;
  /** The person's own number, when there is one. */
  valueCm: number | null;
  /** How the figure treated this number: measured, drawn from the build or following the thigh. Null for a printed row. */
  source: DrawnRegion['source'] | null;
  /** The words shown for the value. */
  text: string;
}

/**
 * One line per number. A measured number shows itself; an unmeasured drawn one
 * says what the drawing used instead — "Not measured — drawn from the build
 * (38 cm)" — and an unmeasured printed one says only that it was not measured.
 */
export function rowReadings(numbers: BodyNumbers, body: DrawnBody | null, unit: MeasurementUnit): RowReading[] {
  return BODY_ROWS.map((row) => {
    const value = numbers[row.field] ?? null;
    const region = ROW_REGION[row.field];
    const drawn = body === null || region === undefined ? undefined : body.regions.find((r) => r.region === region);
    if (value !== null) {
      return { row, valueCm: value, source: row.drawn && drawn?.from === row.field ? 'measured' : null, text: lengthText(value, unit, row.kind) };
    }
    if (drawn !== undefined && drawn.source !== 'measured' && row.field !== 'armLengthCm') {
      const what = drawn.source === 'follows-thigh' ? 'follows the thigh' : 'drawn from the build';
      return { row, valueCm: null, source: drawn.source, text: `Not measured — ${what} (${lengthText(drawn.drawnCm, unit)})` };
    }
    return { row, valueCm: null, source: null, text: 'Not measured' };
  });
}

/** How a saved date reads on a sheet: 12 Nov 2026. */
export function dayText(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined || Number.isNaN(y + m + d)) return iso;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${MONTHS[m - 1] ?? ''} ${y}`;
}

export interface Provenance {
  measuredOn: string | null;
  measuredBy: string | null;
  copiedFrom?: { name: string | null; on: string; editedSince?: boolean } | null;
  sharedBy?: { name: string; on: string } | null;
}

/**
 * WHERE THE NUMBERS CAME FROM, in the pack's own sentences (14b):
 *
 *   Measured on 12 Nov 2026 by Wardrobe — fitting 2
 *   Copied from <actor>'s saved sizes on <date>
 *   Shared by <actor> on <date> (their own chart)
 *
 * and, when nothing was recorded, a sentence that says so rather than nothing.
 */
export function provenanceLines(p: Provenance): string[] {
  const lines: string[] = [];
  if (p.sharedBy !== undefined && p.sharedBy !== null) {
    lines.push(`Shared by ${p.sharedBy.name} on ${dayText(p.sharedBy.on)} (their own chart)`);
  }
  if (p.copiedFrom !== undefined && p.copiedFrom !== null) {
    lines.push(`Copied from ${p.copiedFrom.name === null ? 'an actor who has since been removed' : `${p.copiedFrom.name}’s`} saved sizes on ${dayText(p.copiedFrom.on)}${p.copiedFrom.editedSince === true ? ', changed since' : ''}`);
  }
  if (p.measuredOn !== null || p.measuredBy !== null) {
    lines.push(`Measured${p.measuredOn === null ? '' : ` on ${dayText(p.measuredOn)}`}${p.measuredBy === null ? '' : ` by ${p.measuredBy}`}`);
  }
  if (lines.length === 0) lines.push('When and by whom these were taken is not recorded.');
  return lines;
}
