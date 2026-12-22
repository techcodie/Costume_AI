/**
 * A PERSON'S BODY NUMBERS — the columns `character_measurements` and
 * `performer_measurements` share (0047, 0091, 0131).
 *
 * The two tables copy column for column in both directions, so the list of
 * what they share lives here once, and both routes, both copy directions and
 * the response shape read it. A column added to the tables and not to this
 * list is caught by `test/body-columns.test.ts`, which reads both tables'
 * columns from the database and compares them with each other and with this.
 *
 * ── RANGES: REFUSED, NEVER CLAMPED ──
 *
 * The eleven numbers 0047 shipped keep the rule they have always had here:
 * not negative, at most 999 (the form refuses tighter bounds of its own, in
 * `lib/units.ts`). Changing what an existing route accepts is out of this
 * change's scope.
 *
 * 0131's ten take sourced bounds where the repository has them and the pack's
 * stated default where it does not:
 *
 *   upper bust, under bust  50–180 cm and 45–180 cm — the body engine's own
 *                           bounds (`apps/web/lib/body-measurements.ts`,
 *                           `BODY_MEASUREMENTS`), the same source the existing
 *                           body measurements use.
 *   the other eight         no sourced range exists in this repository, so:
 *                           at least 1 cm, and at most the person's height —
 *                           the height in the same profile when one is given,
 *                           otherwise 260 cm, the height field's own bound
 *                           (`lib/units.ts`). No part of a body measures more
 *                           than the body is tall.
 *
 * A value outside its range is refused with a sentence that says which bound
 * it crossed and to check the unit, because the commonest cause is inches typed
 * into a centimetre field — the reason `body-measurements.ts` refuses rather
 * than clamps.
 */

/** The eleven numbers 0047 shipped, in the order the API has always listed them. */
export const BASE_NUMERIC_FIELDS = [
  'heightCm', 'weightKg', 'chestCm', 'waistCm', 'hipsCm', 'shoulderWidthCm',
  'sleeveLengthCm', 'inseamCm', 'neckCm', 'armLengthCm', 'thighCm',
] as const;

/** 0131's ten, head to toe. */
export const BODY_NUMERIC_FIELDS = [
  'headCm', 'upperBustCm', 'underBustCm', 'bicepCm', 'wristCm',
  'kneeCm', 'calfCm', 'ankleCm', 'backLengthCm', 'outseamCm',
  // 0142 — the Measurement Library's eight more. Written only when a request names them, like the ten above.
  'bodyLengthCm', 'napeToWaistCm', 'frontWaistLengthCm', 'armholeCm',
  'elbowCm', 'lowerThighCm', 'crotchDepthCm', 'trouserLengthCm',
  // 0144 — the folder card's five more, written only when named like the rest.
  'shoulderToAnkleCm', 'highWaistCm', 'lowWaistCm', 'neckDepthCm', 'halfCrotchCm',
] as const;

/** Every number either table holds, in centimetres (weight in kilograms). */
export const MEASUREMENT_NUMERIC_FIELDS = [...BASE_NUMERIC_FIELDS, ...BODY_NUMERIC_FIELDS] as const;

export type MeasurementNumericField = (typeof MEASUREMENT_NUMERIC_FIELDS)[number];
export type BodyNumericField = (typeof BODY_NUMERIC_FIELDS)[number];

