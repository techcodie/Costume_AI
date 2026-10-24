/**
 * ══ NUMERIC BODY MEASUREMENTS ══
 *
 * ── WHAT CHANGES HERE ──
 *
 * Phase 2 shaped the body in RATIOS: "the chest is at 130% of this reference".
 * That is honest about what it knows and useless to a tailor, because 130% of
 * an unstated body is not a measurement. This module replaces the ratio with a
 * number and a unit — a bust of 91.4cm, edited to 96.5cm — and makes that
 * number what the body engine is driven by.
 *
 * ── SEMANTICS ARE A PROPERTY OF THE MEASUREMENT, NOT OF THE AXIS ──
 *
 * The mistake this exists to prevent is treating every measurement as a
 * horizontal distance across the picture. A bust is a loop around a body; a
 * shoulder width is a straight span across it; a stature is a vertical. They
 * are different KINDS of quantity and they are not interconvertible, so each
 * one below says which it is and nothing derives one from another.
 *
 * ── AND A GIRTH IS NEVER A FRONT WIDTH ──
 *
 * Stated separately because it is the specific fake this module refuses. A
 * front-on view shows how WIDE a body is; a circumference goes round the back
 * as well, and nothing in a photograph knows how deep a body is. Half of a
 * 92cm bust is 46cm, and the body is NOT 46cm wide across the front — it is
 * narrower than that, by however much the cross-section is not a flat ribbon.
 * `body-warp.ts` already states this and calls the approximation what it is;
 * this module never makes it at all. `halfGirthCm` exists and is labelled a
 * half of the loop, not a width.
 */
import type { BodyRegion } from './api';
import type { BodyPointId } from './body-points';
import { cmToIn, inToCm, type MeasurementSection, type MeasurementUnit } from './units';

/**
 * ── THE SIX KINDS OF QUANTITY ──
 *
 *   width               straight across the body, in one view. Shoulder to
 *                       shoulder. It is what a picture can actually show.
 *   circumference       the whole loop, round the back as well. A photograph
 *                       cannot produce one and this module never invents one.
 *   half-circumference  half that loop — how a FLAT pattern piece is measured,
 *                       laid out and taped across. Not a width; see the header.
 *   height              a stature: floor to the crown of the head.
 *   vertical            a vertical distance between two levels on the body,
 *                       such as bust to waist.
 *   point-to-point      a straight span between two landmarks in any
 *                       direction, which is what an arm length is.
 */
export type MeasurementKind =
  | 'width' | 'circumference' | 'half-circumference'
  | 'height' | 'vertical' | 'point-to-point';

export const KIND_LABEL: Record<MeasurementKind, string> = {
  width: 'Width',
  circumference: 'Circumference',
  'half-circumference': 'Half circumference',
  height: 'Height',
  vertical: 'Vertical distance',
  'point-to-point': 'Point to point',
};

/** A one-line description of what the kind means, for a surface that has room
 * to say it. Spelled here so the control and any report use one wording. */
export const KIND_NOTE: Record<MeasurementKind, string> = {
  width: 'Straight across the body, as the front view shows it.',
  circumference: 'All the way round — the front view shows only its width.',
  'half-circumference': 'Half the loop, as a flat pattern piece is measured.',
  height: 'Floor to the crown of the head.',
  vertical: 'A vertical distance between two levels on the body.',
  'point-to-point': 'A straight span between two landmarks.',
};

export type BodyMeasurementId =
  | 'height' | 'shoulder-width' | 'upper-bust' | 'bust' | 'under-bust'
  | 'waist' | 'hip' | 'arm' | 'thigh' | 'leg-length';

export interface BodyMeasurementDef {
  id: BodyMeasurementId;
  displayName: string;
  kind: MeasurementKind;
  /** The landmarks the measurement is taken at or between. */
  landmarks: readonly BodyPointId[];
  /**
   * ── WHERE THIS MEASUREMENT LIVES IN THE STORED VOCABULARY ──
   *
   * The `BodyRegion` a specification measurement would be tagged with, or null
   * when the stored vocabulary has no place for it.
   *
   * Null is not an oversight and it is not a gap to paper over. `BodyRegion` is
   * a CHECK-constrained column shared with the API, it has exactly one `chest`,
   * and its `length` means a GARMENT length rather than a person's stature.
   * Widening it is a migration in `packages/db`, which is Ritik's. So the three
   * measurements that do not fit are carried by the body engine and the surface
   * says they are not stored — which is a smaller lie than filing a stature
   * under "length" and letting the croquis stretch a figure by it.
   */
  region: BodyRegion | null;
  /** Sanity bounds, in centimetres. A measurement outside these is a typo or a
   * unit confusion, not a person. */
  minCm: number;
  maxCm: number;
  /**
   * An ordinary adult figure, in centimetres.
   *
   * A STARTING POINT and nothing more — it is what an unmeasured field opens
   * at, and every surface that shows one says it is a standard figure rather
   * than this actor. A default presented as a measurement is the prototype's
   * invented-number failure.
   */
  standardCm: number;
}

