/**
 * ══ BODY TYPE PRESETS — PHASE 7 ══
 *
 * A body type is a STARTING SET OF MEASUREMENTS, and nothing else.
 *
 *     body type -> measurements -> parameters -> landmarks -> deformation
 *
 * Choosing "Curvy" writes Curvy's measurements through the same paths a person
 * typing them would use, and the Phase 5 engine does the rest. There is no
 * Curvy geometry anywhere — no outline, no landmark table, no scale factor. A
 * preset that drew its own shape would be a second body the measurements do
 * not describe, and the first manual edit would snap from one to the other.
 *
 * ── NOT A CLASSIFICATION ──
 *
 * Five convenient places to start a fitting from. Nobody's body is one of
 * them, every field stays editable once one is chosen, and a body between two
 * of them is as valid as either. The descriptions say what the numbers do, not
 * what a body is, and make no claim about health.
 *
 * ── WHERE THE NUMBERS COME FROM ──
 *
 * Regular IS the engine's reference figure: the standard values
 * `body-measurements.ts` declares, read from there rather than typed again, so
 * choosing it draws the stand-in at every width exactly. The other four are
 * demo starting points, chosen inside the existing validity bounds and at the
 * product's one decimal, and coherent with their descriptions. The model test
 * states each of those claims — Curvy has the largest bust-to-waist and
 * hip-to-waist differences, Athletic the broadest shoulders, Plus Size the
 * largest girths — so a profile that drifts from its description fails.
 */
import {
  BODY_MEASUREMENTS, readMeasurement,
  type Binding, type BodyMeasurementDef, type BodyMeasurementId,
} from './body-measurements';

export type BodyTypeId = 'slim' | 'regular' | 'curvy' | 'athletic' | 'plus-size';

export interface BodyTypePreset {
  /** Stable, and never shown: the name can be reworded without moving it. */
  id: BodyTypeId;
  displayName: string;
  /** What the starting numbers do, in a sentence. A UX description only. */
  description: string;
  /** EVERY body measurement, in centimetres — the same keys and unit the
   * Phase 4 model and the Phase 5 engine use. Not a second measurement system:
   * this object is passed to them as it is. */
  measurements: Readonly<Record<BodyMeasurementId, number>>;
}

const STANDARD = Object.fromEntries(
  BODY_MEASUREMENTS.map((d) => [d.id, d.standardCm]),
) as Record<BodyMeasurementId, number>;

/** Head to toe in the order the Measure panel lists them isn't needed here —
 * every profile names every measurement, and the keys are checked by type. */
export const BODY_TYPES: readonly BodyTypePreset[] = [
  {
    id: 'slim',
    displayName: 'Slim',
    description: 'Balanced proportions with a relatively narrower waist and body profile.',
    measurements: {
      height: 170, 'shoulder-width': 37.5, 'upper-bust': 81, bust: 84, 'under-bust': 71,
      waist: 64, hip: 89, arm: 59, thigh: 50, 'leg-length': 87,
    },
  },
  {
    id: 'regular',
    displayName: 'Regular',
    description: 'Balanced starting proportions for general costume fitting — the reference figure.',
    measurements: STANDARD,
  },
  {
    id: 'curvy',
    displayName: 'Curvy',
    description: 'More pronounced differences between bust, waist and hip.',
    measurements: {
      height: 166, 'shoulder-width': 38.5, 'upper-bust': 88, bust: 99, 'under-bust': 76,
      waist: 71, hip: 106, arm: 57, thigh: 61, 'leg-length': 82,
    },
  },
  {
    id: 'athletic',
    displayName: 'Athletic',
    description: 'Broader shoulders and a fuller upper torso and limbs, with a more structured profile.',
    measurements: {
      height: 172, 'shoulder-width': 44, 'upper-bust': 94, bust: 96, 'under-bust': 82,
      waist: 74, hip: 96, arm: 60, thigh: 58, 'leg-length': 87,
    },
  },
  {
    id: 'plus-size',
    displayName: 'Plus Size',
    description: 'A larger starting measurement profile with proportionate body dimensions.',
    measurements: {
      height: 166, 'shoulder-width': 42, 'upper-bust': 104, bust: 112, 'under-bust': 96,
      waist: 100, hip: 120, arm: 58, thigh: 70, 'leg-length': 81,
    },
  },
];

export const BODY_TYPE_IDS: readonly BodyTypeId[] = BODY_TYPES.map((t) => t.id);