/** camelCase field → its column, one table for both tables. */
export const NUMERIC_COLUMN: Record<MeasurementNumericField, string> = {
  heightCm: 'height_cm',
  weightKg: 'weight_kg',
  chestCm: 'chest_cm',
  waistCm: 'waist_cm',
  hipsCm: 'hips_cm',
  shoulderWidthCm: 'shoulder_width_cm',
  sleeveLengthCm: 'sleeve_length_cm',
  inseamCm: 'inseam_cm',
  neckCm: 'neck_cm',
  armLengthCm: 'arm_length_cm',
  thighCm: 'thigh_cm',
  headCm: 'head_cm',
  upperBustCm: 'upper_bust_cm',
  underBustCm: 'under_bust_cm',
  bicepCm: 'bicep_cm',
  wristCm: 'wrist_cm',
  kneeCm: 'knee_cm',
  calfCm: 'calf_cm',
  ankleCm: 'ankle_cm',
  backLengthCm: 'back_length_cm',
  outseamCm: 'outseam_cm',
  bodyLengthCm: 'body_length_cm',
  napeToWaistCm: 'nape_to_waist_cm',
  frontWaistLengthCm: 'front_waist_length_cm',
  armholeCm: 'armhole_cm',
  elbowCm: 'elbow_cm',
  lowerThighCm: 'lower_thigh_cm',
  crotchDepthCm: 'crotch_depth_cm',
  trouserLengthCm: 'trouser_length_cm',
  shoulderToAnkleCm: 'shoulder_to_ankle_cm',
  highWaistCm: 'high_waist_cm',
  lowWaistCm: 'low_waist_cm',
  neckDepthCm: 'neck_depth_cm',
  halfCrotchCm: 'half_crotch_cm',
};

/** The builds a figure can be drawn on (0131 `build`). */
export const BUILDS = ['man', 'woman', 'child'] as const;
export type Build = (typeof BUILDS)[number];

/** 0131's three facts and two sizes, as the API names them, with their columns. */
export const FACT_COLUMN = {
  build: 'build',
  shirtSize: 'shirt_size',
  trouserSize: 'trouser_size',
  measuredOn: 'measured_on',
  measuredBy: 'measured_by',
} as const;
export type FactField = keyof typeof FACT_COLUMN;

/**
 * EVERY COLUMN A COPY MOVES, in either direction: the numbers, body type, shoe
 * size, the display unit and 0131's facts. Not `notes`, which on a character is
 * about the costume and on a performer is about the person.
 */
export const SHARED_COLUMNS: readonly string[] = [
  ...MEASUREMENT_NUMERIC_FIELDS.map((f) => NUMERIC_COLUMN[f]),
  'body_type', 'shoe_size', 'preferred_unit',
  ...Object.values(FACT_COLUMN),
];

/** The same, as one comma-separated list for SQL built from these constants. */
export const SHARED_COLUMN_LIST = SHARED_COLUMNS.join(', ');

/**
 * EVERY COLUMN THAT RECORDS SOMETHING ABOUT THE PERSON, which is every column
 * a person writes except `build` and the display unit. A row can exist with
 * only a build in it: choosing "Show a woman" on a character nobody has
 * measured stores the choice (the stand-in photograph is shown on it), and
 * that is not a measurement. Counting such a row as "measured" would tell a
 * supervisor a character was taken when nobody has held a tape to anyone.
 */
const RECORDED_COLUMNS: readonly string[] = [
  ...MEASUREMENT_NUMERIC_FIELDS.map((f) => NUMERIC_COLUMN[f]),
  'body_type', 'shoe_size', 'notes',
  ...Object.values(FACT_COLUMN).filter((c) => c !== 'build'),
];

/**
 * SQL: whether the measurement row `alias` records anything beyond the body
 * choice. Built from constants only. `num_nonnulls` is total (never NULL), so
 * the comparison is TRUE or FALSE and never UNKNOWN.
 */
export function recordedSql(alias: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(alias)) throw new Error(`recordedSql: not an alias: ${alias}`);
  return `num_nonnulls(${RECORDED_COLUMNS.map((c) => `${alias}.${c}`).join(', ')}) > 0`;
}

/** Sourced bounds, in centimetres (see the header). */
const SOURCED: Partial<Record<BodyNumericField, { min: number; max: number }>> = {
  upperBustCm: { min: 50, max: 180 },
  underBustCm: { min: 45, max: 180 },
};
/** The height field's own bound in the form (`lib/units.ts`), used when no height is given. */
const HEIGHT_BOUND_CM = 260;