/**
 * The nine, head to toe — so a list of them reads like a body rather than like
 * an alphabetised index, the same ordering rule `BODY_REGIONS_HEAD_TO_TOE`
 * follows for the same reason.
 */
export const BODY_MEASUREMENTS: readonly BodyMeasurementDef[] = [
  {
    id: 'height', displayName: 'Height', kind: 'height',
    landmarks: [], region: 'height',
    minCm: 60, maxCm: 230, standardCm: 168,
  },
  {
    id: 'shoulder-width', displayName: 'Shoulder width', kind: 'width',
    landmarks: ['left-shoulder', 'right-shoulder'], region: 'shoulder',
    minCm: 20, maxCm: 70, standardCm: 39.5,
  },
  {
    id: 'upper-bust', displayName: 'Upper bust', kind: 'circumference',
    landmarks: ['upper-bust'], region: 'upper-bust',
    minCm: 50, maxCm: 180, standardCm: 86,
  },
  {
    id: 'bust', displayName: 'Bust', kind: 'circumference',
    landmarks: ['bust'], region: 'chest',
    minCm: 50, maxCm: 200, standardCm: 91.5,
  },
  {
    id: 'under-bust', displayName: 'Under bust', kind: 'circumference',
    landmarks: ['under-bust'], region: 'under-bust',
    minCm: 45, maxCm: 180, standardCm: 76,
  },
  {
    id: 'waist', displayName: 'Waist', kind: 'circumference',
    landmarks: ['waist'], region: 'waist',
    minCm: 45, maxCm: 200, standardCm: 74,
  },
  {
    id: 'hip', displayName: 'Hip', kind: 'circumference',
    landmarks: ['left-hip', 'right-hip'], region: 'hip',
    minCm: 50, maxCm: 200, standardCm: 97,
  },
  {
    id: 'arm', displayName: 'Arm length', kind: 'point-to-point',
    landmarks: ['left-shoulder', 'left-wrist'], region: 'sleeve',
    minCm: 25, maxCm: 100, standardCm: 58,
  },
  {
    id: 'thigh', displayName: 'Thigh', kind: 'circumference',
    landmarks: ['left-thigh', 'right-thigh'], region: 'thigh',
    minCm: 25, maxCm: 110, standardCm: 56,
  },
  /**
   * LEG LENGTH — hip level to the floor, straight down. A VERTICAL distance,
   * and the first measurement here that is one.
   *
   * Not bound to `inseam`, though it looks like it should be. An inseam runs
   * from the crotch to the floor along the inside of the leg; this runs from the
   * hip level on the outside. They differ by the depth of the seat, and filing
   * one under the other's name would put the wrong number on a trouser pattern.
   *
   * The standard is not typed from a chart: it is the stand-in's own leg, the
   * hip-to-floor fraction of its crown-to-floor stature (0.452 / 0.898)
   * applied to the standard 168cm height — 84.47cm, shown to the half
   * centimetre. The ENGINE reads the unrounded length off the figure itself,
   * because scaling against the rounded one moved the crown when legs were
   * traded for torso at a fixed height.
   */
  {
    id: 'leg-length', displayName: 'Leg length', kind: 'vertical',
    landmarks: ['left-hip', 'left-ankle'], region: null,
    minCm: 40, maxCm: 130, standardCm: 84.5,
  },
];

/**
 * Which form section each measurement is shown in — the same Basic / Upper
 * body / Lower body split the character measurement form uses
 * (`MEASUREMENT_SECTIONS`). Presentation only: ids, bindings and regions are
 * untouched by it. A Record, so a new id without a section fails to compile.
 */
export const BODY_MEASUREMENT_SECTION: Record<BodyMeasurementId, MeasurementSection> = {
  height: 'basic',
  'shoulder-width': 'upper',
  'upper-bust': 'upper',
  bust: 'upper',
  'under-bust': 'upper',
  waist: 'upper',
  arm: 'upper',
  hip: 'lower',
  thigh: 'lower',
  'leg-length': 'lower',
};

