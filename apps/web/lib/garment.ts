/**
 * ══ GARMENT FIT: WHAT A COSTUME IS, AND HOW MUCH ROOM IT HAS ══
 *
 * ── THE GAP THIS CLOSES ──
 *
 * The croquis has drawn clothing since long before this file existed, and it
 * drew it at `EASE = 1.4` — one number, in the SVG's own 200×250 coordinate
 * space, applied to every garment on every body at every region. That is a
 * DRAWING INSET. It is not an allowance: it is not centimetres, it does not
 * differ between a fitted shirt and an oversized coat, it does not differ
 * between a chest and a cuff, and no costume person could read it, print it,
 * or work to it. It made the clothing visible; it said nothing true.
 *
 * Ease is the third number in the costume workflow, and the schema already
 * named the other two: `character_measurements` is a BODY, and a
 * `measurement_specification` is a GARMENT. Between them sits the quantity
 * this file supplies —
 *
 *     garment measurement  =  body measurement  +  ease
 *
 * — for the regions a given garment actually encloses, and for no others.
 *
 * ── THESE NUMBERS ARE PRODUCT DEFAULTS, NOT INDUSTRY STANDARDS ──
 *
 * Said plainly because the temptation to dress a guess as a standard is
 * exactly what this repository keeps refusing elsewhere. Nobody has given this
 * project a pattern book. The allowances below are ORDINARY, PLAUSIBLE ROOM
 * for each kind of garment at each fit — the sort of figure a costume
 * supervisor would recognise and then adjust — and they are configurable for
 * that reason. Every region a user cares about can be overridden by hand
 * (`specification_ease_overrides`), and an override is always shown as an
 * override rather than silently replacing the default.
 *
 * They live here rather than in the database on purpose: storing a guess in
 * the schema makes every future adjustment a migration, and 0061's own header
 * says so.
 *
 * ── AND EASE IS NOT TOLERANCE ──
 *
 * `specification_poms.tolerance_cm` is a MANUFACTURING allowance a tailor
 * works to, and its own comment is emphatic that it is never blended into any
 * value. Ease is the opposite kind of number: it IS the difference between the
 * body and the garment, and a garment measurement is meaningless without it.
 * The two are never added to each other anywhere.
 */
import type { BodyRegion, FitProfile, GarmentType, MeasurementType } from './api';

export type { FitProfile, GarmentType };

export const FIT_PROFILES: readonly FitProfile[] = ['fitted', 'regular', 'relaxed', 'oversized'];

export const FIT_LABELS: Record<FitProfile, string> = {
  fitted: 'Fitted', regular: 'Regular', relaxed: 'Relaxed', oversized: 'Oversized',
};

/**
 * How the garment covers the body, which decides what gets DRAWN — separate
 * from `regions`, which decides what gets EASE. A dress covers both halves
 * with one piece; a skirt covers the bottom half with no legs in it.
 */
export type Coverage = 'top' | 'bottom' | 'full';
/** Where a garment stops, named by the body landmark rather than a number, so
 * a longer body moves the hem with it instead of leaving it behind. */
export type Hem = 'waist' | 'hip' | 'lowHip' | 'midThigh' | 'knee' | 'calf' | 'ankle';
export type SleeveCut = 'none' | 'short' | 'long';
export type Neckline = 'none' | 'crew' | 'v' | 'lapel' | 'band';
/** What happens below the waistband. `drape` is a skirt: one piece, no legs. */
export type LegCut = 'none' | 'shorts' | 'full' | 'drape';