/**
 * The range a 0131 number must be inside, given the height in the same
 * profile. Exported so a test can state the rule rather than restate numbers.
 */
export function bodyRange(field: BodyNumericField, heightCm: number | null): { min: number; max: number; source: string } {
  const sourced = SOURCED[field];
  if (sourced !== undefined) return { ...sourced, source: 'the body engine’s bounds' };
  return heightCm !== null && heightCm >= 1
    ? { min: 1, max: heightCm, source: 'the height' }
    : { min: 1, max: HEIGHT_BOUND_CM, source: 'the tallest height accepted' };
}

/**
 * One number off a request body.
 *
 * Three outcomes, and the middle one is the one that matters: a field the
 * client did not send at all and a field it sent as empty both mean NOT
 * RECORDED, and both store null. Only a value that is present and unusable is
 * an error.
 */
export function readNumeric(
  raw: unknown,
  field: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n)) {
    return { ok: false, error: `${field} must be a number` };
  }
  // Negative lengths are the validation the database also refuses, checked here
  // so the client gets a field name rather than a constraint violation.
  if (n < 0) return { ok: false, error: `${field} cannot be negative` };
  if (n > 999) return { ok: false, error: `${field} is out of range` };
  return { ok: true, value: n };
}

/**
 * WHETHER A REQUEST SAID ANYTHING ABOUT A FIELD.
 *
 * The two PUTs replace the whole profile, and for the eleven numbers 0047
 * shipped an absent field still means "not recorded" — every client has always
 * sent all eleven. 0131's fifteen are different: clients written before them
 * (the designer's measurement sheet, the families editor) send a whole profile
 * that does not name them, and reading that silence as "clear it" would erase
 * a build, a size or a provenance line on every save from those screens. So a
 * 0131 field ABSENT from the request keeps its stored value, and one sent as
 * null or empty clears it — the same "empty is not recorded" rule, applied
 * only to what the request actually mentions.
 */
export function mentions(body: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined;
}

/**
 * Every number in a profile: the base eleven by `readNumeric`, 0131's ten by
 * their ranges. Every field is read before any is refused, so a form with two
 * bad fields hears about both at once. `present` lists the 0131 numbers the
 * request mentioned; the others are left as stored (see `mentions`).
 */
export function readNumbers(body: Record<string, unknown>):
  { ok: true; values: Record<MeasurementNumericField, number | null>; present: Set<BodyNumericField> }
  | { ok: false; errors: string[] } {
  const values = {} as Record<MeasurementNumericField, number | null>;
  const present = new Set<BodyNumericField>();
  const errors: string[] = [];
  for (const field of BASE_NUMERIC_FIELDS) {
    const parsed = readNumeric(body[field], field);
    if (parsed.ok) values[field] = parsed.value;
    else errors.push(parsed.error);
  }
  const height = values.heightCm ?? null;
  for (const field of BODY_NUMERIC_FIELDS) {
    if (mentions(body, field)) present.add(field);
    const parsed = readNumeric(body[field], field);
    if (!parsed.ok) { errors.push(parsed.error); continue; }
    if (parsed.value === null) { values[field] = null; continue; }
    const range = bodyRange(field, height);
    if (parsed.value < range.min) {
      errors.push(`${field} must be at least ${range.min} cm — check the unit`);
    } else if (parsed.value > range.max) {
      errors.push(`${field} cannot be more than ${range.max} cm (${range.source}) — check the unit`);
    } else {
      values[field] = parsed.value;
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, values, present };
}

export function readText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 0131's facts off a request body, each NULL when absent or empty — never `''`
 * — and each refused with its own sentence when present and unusable.
 *
 * `measuredOn` is when the numbers were TAKEN, so a date after tomorrow (UTC,
 * which allows for a studio a day ahead of the server) is refused rather than
 * stored as a measurement nobody has taken yet.
 */
export function readFacts(body: Record<string, unknown>, today: Date = new Date()):
  { ok: true; values: Record<FactField, string | null>; present: Set<FactField> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const values: Record<FactField, string | null> = {
    build: null, shirtSize: null, trouserSize: null, measuredOn: null, measuredBy: null,
  };
  const present = new Set<FactField>(
    (Object.keys(FACT_COLUMN) as FactField[]).filter((field) => mentions(body, field)),
  );

  const build = body['build'];
  if (build !== undefined && build !== null && build !== '') {
    if (typeof build === 'string' && (BUILDS as readonly string[]).includes(build)) values.build = build;
    else errors.push('build must be man, woman or child');
  }
  for (const [field, max] of [['shirtSize', 40], ['trouserSize', 40], ['measuredBy', 120]] as const) {
    const raw = body[field];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string') { errors.push(`${field} must be text`); continue; }
    const text = raw.trim();
    if (text === '') continue;
    if (text.length > max) errors.push(`${field} must be ${max} characters or fewer`);
    else values[field] = text;
  }
  const on = body['measuredOn'];
  if (on !== undefined && on !== null && on !== '') {
    const match = typeof on === 'string' ? ISO_DATE.exec(on.trim()) : null;
    const date = match === null ? null : new Date(`${on as string}T00:00:00Z`);
    if (match === null || date === null || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== (on as string).trim()) {
      errors.push('measuredOn must be a date, YYYY-MM-DD');
    } else {
      const tomorrow = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1));
      if (date.getTime() > tomorrow.getTime()) errors.push('measuredOn is when the numbers were taken, so it cannot be in the future');
      else values.measuredOn = (on as string).trim();
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, values, present };
}