export function bodyTypePreset(id: BodyTypeId): BodyTypePreset {
  const found = BODY_TYPES.find((t) => t.id === id);
  /* THROW: the union and the table are built from each other, and a stand-in
     preset would write measurements nobody chose. */
  if (found === undefined) throw new Error(`unknown body type: ${String(id)}`);
  return found;
}

/**
 * Whether a profile would pass the SAME check a typed value passes — the
 * Phase 4 bounds and its one-decimal precision — so a preset can never put a
 * number in the model that the Measure panel would have refused.
 */
export function presetProblems(preset: BodyTypePreset): string[] {
  const problems: string[] = [];
  for (const def of BODY_MEASUREMENTS) {
    const v = preset.measurements[def.id];
    if (!Number.isFinite(v)) { problems.push(`${def.displayName}: not a number`); continue; }
    const read = readMeasurement(String(v), 'cm', def);
    if (read.validity !== 'ok') problems.push(`${def.displayName}: ${read.validity}`);
    else if (read.value !== v) problems.push(`${def.displayName}: not at one decimal`);
  }
  return problems;
}

/** Half a millimetre: the measurements are held at one decimal of a cm, so
 * anything closer than this is the same value read back. */
export const MATCH_TOLERANCE_CM = 0.05;

export function differs(from: number | null, to: number): boolean {
  return from === null || Math.abs(from - to) > MATCH_TOLERANCE_CM;
}

/**
 * Which measurements no longer match the preset — what makes a body
 * "Curvy · Customized". Derived from the measurements every render, never
 * stored, so nothing can re-apply the preset over an edit: the edit IS the
 * state, and this only describes it.
 */
export function presetDifferences(
  preset: BodyTypePreset, current: Readonly<Partial<Record<BodyMeasurementId, number | null>>>,
): BodyMeasurementId[] {
  return BODY_MEASUREMENTS
    .filter((d) => differs(current[d.id] ?? null, preset.measurements[d.id]))
    .map((d) => d.id);
}

/**
 * ONE WRITE PER MEASUREMENT, THROUGH THE PATH THAT MEASUREMENT ALREADY USES.
 *
 *   stored   one specification measurement carries it — the value goes to
 *            that measurement, autosaved, exactly as typing it would; this is
 *            also what Live Body reads, so the photograph follows
 *   session  it has no stored home, or nothing is filed under it yet — held
 *            for the session, as a typed value is
 *   blocked  several measurements carry it (a mean has no single home to
 *            write back to), or the surface is read-only. REPORTED, never
 *            skipped quietly: a preset that half-applied and said nothing
 *            would call a body Curvy that is not.
 */
export type PresetWrite = {
  id: BodyMeasurementId;
  displayName: string;
  to: number;
  from: number | null;
} & (
  | { via: 'stored'; pomId: string }
  | { via: 'session' }
  | { via: 'blocked'; why: 'several' | 'read-only'; count: number }
);

/**
 * ONE MEASUREMENT'S WRITE — the rule above, for a single value.
 *
 * A preset is this, once per measurement. A reference person's estimate
 * (Phase 9) is this too, for the few measurements a picture can give: one rule
 * with two callers, so a value can never reach the body by a route a typed
 * value or a preset would not take.
 */
export function planMeasurement(
  def: BodyMeasurementDef, to: number, b: Binding, canStore: boolean,
): PresetWrite {
  const base = { id: def.id, displayName: def.displayName, to, from: b.valueCm };
  if (b.state === 'bound') {
    return canStore
      ? { ...base, via: 'stored', pomId: b.pomId }
      : { ...base, via: 'blocked', why: 'read-only', count: 1 };
  }
  if (b.state === 'several') return { ...base, via: 'blocked', why: 'several', count: b.count };
  return { ...base, via: 'session' };
}

export function planPreset(
  preset: BodyTypePreset,
  bound: Readonly<Record<BodyMeasurementId, Binding>>,
  canStore: boolean,
): PresetWrite[] {
  return BODY_MEASUREMENTS.map((def) => planMeasurement(def, preset.measurements[def.id], bound[def.id], canStore));
}

/** The saved specification values a preset would overwrite — what the
 * surface asks about before doing it. */
export function replacesSaved(plan: readonly PresetWrite[]): PresetWrite[] {
  return plan.filter((w) => w.via === 'stored' && w.from !== null && differs(w.from, w.to));
}