const BY_ID = new Map<BodyMeasurementId, BodyMeasurementDef>(
  BODY_MEASUREMENTS.map((m) => [m.id, m]),
);

export function measurementDef(id: BodyMeasurementId): BodyMeasurementDef {
  const found = BY_ID.get(id);
  /* THROW. The union and the table are built from each other, so an unknown id
     means they have come apart — and a placeholder definition would give a
     measurement a standard value and a unit, which is a number on a fitting
     sheet that nobody took. */
  if (found === undefined) throw new Error(`unknown body measurement: ${String(id)}`);
  return found;
}

/** Every value the body engine holds, in CENTIMETRES — the canonical unit this
 * codebase stores every length in (`lib/units.ts` says why). A measurement
 * nobody has given a value to is absent rather than zero: "not measured" and
 * "measures nothing" are different facts. */
export type BodyMeasurements = Partial<Record<BodyMeasurementId, number>>;

export type Validity = 'ok' | 'empty' | 'not-a-number' | 'too-small' | 'too-large';

export const VALIDITY_NOTE: Record<Exclude<Validity, 'ok' | 'empty'>, string> = {
  'not-a-number': 'Enter a number.',
  'too-small': 'Smaller than any body this could describe — check the unit.',
  'too-large': 'Larger than any body this could describe — check the unit.',
};

/**
 * ── WHAT THE USER TYPED, CHECKED AND CONVERTED ──
 *
 * Out-of-range is REFUSED rather than clamped, which is the opposite of what
 * the Phase 2 shape sliders do, and deliberately. A slider has stops a hand can
 * feel, so clamping is the control doing its job. A typed number has none: 920
 * where 92 was meant is a plausible keystroke, and silently storing 200 would
 * put a measurement on a fitting sheet that nobody took. The commonest cause is
 * a unit confusion — 36 typed while the field is in centimetres — so the
 * message says to check the unit rather than just refusing.
 */
export function readMeasurement(
  raw: string, unit: MeasurementUnit, def: Pick<BodyMeasurementDef, 'minCm' | 'maxCm'>,
): { value: number | null; validity: Validity } {
  const trimmed = raw.trim();
  if (trimmed === '') return { value: null, validity: 'empty' };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { value: null, validity: 'not-a-number' };
  const cm = unit === 'cm' ? parsed : inToCm(parsed);
  if (cm < def.minCm) return { value: null, validity: 'too-small' };
  if (cm > def.maxCm) return { value: null, validity: 'too-large' };
  /* One decimal in cm — the precision `lib/units.ts` rounds every other
     length in this product to. NOT the column's: `base_value_cm` is
     numeric(6,2) and could hold 91.44. Matching the table matters more than
     the extra digit, because two fields writing one measurement at two
     precisions is two values for one fact. The cost is visible and shared with
     the table: 36in is stored as 91.4cm and reads back as 35.98in. */
  return { value: Math.round(cm * 10) / 10, validity: 'ok' };
}

/** A stored centimetre value as the field should show it. Two decimals in
 * inches, because 92cm is 36.22" and a millimetre is a seam allowance. */
export function showMeasurement(cm: number | null, unit: MeasurementUnit): string {
  if (cm === null) return '';
  return unit === 'cm'
    ? String(Math.round(cm * 10) / 10)
    : String(Math.round(cmToIn(cm) * 100) / 100);
}

/**
 * HALF A GIRTH. Half the loop, which is how a flat pattern piece is taped.
 *
 * NOT the front width, and the name says so. A 92cm bust is 46cm half — and
 * the body is narrower than 46cm across the front, because the loop goes round
 * a shape with depth. Anything that wants a width has to get it from the
 * landmarks, which is where a width actually lives.
 */
export function halfGirthCm(cm: number): number {
  return cm / 2;
}

/** Only a loop has a half. Asking for the half of a stature is a category
 * error, and returning one would invite it to be drawn. */
export function hasHalfGirth(def: BodyMeasurementDef): boolean {
  return def.kind === 'circumference';
}

/** A value and its unit, as a sentence — so every surface spells a measurement
 * the same way and no caller reinvents the rounding. */
export function measurementLabel(cm: number | null, unit: MeasurementUnit): string {
  if (cm === null) return 'not measured';
  return `${showMeasurement(cm, unit)}${unit === 'cm' ? 'cm' : 'in'}`;
}