export interface GarmentPattern {
  label: string;
  /** One line a costume person can read, shown under the picker. */
  note: string;
  coverage: Coverage;
  /**
   * WHICH REGIONS THIS GARMENT ENCLOSES, and therefore the only regions that
   * get an allowance. This is the whole reason `garment_type` is a controlled
   * vocabulary rather than the free-text `measurement_categories` label: a
   * skirt has no chest ease and a t-shirt has no inseam, and no amount of
   * care with a free-text name can answer that question.
   */
  regions: readonly BodyRegion[];
  /** Where the UPPER piece stops — or, for a skirt or dress, the whole
   * garment. */
  hem: Hem;
  /**
   * Where a trouser leg stops, which is a DIFFERENT question from where the
   * body of the garment stops and was briefly the same field. A base layer's
   * top ends at the waist while its leggings run to the ankle; one `hem`
   * cannot say both, and making it try cut the legs off at the waist.
   * Meaningless for a garment with no legs, and set to 'ankle' there rather
   * than made optional, so no reader has to handle an absent value.
   */
  legHem: Hem;
  sleeve: SleeveCut;
  neckline: Neckline;
  legs: LegCut;
  /**
   * How much room this KIND of garment carries, relative to the fit profile's
   * own allowance. A coat goes over a shirt and a jumper; a t-shirt goes over
   * skin. One documented number per type rather than a second full table,
   * because the difference between garment types really is close to a single
   * proportion once the fit profile has said how generous the cut is.
   */
  easeScale: number;
}

/**
 * The vocabulary. Every entry here must exist in the CHECK on
 * `measurement_specifications.garment_type` (0061) and in `GARMENT_TYPES` in
 * the API route — three lists, and a value missing from any of them is a save
 * that fails at the boundary rather than a wrong drawing.
 */
export const GARMENT_TYPES: readonly GarmentType[] = [
  'top', 'tshirt', 'blouse', 'jacket', 'dress',
  'trousers', 'skirt', 'shorts',
  'costume_top', 'costume_bottom', 'custom',
];

const UPPER: readonly BodyRegion[] = ['neck', 'shoulder', 'chest', 'waist', 'sleeve'];
const LOWER: readonly BodyRegion[] = ['waist', 'hip', 'thigh', 'knee', 'ankle', 'inseam'];

