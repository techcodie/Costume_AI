/**
 * Measurement fields and unit conversion.
 *
 * ── ONE CANONICAL UNIT, CONVERTED ONLY FOR DISPLAY ──
 *
 * Every length is stored in CENTIMETRES, everywhere: the column, the API, this
 * module's state. The unit selector (US / UK / Current, below) converts on the
 * way to the input and back on the way out, and nothing else in the system ever
 * holds inches.
 *
 * The alternative — storing whichever unit was typed alongside a unit flag — is
 * the shape that produces two values for one fact. A chest measured at 92cm and
 * later re-read as 92 inches is not a rounding error, it is a different person,
 * and nothing downstream can tell which reading it was handed.
 *
 * ── WHY THE FIELDS ARE DATA AND NOT ELEVEN COPIES OF A FORM ROW ──
 *
 * A field added here appears in the form, in the summary table and in the
 * validation with no other edit. The API's MEASUREMENT_NUMERIC_FIELDS makes the
 * same choice for the same reason; these two lists have to agree, and a test
 * asserts they do rather than trusting them to.
 */

export type MeasurementUnit = 'cm' | 'in';

/**
 * ── THE MEASUREMENT STANDARD A PERSON PICKS ──
 *
 * A standard chooses the DISPLAY UNIT and nothing else. It is not stored, it
 * converts nothing that is saved, and every length stays in centimetres.
 *
 *   us       inches — how a US fitting sheet is taped.
 *   uk       centimetres — UK garment labelling is metric first.
 *   current  whatever unit this record was saved in. It is the "as it was"
 *            choice, so a person can look at a sheet in another standard and
 *            return to the one it was written in without remembering which
 *            that was.
 *
 * US and UK body sizes (a UK 10 against a US 6) are a different thing again,
 * and nothing here pretends to convert them: a size label is not a length.
 */
export type MeasurementStandard = 'us' | 'uk' | 'current';

export const MEASUREMENT_STANDARDS: readonly { id: MeasurementStandard; label: string }[] = [
  { id: 'current', label: 'Current' },
  { id: 'us', label: 'US' },
  { id: 'uk', label: 'UK' },
] as const;

const STANDARD_UNIT: Record<Exclude<MeasurementStandard, 'current'>, MeasurementUnit> = {
  us: 'in',
  uk: 'cm',
};

/** The unit a standard displays in. `current` is the record's own saved unit. */
export function unitForStandard(standard: MeasurementStandard, savedUnit: MeasurementUnit): MeasurementUnit {
  return standard === 'current' ? savedUnit : STANDARD_UNIT[standard];
}

/** A unit spelled out, for a sentence or an accessible name. */
export function unitName(unit: MeasurementUnit): string {
  return unit === 'cm' ? 'centimetres' : 'inches';
}

export interface MeasurementField {
  /** Matches the API field name exactly. Always the cm-denominated one. */
  key: string;
  label: string;
  /**
   * `length` converts with the unit toggle. `weight` does not — it is kg
   * regardless, because the task this was built for named cm and inches and a
   * lb conversion nobody asked for is a second thing to get wrong.
   */
  kind: 'length' | 'weight';
  /** The form section the field is shown in. Presentation only — the key,
   * the column and the API field are unchanged by it. */
  group: MeasurementSection;
  /** Sanity bound for the inline validator, in cm. */
  max: number;
  /**
   * The smallest value a body could measure here, in cm, for the fields that
   * have one (0131's). Absent means the older rule: anything not negative.
   */
  min?: number;
  /**
   * 0131's lengths with no sourced range in the repository are bounded by the
   * person's own height when one is typed — no part of a body measures more
   * than the body is tall. The API applies the same rule
   * (`apps/api/src/body/measurement-columns.ts`).
   */
  atMostHeight?: boolean;
}

/**
 * ── SECTIONS: WHERE ON THE BODY, NOT WHAT KIND OF NUMBER ──
 *
 * Upper and lower body, as a fitter reads a tape sheet. The line is drawn where
 * a garment is drawn: waist belongs to the upper sheet (bodice, jacket), hips
 * and everything below to the lower (skirt, trouser). Weight is not a length
 * and height is the whole body, so both stay in Basic.
 */
export type MeasurementSection = 'basic' | 'upper' | 'lower';

export const MEASUREMENT_SECTIONS: readonly { id: MeasurementSection; title: string }[] = [
  { id: 'basic', title: 'Basic' },
  { id: 'upper', title: 'Upper body' },
  { id: 'lower', title: 'Lower body' },
] as const;

/* Head to toe inside each section, so the form reads down a body. The summary
   table filters this list and keeps its order: height, chest, waist, hips —
   the same four in the same order as before.

   0131 (Update 5, Prompt 14b) adds ten, in the order the pack's Appendix I
   lists them. Their bounds: upper and under bust take the body engine's own
   (`lib/body-measurements.ts`, 50–180 and 45–180 cm); the other eight have no
   sourced range in this repository, so they are at least 1 cm and at most the
   height — the person's own when typed, otherwise the height field's 260. */
