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
import type {
  BodyRegion, FitProfile, GarmentIdentity, GarmentType, MeasurementType,
} from './api';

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
    /* 0068. No pattern covers these, so a measurement tagged to one reads as
       `uncovered` — but `easeFor` still computes the profile figure for that
       row from here. Height gets none: ease on stature is meaningless. The
       bust bands take the chest's own number, since a garment enclosing the
       chest encloses the ribcage either side of it with the same generosity. */
    height: 0, 'upper-bust': 4, 'under-bust': 4,
  },
  regular: {
    neck: 2.5, shoulder: 1.5, chest: 8, waist: 8, hip: 8,
    sleeve: 1.5, inseam: 2, thigh: 6, knee: 6, ankle: 4, length: 0,
    /* 0068. No pattern covers these, so a measurement tagged to one reads as
       `uncovered` — but `easeFor` still computes the profile figure for that
       row from here. Height gets none: ease on stature is meaningless. The
       bust bands take the chest's own number, since a garment enclosing the
       chest encloses the ribcage either side of it with the same generosity. */
    height: 0, 'upper-bust': 8, 'under-bust': 8,
  },
  relaxed: {
    neck: 3.5, shoulder: 3, chest: 14, waist: 14, hip: 13,
    sleeve: 2, inseam: 2, thigh: 10, knee: 10, ankle: 7, length: 0,
    /* 0068. No pattern covers these, so a measurement tagged to one reads as
       `uncovered` — but `easeFor` still computes the profile figure for that
       row from here. Height gets none: ease on stature is meaningless. The
       bust bands take the chest's own number, since a garment enclosing the
       chest encloses the ribcage either side of it with the same generosity. */
    height: 0, 'upper-bust': 14, 'under-bust': 14,
  },
  oversized: {
    neck: 5, shoulder: 6, chest: 24, waist: 24, hip: 22,
    sleeve: 3, inseam: 2, thigh: 16, knee: 16, ankle: 12, length: 0,
    /* 0068. No pattern covers these, so a measurement tagged to one reads as
       `uncovered` — but `easeFor` still computes the profile figure for that
       row from here. Height gets none: ease on stature is meaningless. The
       bust bands take the chest's own number, since a garment enclosing the
       chest encloses the ribcage either side of it with the same generosity. */
    height: 0, 'upper-bust': 24, 'under-bust': 24,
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
  /* 0068. Stature is a straight span; the bust bands are girths. */
  height: 'point_to_point', 'upper-bust': 'circumference', 'under-bust': 'circumference',
};

/**
 * WHERE ONE REGION'S ALLOWANCE CAME FROM — four answers, and no two of them
 * mean the same thing to a costume supervisor.
 *
 *   `profile`  the fit profile's own table below. A configured default.
 *   `garment`  the recurring PIECE's default (0063). Still inherited, but from
 *              a decision somebody made about this jacket rather than from a
 *              product default about jackets in general.
 *   `override` THIS SCENE said so.
 *   `none`     the garment does not enclose the region at all — a different
 *              fact from an allowance of zero, and the two must never render
 *              the same way.
 *
 * `profile` and `garment` are both "inherited" and are still separated, because
 * changing the piece moves one and not the other, and somebody deciding whether
 * to edit the scene or the piece needs to know which they are looking at.
 */
export type EaseSource = 'profile' | 'garment' | 'override' | 'none';