export const GARMENT_PATTERNS: Record<GarmentType, GarmentPattern> = {
  top: {
    label: 'Shirt / Top', note: 'Long sleeve, hem below the hip.',
    coverage: 'top', regions: [...UPPER, 'hip'], hem: 'lowHip',
    legHem: 'ankle', sleeve: 'long', neckline: 'band', legs: 'none', easeScale: 1,
  },
  tshirt: {
    label: 'T-Shirt', note: 'Short sleeve, hem at the hip. Worn against the skin.',
    coverage: 'top', regions: UPPER, hem: 'hip',
    legHem: 'ankle', sleeve: 'short', neckline: 'crew', legs: 'none', easeScale: 0.85,
  },
  blouse: {
    label: 'Blouse', note: 'Long sleeve, open neckline, hem at the hip.',
    coverage: 'top', regions: [...UPPER, 'hip'], hem: 'hip',
    legHem: 'ankle', sleeve: 'long', neckline: 'v', legs: 'none', easeScale: 0.95,
  },
  jacket: {
    label: 'Jacket / Coat', note: 'Cut to go over another layer, so it carries more room.',
    coverage: 'top', regions: [...UPPER, 'hip'], hem: 'lowHip',
    legHem: 'ankle', sleeve: 'long', neckline: 'lapel', legs: 'none', easeScale: 1.35,
  },
  dress: {
    label: 'Dress', note: 'One piece through chest, waist and hip. Hem at the knee.',
    coverage: 'full', regions: [...UPPER, 'hip', 'length'], hem: 'knee',
    legHem: 'ankle', sleeve: 'short', neckline: 'v', legs: 'drape', easeScale: 1,
  },
  trousers: {
    label: 'Trousers / Pants', note: 'Waistband, two legs, hem at the ankle.',
    coverage: 'bottom', regions: LOWER, hem: 'ankle',
    legHem: 'ankle', sleeve: 'none', neckline: 'none', legs: 'full', easeScale: 1,
  },
  skirt: {
    label: 'Skirt', note: 'Waistband and a draped hem — no leg seam.',
    coverage: 'bottom', regions: ['waist', 'hip', 'length'], hem: 'knee',
    legHem: 'knee', sleeve: 'none', neckline: 'none', legs: 'drape', easeScale: 1.05,
  },
  shorts: {
    label: 'Shorts', note: 'Waistband, two legs, hem at mid-thigh.',
    coverage: 'bottom', regions: ['waist', 'hip', 'thigh', 'inseam'], hem: 'midThigh',
    legHem: 'midThigh', sleeve: 'none', neckline: 'none', legs: 'shorts', easeScale: 1,
  },
  costume_top: {
    label: 'Costume Top', note: 'A period or character top with no standard cut.',
    coverage: 'top', regions: [...UPPER, 'hip'], hem: 'hip',
    legHem: 'ankle', sleeve: 'long', neckline: 'crew', legs: 'none', easeScale: 1,
  },
  costume_bottom: {
    label: 'Costume Bottom', note: 'A period or character bottom with no standard cut.',
    coverage: 'bottom', regions: LOWER, hem: 'ankle',
    legHem: 'ankle', sleeve: 'none', neckline: 'none', legs: 'full', easeScale: 1,
  },
  custom: {
    label: 'Custom', note: 'Every region gets an allowance. Override the ones that matter.',
    coverage: 'full', regions: ['neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'thigh', 'knee', 'ankle', 'inseam'],
    hem: 'hip', legHem: 'ankle', sleeve: 'long', neckline: 'crew', legs: 'full', easeScale: 1,
  },
};

/**
 * WHAT A SPECIFICATION WITH NO GARMENT TYPE DRAWS.
 *
 * NULL means nobody has said what the costume is, which is every specification
 * that predates 0061. It is not "no clothes" and it is not a twelfth garment —
 * it is the neutral base layer the croquis already drew before there was a
 * garment type at all, so choosing nothing changes nothing. It gets the
 * regular profile's allowance so the figure still reads as dressed, and the UI
 * says plainly that the costume is unspecified.
 */
export const BASE_LAYER: GarmentPattern = {
  label: 'Not set', note: 'No costume chosen — a neutral base layer, at the regular allowance.',
  coverage: 'full',
  regions: ['neck', 'shoulder', 'chest', 'waist', 'hip', 'thigh', 'knee', 'ankle'],
  hem: 'waist', legHem: 'ankle', sleeve: 'none', neckline: 'crew', legs: 'full', easeScale: 1,
};

export function patternFor(type: GarmentType | null): GarmentPattern {
  return type === null ? BASE_LAYER : GARMENT_PATTERNS[type];
}

/**
 * ══ THE ALLOWANCE TABLE, IN CENTIMETRES ══
 *
 * Per fit profile, per region, for a garment of `easeScale` 1. Written out in
 * full rather than as a base row times a multiplier, because the regions do
 * not all scale together and a table you can read is worth more than an
 * expression you have to evaluate.
 *
 * WHAT EACH COLUMN MEANS. The girths — neck, chest, waist, hip, thigh, knee,
 * ankle — are added to a CIRCUMFERENCE: a 100cm chest in a garment with 8cm of
 * chest ease is a 108cm garment chest. `shoulder` is a point-to-point breadth
 * and gets far less, because a shoulder seam that overhangs by as much as a
 * chest is generous is a dropped shoulder, which is a cut and not a fit.
 * `sleeve` and `inseam` are LENGTH allowances — a sleeve is cut a little past
 * the wrist and a trouser breaks on the shoe — and `length` is a garment-length
 * allowance which stays at zero: where a hem falls is the pattern's business
 * (`GarmentPattern.hem`), not an ease.
 *
 * WHY THE STEPS ARE THE SIZE THEY ARE. Fitted is close enough to read as
 * tailored; regular is the ordinary ready-to-wear room most costumes are built
 * with; relaxed reads as deliberately loose; oversized reads as a silhouette
 * choice rather than a fit. They roughly double across the range at the chest,
 * which is what makes the four visibly different on the figure — the point of
 * having four at all.
 *
 * ALL OF IT IS A CONFIGURABLE DEFAULT. None of it is claimed to be a standard.
 */
export const FIT_EASE_CM: Record<FitProfile, Record<BodyRegion, number>> = {
  fitted: {
    neck: 1.5, shoulder: 0.5, chest: 4, waist: 4, hip: 4,
    sleeve: 1, inseam: 1, thigh: 3, knee: 3, ankle: 2, length: 0,
  },
  regular: {
    neck: 2.5, shoulder: 1.5, chest: 8, waist: 8, hip: 8,
    sleeve: 1.5, inseam: 2, thigh: 6, knee: 6, ankle: 4, length: 0,
  },
  relaxed: {
    neck: 3.5, shoulder: 3, chest: 14, waist: 14, hip: 13,
    sleeve: 2, inseam: 2, thigh: 10, knee: 10, ankle: 7, length: 0,
  },
  oversized: {
    neck: 5, shoulder: 6, chest: 24, waist: 24, hip: 22,
    sleeve: 3, inseam: 2, thigh: 16, knee: 16, ankle: 12, length: 0,
  },
};

/**
 * WHAT EACH ALLOWANCE IS ADDED TO — the paragraph above, made machine-readable.
 *
 * `FIT_EASE_CM`'s own header says it in prose: the girths are added to a
 * CIRCUMFERENCE, `shoulder` is a point-to-point breadth, `sleeve` and `inseam`
 * are lengths. That sentence had no effect on anything, so a measurement taken
 * as a chest WIDTH could be handed a chest GIRTH's 8cm — wrong by roughly a
 * factor of π, and invisible, because the sum is a perfectly plausible number.
 *
 * This is the same statement as a value, so `fitForPom` can refuse the pairing
 * rather than produce a garment nobody could cut. It sits here, immediately
 * below the table it describes, so the two cannot drift.
 *
 * NOT THE SAME LIST AS `CIRCUMFERENCE_BY_CONVENTION`, and deliberately so.
 * That one PROPOSES a measurement type when a user picks a region and is only
 * ever a suggestion — a bicep girth is a girth whatever any convention says.
 * This one states what a stored number in the table above means. They must not
 * contradict each other, and `axisDisagreements()` in lib/fit.ts asserts they
 * do not; they are still answers to different questions. (Knee and ankle are
 * girths here and are absent from the convention set, which predates them.)
 */
export const EASE_AXIS: Record<BodyRegion, MeasurementType> = {
  neck: 'circumference',
  shoulder: 'point_to_point',
  chest: 'circumference',
  waist: 'circumference',
  hip: 'circumference',
  sleeve: 'point_to_point',
  inseam: 'point_to_point',
  thigh: 'circumference',
  knee: 'circumference',
  ankle: 'circumference',
  length: 'point_to_point',
};

/** Where one region's allowance came from. `none` means this garment does not
 * enclose the region at all, which is a different fact from an allowance of
 * zero — and the two must never render the same way. */
export type EaseSource = 'profile' | 'override' | 'none';

export interface RegionEase {
  region: BodyRegion;
  cm: number;
  source: EaseSource;
  /** What the profile would have given, kept even when overridden so the UI
   * can show what was replaced rather than only what replaced it. */
  profileCm: number;
}

/** Allowances land on the half-centimetre. A production sheet reading
 * "10.8cm" implies a precision this table does not have; 11 does not. */
function round(cm: number): number {
  return Math.round(cm * 2) / 2;
}

/**
 * Every region's allowance for one garment, in centimetres.
 *
 * Returns an entry for EVERY region, including the ones this garment does not
 * enclose — those carry `source: 'none'` and `cm: 0`. Returning a short list
 * instead would force every caller to decide what an absent region means, and
 * the two answers ("no allowance" and "not covered") are exactly the pair this
 * product must keep apart.
 */
export function easeFor(
  type: GarmentType | null,
  fit: FitProfile,
  overrides: Readonly<Record<string, number>>,
  regions: readonly BodyRegion[],
): Record<BodyRegion, RegionEase> {
  const pattern = patternFor(type);
  const covered = new Set<string>(pattern.regions);
  const table = FIT_EASE_CM[fit];
  const out = {} as Record<BodyRegion, RegionEase>;
  for (const region of regions) {
    const profileCm = round(table[region] * pattern.easeScale);
    if (!covered.has(region)) {
      out[region] = { region, cm: 0, source: 'none', profileCm };
      continue;
    }
    const override = overrides[region];
    out[region] = override === undefined
      ? { region, cm: profileCm, source: 'profile', profileCm }
      : { region, cm: override, source: 'override', profileCm };
  }
  return out;
}