const HEIGHT_BOUND = 260;
export const MEASUREMENT_FIELDS: readonly MeasurementField[] = [
  { key: 'heightCm', label: 'Height', kind: 'length', group: 'basic', max: HEIGHT_BOUND },
  { key: 'weightKg', label: 'Weight', kind: 'weight', group: 'basic', max: 400 },
  { key: 'headCm', label: 'Head', kind: 'length', group: 'upper', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'neckCm', label: 'Neck', kind: 'length', group: 'upper', max: 80 },
  { key: 'shoulderWidthCm', label: 'Shoulder width', kind: 'length', group: 'upper', max: 100 },
  { key: 'chestCm', label: 'Chest', kind: 'length', group: 'upper', max: 200 },
  { key: 'upperBustCm', label: 'Upper bust', kind: 'length', group: 'upper', min: 50, max: 180 },
  { key: 'underBustCm', label: 'Under bust', kind: 'length', group: 'upper', min: 45, max: 180 },
  { key: 'waistCm', label: 'Waist', kind: 'length', group: 'upper', max: 200 },
  { key: 'sleeveLengthCm', label: 'Sleeve length', kind: 'length', group: 'upper', max: 120 },
  { key: 'armLengthCm', label: 'Arm length', kind: 'length', group: 'upper', max: 120 },
  { key: 'bicepCm', label: 'Bicep', kind: 'length', group: 'upper', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'wristCm', label: 'Wrist', kind: 'length', group: 'upper', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'backLengthCm', label: 'Back length', kind: 'length', group: 'upper', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'hipsCm', label: 'Hips', kind: 'length', group: 'lower', max: 200 },
  { key: 'thighCm', label: 'Thigh', kind: 'length', group: 'lower', max: 120 },
  { key: 'kneeCm', label: 'Knee', kind: 'length', group: 'lower', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'calfCm', label: 'Calf', kind: 'length', group: 'lower', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'ankleCm', label: 'Ankle', kind: 'length', group: 'lower', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
  { key: 'inseamCm', label: 'Inseam', kind: 'length', group: 'lower', max: 140 },
  { key: 'outseamCm', label: 'Outseam', kind: 'length', group: 'lower', min: 1, max: HEIGHT_BOUND, atMostHeight: true },
] as const;

/**
 * WHAT IS WRONG WITH ONE TYPED VALUE, in centimetres, or null when nothing is.
 *
 * Refused, never clamped, as `lib/body-measurements.ts` refuses: a typed 920
 * where 92 was meant must not become a quiet 260. `heightCm` is the height in
 * the same profile, for the fields bounded by it.
 */
export function fieldProblem(field: MeasurementField, cm: number, heightCm: number | null): string | null {
  if (Number.isNaN(cm)) return 'must be a number';
  if (cm < 0) return 'cannot be negative';
  if (field.min !== undefined && cm < field.min) return `at least ${field.min} cm — check the unit`;
  if (cm > field.max) return 'out of range';
  if (field.atMostHeight === true && heightCm !== null && heightCm >= 1 && cm > heightCm) {
    return 'more than the height — check the unit';
  }
  return null;
}

/** The subset shown in the roster-wide table, where eleven columns will not fit. */
export const SUMMARY_FIELD_KEYS = ['heightCm', 'chestCm', 'waistCm', 'hipsCm'] as const;

const CM_PER_INCH = 2.54;

export function cmToIn(cm: number): number {
  return cm / CM_PER_INCH;
}

export function inToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

/**
 * A stored cm value as the input should show it.
 *
 * Rounded to one decimal in cm (the column's own precision) and two in inches,
 * because 92cm is 36.22" and truncating to 36.2 loses a millimetre that a
 * tailor's seam allowance cares about more than the display width does.
 */
export function toDisplay(cm: number | null, unit: MeasurementUnit, kind: 'length' | 'weight'): string {
  if (cm === null) return '';
  if (kind === 'weight' || unit === 'cm') return String(round(cm, 1));
  return String(round(cmToIn(cm), 2));
}

/**
 * What the user typed, back to canonical cm.
 *
 * Returns `null` for empty — not recorded, which is a legitimate value and not
 * an error — and `NaN` for unparseable, which the caller reports as invalid.
 */
export function fromInput(
  raw: string, unit: MeasurementUnit, kind: 'length' | 'weight',
): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return Number.NaN;
  if (kind === 'weight' || unit === 'cm') return round(parsed, 1);
  return round(inToCm(parsed), 1);
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** The unit suffix an input shows. Weight never follows the toggle. */
export function unitLabel(kind: 'length' | 'weight', unit: MeasurementUnit): string {
  return kind === 'weight' ? 'kg' : unit;
}