/**
 * The (column, value) pairs a whole-profile PUT writes: every base number, body
 * type, shoe size and unit, and each 0131 field the request mentioned (see
 * `mentions`). One function for both tables, so their writers cannot drift.
 */
export function profileColumns(
  numbers: { values: Record<MeasurementNumericField, number | null>; present: Set<BodyNumericField> },
  facts: { values: Record<FactField, string | null>; present: Set<FactField> },
  body: Record<string, unknown>,
  preferredUnit: 'cm' | 'in',
): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const field of BASE_NUMERIC_FIELDS) out.push([NUMERIC_COLUMN[field], numbers.values[field]]);
  for (const field of BODY_NUMERIC_FIELDS) {
    if (numbers.present.has(field)) out.push([NUMERIC_COLUMN[field], numbers.values[field]]);
  }
  out.push(['body_type', readText(body['bodyType'])]);
  out.push(['shoe_size', readText(body['shoeSize'])]);
  out.push(['preferred_unit', preferredUnit]);
  for (const [field, column] of Object.entries(FACT_COLUMN) as [FactField, string][]) {
    if (facts.present.has(field)) out.push([column, facts.values[field]]);
  }
  return out;
}

/** postgres.js returns numeric as a string, on purpose; converted once, here. */
export function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A `date` column as `YYYY-MM-DD`, whichever form the driver returned it in. */
export function toDay(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    // A `date` has no time zone; postgres.js gives local midnight. Read it back locally.
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

/** A row as either table returns it: every shared column, numbers still strings. */
export type SharedRow = Record<string, string | number | Date | null>;

/** The shared columns on the wire, by the names the form uses. */
export function sharedFieldsOf(row: SharedRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of MEASUREMENT_NUMERIC_FIELDS) {
    out[field] = toNumber(row[NUMERIC_COLUMN[field]] as string | null);
  }
  out['bodyType'] = row['body_type'] ?? null;
  out['shoeSize'] = row['shoe_size'] ?? null;
  out['preferredUnit'] = row['preferred_unit'] ?? 'cm';
  out['build'] = row['build'] ?? null;
  out['shirtSize'] = row['shirt_size'] ?? null;
  out['trouserSize'] = row['trouser_size'] ?? null;
  out['measuredOn'] = toDay(row['measured_on'] as Date | string | null);
  out['measuredBy'] = row['measured_by'] ?? null;
  return out;
}