/* ── Where a body measurement's number actually lives ──────────────────────
 *
 * ── IT IS THE SPECIFICATION'S, NOT A SECOND COPY ──
 *
 * `specification_poms` already stores measurements: a value per size, in
 * centimetres, tagged with a body region, autosaved, graded and tolerated. The
 * body engine must not grow a parallel set of the same numbers — two stores for
 * one fact is the drift this repository keeps finding, and here it would be
 * worse than usual, because the croquis and the photo projection already read
 * the first one. A bust edited in two places that disagree is two bodies.
 *
 * So a body measurement BINDS to the specification's own measurement for its
 * region, reads its value from there, and writes back through the same
 * autosaved path the measurement table uses. That is where persistence comes
 * from: not from anything added here.
 */
import { pomBodyCm, regionForPom } from './fit';
import type { SpecificationPom } from './api';

export type Binding =
  /** Exactly one specification measurement carries this region, so the number
   * has one home and can be edited here. */
  | { state: 'bound'; pomId: string; pomName: string; valueCm: number | null }
  /**
   * SEVERAL measurements carry this region.
   *
   * Read-only on purpose. The drawing needs one number per region and takes
   * the mean (`bodyByRegion`), but a mean has no single home to write back to
   * — picking one of them would put a typed value into whichever row happened
   * to sort first, which is the address-by-position mistake in a new costume.
   * The surface shows the aggregate and sends the user to the table.
   */
  | { state: 'several'; count: number; valueCm: number | null }
  /**
   * No specification measurement can carry this one.
   *
   * `BodyRegion` has exactly one `chest`, and its `length` means a GARMENT
   * length rather than a stature, so height, upper bust and under bust have
   * nowhere to go. They live in the body engine for the session and the
   * surface says they are not stored. Filing a stature under "length" would be
   * worse than saying so: the croquis would stretch a figure by it.
   */
  | { state: 'unstored'; valueCm: number | null }
  /**
   * It HAS a home in the stored vocabulary — nothing is filed under it yet.
   *
   * A separate state from `unstored`, and the distinction is the whole reason
   * both exist. "There is nowhere to put this" and "there is a place and it is
   * empty" send a person to different actions: the first is a schema
   * limitation to report, the second is a measurement to go and take. Telling
   * somebody no column exists when one is waiting for them is the kind of
   * small false statement that stops a surface being trusted.
   */
  | { state: 'unmeasured'; region: BodyRegion; valueCm: number | null };

/**
 * Resolve every body measurement against the specification's own.
 *
 * `local` carries the values for the ones that have no stored home, so an
 * unstored measurement is still a real number for the session rather than a
 * blank that pretends nothing was entered.
 */
export function bindMeasurements(
  poms: readonly SpecificationPom[],
  sizeLabel: string,
  local: BodyMeasurements,
): Record<BodyMeasurementId, Binding> {
  const out = {} as Record<BodyMeasurementId, Binding>;
  for (const def of BODY_MEASUREMENTS) {
    if (def.region === null) {
      out[def.id] = { state: 'unstored', valueCm: local[def.id] ?? null };
      continue;
    }
    const matching = poms.filter((p) => regionForPom(p) === def.region);
    const only = matching[0];
    if (matching.length === 1 && only !== undefined) {
      out[def.id] = {
        state: 'bound',
        pomId: only.id,
        pomName: only.pomName ?? 'Unnamed measurement',
        valueCm: pomBodyCm(only, sizeLabel),
      };
      continue;
    }
    if (matching.length > 1) {
      /* The mean, which is what the drawing uses. Reported, never written. */
      const values = matching
        .map((p) => pomBodyCm(p, sizeLabel))
        .filter((v): v is number => v !== null);
      const mean = values.length === 0
        ? null
        : Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
      out[def.id] = { state: 'several', count: matching.length, valueCm: mean };
      continue;
    }
    /* A region nothing is filed under yet. Editable for the session, and the
       note says where its permanent home is rather than claiming there is
       none. */
    out[def.id] = {
      state: 'unmeasured', region: def.region, valueCm: local[def.id] ?? null,
    };
  }
  return out;
}

/** What a binding is worth saying about itself, once, so the panel and any
 * report use one wording. */
export const BINDING_NOTE: Record<Binding['state'], string> = {
  bound: 'Saved on this specification.',
  several: 'Several measurements carry this region — edit them in the table.',
  unstored: 'Held for this session only; no column stores it yet.',
  unmeasured: 'Held for this session — add a measurement in the table to store it.',
};