export interface RegionEase {
  region: BodyRegion;
  cm: number;
  source: EaseSource;
  /** What the fit profile alone would have given. Kept even when something
   * replaced it, so the UI can show what was replaced. */
  profileCm: number;
  /**
   * What this region WOULD be with no scene override — the piece's default if
   * it has one, else the profile's. The value a scene returns to when its own
   * override is cleared, which is the number the UI has to be able to name
   * while the override is still in place.
   */
  inheritedCm: number;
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
  /**
   * The recurring PIECE's own allowances (0063), between the scene's overrides
   * and the profile's table. THREE TIERS, ONE LOOKUP — this stays the only
   * code in the product that turns any of them into a number, which is what
   * keeps a scene's answer and a piece's answer from being computed two
   * different ways.
   */
  identityDefaults: Readonly<Record<string, number>> = {},
): Record<BodyRegion, RegionEase> {
  const pattern = patternFor(type);
  const covered = new Set<string>(pattern.regions);
  const table = FIT_EASE_CM[fit];
  const out = {} as Record<BodyRegion, RegionEase>;
  for (const region of regions) {
    const profileCm = round(table[region] * pattern.easeScale);
    if (!covered.has(region)) {
      out[region] = { region, cm: 0, source: 'none', profileCm, inheritedCm: profileCm };
      continue;
    }
    const fromPiece = identityDefaults[region];
    const inheritedCm = fromPiece === undefined ? profileCm : fromPiece;
    const override = overrides[region];
    if (override !== undefined) {
      out[region] = { region, cm: override, source: 'override', profileCm, inheritedCm };
      continue;
    }
    out[region] = fromPiece === undefined
      ? { region, cm: profileCm, source: 'profile', profileCm, inheritedCm }
      : { region, cm: fromPiece, source: 'garment', profileCm, inheritedCm };
  }
  return out;
}

/**
 * ══ ONE COSTUME, SEVERAL GARMENTS, ONE ACTOR ══
 *
 * ── THE SHAPE EVERYTHING DOWNSTREAM SEES ──
 *
 * A specification's costume reaches the rest of the application as a list of
 * these, and NOTHING downstream knows or cares where a garment came from. That
 * is the entire point: a specification made before multi-garment existed has
 * its `garment_type`/`fit_profile` resolved into one of these, and a
 * specification with three rows resolves into three. No `if (legacy)` anywhere
 * in a component, a path builder, a print route or a test.
 *
 * ── AND THE EASE TRAVELS WITH THE GARMENT ──
 *
 * `GarmentFit` below pairs a config with the allowances it produces, and
 * `fitForPom` takes that pair rather than a loose ease table. It costs nothing
 * and it removes a whole class of mistake: a caller cannot hand the jacket's
 * configuration to the shirt's allowances, because there is only ever one
 * object holding both.
 */
export interface GarmentConfig {
  /** A row id, or `LEGACY_GARMENT_ID` for a specification with no rows. */
  id: string;
  /** What a costume person calls it — RESOLVED. The piece's name when this is a
   * use of one, the fitting's own otherwise. Never the type's label by
   * accident: a garment named "Black Leather Jacket" of type `jacket` is the
   * ordinary case, and the two are different facts. */
  name: string;
  type: GarmentType | null;
  fit: FitProfile;
  /** Whether this layer is DRAWN. Never whether it exists. */
  visible: boolean;
  overrides: Readonly<Record<string, number>>;
  /**
   * True when this garment IS the specification's own two columns rather than a
   * row of its own. Read by exactly one thing — the panel, to decide whether to
   * show the "no garments yet" state — and by nothing that computes a number.
   */
  fromSpecification: boolean;
  /**
   * THE RECURRING PIECE THIS IS A USE OF (0063), or null for a garment that
   * exists only in this costume.
   *
   * Downstream code reads `name`, `type` and `fit` above and never has to know
   * which kind it has — that is the whole reason those three are resolved here.
   * This field is for the two things that genuinely differ: saying which piece
   * somebody is looking at, and saying where else it is worn.
   */
  identity: GarmentIdentity | null;
  /** The piece's own allowances, fed to `easeFor` as the middle tier. Empty for
   * a garment with no piece, which is what makes the tier disappear rather than
   * need a branch. */
  identityDefaults: Readonly<Record<string, number>>;
  /**
   * WHERE `fit` ABOVE CAME FROM.
   *
   *   `own`     this garment has no piece; the fit is simply its own.
   *   `garment` inherited from the piece's default.
   *   `scene`   this scene overrode the piece's default.
   *
   * `own` and `scene` are both a value stored on the fitting and are still
   * different answers: one has nothing to differ FROM, and only the other can
   * be returned to an inherited value.
   */
  fitSource: 'own' | 'garment' | 'scene';
}

/**
 * The id of the garment a specification has by virtue of its own columns.
 *
 * A sentinel rather than a null id, so every consumer can key a list, mark a
 * selection and address a garment the same way whichever kind it is. It is
 * never sent to the API as a garment id: the routes that take one take a uuid,
 * and this is deliberately not uuid-shaped so a mistake is a 400 rather than a
 * lookup that quietly finds nothing.
 */
export const LEGACY_GARMENT_ID = 'specification';

/** The minimum a specification has to expose to be resolved. Structural rather
 * than the full detail type, so this module does not depend on the wire shape
 * of everything else on a specification. */
export interface GarmentSource {
  garmentType: GarmentType | null;
  fitProfile: FitProfile;
  easeOverrides: Readonly<Record<string, number>>;
  garments?: readonly {
    id: string;
    /** Null when `identity` names it. See `SpecificationGarment`. */
    name: string | null;
    garmentType: GarmentType | null;
    /** Null to follow `identity.defaultFitProfile`. */
    fitProfile: FitProfile | null;
    identity?: GarmentIdentity | null;
    sortOrder: number;
    visible: boolean;
    easeOverrides: Readonly<Record<string, number>>;
  }[];
}

/**
 * EVERY GARMENT OF A COSTUME, IN LAYER ORDER — and never an empty list.
 *
 * A specification with no garment rows resolves to exactly one garment built
 * from its own columns. That includes a specification whose `garmentType` is
 * NULL: null has meant "the neutral base layer" since 0061, the croquis has
 * drawn it since long before that, and returning nothing here would strip the
 * clothing off every specification nobody has classified — which is most of
 * them. The "no garments yet" state belongs in the garment LIST, where
 * `fromSpecification` and a null type say it, not in the drawing.
 *
 * Ordering is `sortOrder`, then creation, then id. The API returns rows in that
 * order already; sorting again here is not distrust of it, it is what makes
 * this function's contract independent of who calls it — a caller assembling a
 * list by hand for a test gets the same order the server would have given.
 */
export function resolveGarments(spec: GarmentSource): GarmentConfig[] {
  const rows = spec.garments ?? [];
  if (rows.length === 0) {
    return [{
      id: LEGACY_GARMENT_ID,
      name: spec.garmentType === null ? BASE_LAYER.label : GARMENT_PATTERNS[spec.garmentType].label,
      type: spec.garmentType,
      fit: spec.fitProfile,
      visible: true,
      overrides: spec.easeOverrides,
      fromSpecification: true,
      identity: null,
      identityDefaults: {},
      fitSource: 'own',
    }];
  }
  return [...rows]
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.id.localeCompare(b.id))
    .map((row) => {
      const identity = row.identity ?? null;
      return {
        id: row.id,
        /*
         * ONE SPELLING OF THE NAME, chosen here and nowhere else.
         *
         * `??` and not a merge: exactly one side is non-null, guaranteed by
         * `specification_garments_named` in the database rather than by hope.
         * A fitting of a piece stores no name at all, which is what makes a
         * rename reach every scene without anything having to propagate it.
         */
        name: identity?.name ?? row.name ?? BASE_LAYER.label,
        /* A jacket is a jacket in every scene, so the piece's type wins
           outright rather than falling back to the fitting's. */
        type: identity === null ? row.garmentType : identity.garmentType,
        fit: row.fitProfile ?? identity?.defaultFitProfile ?? 'regular',
        visible: row.visible,
        overrides: row.easeOverrides,
        fromSpecification: false,
        identity,
        identityDefaults: identity?.easeDefaults ?? {},
        fitSource: identity === null
          ? 'own' as const
          : row.fitProfile === null ? 'garment' as const : 'scene' as const,
      };
    });
}

/**
 * A garment and the allowances it carries — the unit `fitForPom` takes.
 *
 * `pattern` decides coverage and cut; `ease` is what those, the fit profile and
 * any hand-set overrides produce for every region. Built together, from one
 * config, so the three can never describe different garments.
 */
export interface GarmentFit {
  config: GarmentConfig;
  pattern: GarmentPattern;
  ease: Record<BodyRegion, RegionEase>;
}

export function garmentFit(config: GarmentConfig, regions: readonly BodyRegion[]): GarmentFit {
  return {
    config,
    pattern: patternFor(config.type),
    ease: easeFor(config.type, config.fit, config.overrides, regions, config.identityDefaults),
  };
}
