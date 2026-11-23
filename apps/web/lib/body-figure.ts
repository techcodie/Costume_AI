/**
 * THE CROQUIS'S FIGURE MATHS — one figure model, in a library (Update 5,
 * Prompt 14a). Body-simulation work requested by techcodie (Update 5,
 * Prompt 14).
 *
 * Moved out of `components/BodySimulationPanel.tsx` unchanged: every constant,
 * every formula and every comment below is the croquis's own, in the order it
 * was written there. Nothing here imports React. The croquis draws through
 * this module, and so does the Body view (`drawBody`, below the moved code),
 * so one body is drawn one way everywhere.
 *
 * `tests/body-figure-golden.spec.ts` is the proof the move changed nothing: it
 * holds the croquis's own output, captured from the running app before the
 * move, at every build, view and size of both demo specifications.
 * `lib/body-girth.ts` stays the one girth model, and this module reads it.
 */
import type { BodyRegion, SimulationBodyKind, SpecificationPom } from './api';
import { bodyByRegion, regionForPom, type RegionBody } from './fit';
import { GIRTH_SPLIT, SECTION_DEPTH, frontWidthCm, girthFactors, type GirthKey } from './body-girth';

export const BODY_KINDS: readonly SimulationBodyKind[] = ['man', 'woman', 'kid'];

/** How a body kind reads in a sentence about its default build. */
export const BODY_KIND_READING: Record<SimulationBodyKind, string> = { man: 'adult man’s', woman: 'adult woman’s', kid: 'child’s' };

/** Ordinary sizing-chart figures for an "average" adult/child build, in
 * centimetres — NOT measured from any real person or asset. */
export const BASELINES: Record<SimulationBodyKind, Record<SimulationRegion, number>> = {
  man: {
    neck: 39, shoulder: 46, chest: 100, waist: 86, hip: 100, sleeve: 63, inseam: 82,
    thigh: 58, knee: 38, ankle: 24, length: 72,
  },
  woman: {
    neck: 34, shoulder: 38, chest: 90, waist: 72, hip: 98, sleeve: 58, inseam: 78,
    thigh: 56, knee: 36, ankle: 22, length: 66,
  },
  kid: {
    neck: 28, shoulder: 30, chest: 64, waist: 58, hip: 66, sleeve: 42, inseam: 55,
    thigh: 38, knee: 27, ankle: 17, length: 50,
  },
};

/**
 * THE SHAPES THIS DRAWING CAN RESIZE — and there are now no others.
 *
 * This used to be `Exclude<BodyRegion, 'knee' | 'ankle'>`. 0060 added those two
 * as places a tape goes while the croquis had geometry for neither, and the
 * exclusion was the honest way to say so: a knee that moved nothing was better
 * than a knee that silently drove the thigh.
 *
 * They have geometry now — a real knee between thigh and calf, a real ankle
 * between calf and foot — so the exclusion has been paid off rather than
 * widened. The alias is deliberately kept rather than collapsed into
 * `BodyRegion` at every use: it names WHICH question is being asked (what can
 * this drawing resize, not where can a tape go), and the forcing function it
 * was written for survives intact. A region added to `BodyRegion` tomorrow
 * lands inside this alias, and every `Record<SimulationRegion, …>` below —
 * baselines, aspects, girth splits, callout sides, labels — stops compiling
 * until somebody has drawn it. A build error is still the right outcome.
 */
export type SimulationRegion = Exclude<BodyRegion, 'height' | 'upper-bust' | 'under-bust'>;

/**
 * The same answer, as the drawing's own question.
 *
 * This used to narrow: a knee or an ankle resolved to null here and nowhere
 * else, because the croquis had no shape for either. Both are drawn now, so
 * there is nothing left to drop and the two functions have collapsed into one
 * — which is the point of paying an exclusion off rather than living with it.
 *
 * Null now means exactly one thing: nobody has said where this measurement is
 * on a body. That is still not a reason to deform anything, and it is still
 * never a reason to fall back to a neighbouring region — a measurement
 * silently driving the wrong shape is a wrong body presented as a measured
 * one, whichever direction the substitution runs.
 */
/* 0068 re-establishes a narrowing here. Height is stature, not a girth, and
   cannot be a band on a figure; the two bust bands have no warp geometry — the
   body engine records `region: null` for both. Each is stored, typed, tagged
   and reported in the table, and moves nothing on the croquis: exactly what
   the knee and the ankle were before they had geometry. */
export const NOT_DRAWN: ReadonlySet<BodyRegion> = new Set<BodyRegion>(['height', 'upper-bust', 'under-bust']);

export function simulationRegionFor(pom: SpecificationPom): SimulationRegion | null {
  const region = regionForPom(pom);
  if (region === null || NOT_DRAWN.has(region)) return null;
  return region as SimulationRegion;
}

/** Every region's ratio to MAN'S OWN baseline for that same region — see
 * this file's header comment for the full reasoning; unchanged. */
export function regionRatio(baseline: Record<SimulationRegion, number>, region: SimulationRegion): number {
  return baseline[region] / BASELINES.man[region];
}

export const MIN_SCALE = 0.65;
export const MAX_SCALE = 1.6;

/**
 * ══ CIRCUMFERENCE IS NOT WIDTH, AND IT IS NOT WIDTH-TIMES-A-CONSTANT EITHER ══
 *
 * A tape goes AROUND a body. What it reads is the perimeter of a cross-section
 * with two axes — how wide the body is side-to-side, and how deep it is
 * front-to-back — and a drawing that turns one circumference into one number
 * has thrown the distinction away.
 *
 * The model that divides a girth change between the two axes is
 * `lib/body-girth.ts`, and it is the SAME model the body engine draws its
 * landmarks from and the photo projection moves a photograph by. This file
 * used to carry its own copy — the same depth table, a `GIRTH_SPLIT` that
 * sent 70% of a waist change into depth, and a linearised perimeter — while
 * the engine held the section's shape fixed. Two renderings of one body,
 * 0.90 cm apart at the front of a 36 -> 38in waist. The split lives in one
 * place now, exact to the measured perimeter, and `body-girth.spec.ts` holds
 * every surface to it.
 *
 * What stays here is the DRAWING: which regions are girths, how the section's
 * depth is drawn for a region that is not one, and the clamps that keep an
 * extreme value a body on screen while the number beside it stays unclamped.
 */
export const CIRCUMFERENCE_REGIONS: ReadonlySet<SimulationRegion> = new Set([
  'neck', 'chest', 'waist', 'hip', 'thigh', 'knee', 'ankle',
]);

/** The model's own name for each girth region. One table, so the croquis
 * cannot file a region under one section here and another in the engine. */
export const GIRTH_OF: Partial<Record<SimulationRegion, GirthKey>> = {
  neck: 'neck', chest: 'chest', waist: 'waist', hip: 'hip', thigh: 'thigh', knee: 'knee', ankle: 'ankle',
};

/**
 * Baseline half-depth as a fraction of half-width, per region — the SHAPE of
 * each cross-section before any measurement moves it. For a girth it is the
 * model's `SECTION_DEPTH`; for a region that is not a girth it is a drawing
 * constant: shoulders are far shallower front-to-back than side-to-side, and
 * a length has no section at all.
 */
export const SECTION_ASPECT: Record<SimulationRegion, number> = {
  neck: SECTION_DEPTH.neck, shoulder: 0.46, chest: SECTION_DEPTH.chest, waist: SECTION_DEPTH.waist,
  hip: SECTION_DEPTH.hip, sleeve: 1, inseam: 1, thigh: SECTION_DEPTH.thigh, length: 1,
  knee: SECTION_DEPTH.knee, ankle: SECTION_DEPTH.ankle,
};

/** Re-exported for the spec that reads the drawing's split beside the model's. */
export { GIRTH_SPLIT };

/**
 * ── HOW FAR A LEG MEASUREMENT TRAVELS TO A LANDMARK NOBODY MEASURED ──
 *
 * The torso has `blend` for this (see `Silhouette`): a point between two
 * measured landmarks is a weighted sum of both. The leg's landmarks are far
 * enough apart to need the same idea in a different form — a knee and an ankle
 * are ordinarily NOT measured, and something still has to decide how wide to
 * draw them.
 *
 * Until now the answer was total inheritance: `kneeW = thighW * 0.72` and
 * `ankleW = thighW * 0.42`, so a thigh gaining 20% grew the ankle by 20% too.
 * That is the global scaling this phase exists to stop — a fuller thigh does
 * not come with a fuller ankle, and §4 asks specifically that an ankle hold
 * still while a thigh changes.
 *
 * So an UNMEASURED knee or ankle inherits only a SHARE of its source's
 * deviation from baseline, and the share falls off with distance down the leg:
 * a knee is next to the thigh and moves most of the way with it, an ankle is
 * two joints away and barely moves at all. A MEASURED knee or ankle ignores
 * this entirely and uses its own number — inheritance is a default, never an
 * override.
 */
export const LEG_FALLOFF: readonly { region: SimulationRegion; from: SimulationRegion; share: number }[] = [
  { region: 'knee', from: 'thigh', share: 0.55 },
  { region: 'ankle', from: 'thigh', share: 0.15 },
];

/**
 * The region an unmeasured knee or ankle is being drawn from, or null.
 *
 * Tests the premise `computeScales` inherits on — the source region is
 * measured — rather than "the drawn figure differs from the baseline", which a
 * thigh measured exactly at its baseline would fail while the knee is still
 * following it.
 */
export function followedFrom(
  region: SimulationRegion, driven: ReadonlySet<SimulationRegion>,
): SimulationRegion | null {
  if (driven.has(region)) return null;
  return LEG_FALLOFF.find((f) => f.region === region && driven.has(f.from))?.from ?? null;
}

/** Depth swings further than width by construction, so it gets its own, wider
 * band — narrow enough that a profile stays a body, wide enough that the
 * amplification the split exists to produce is actually visible. */
export const MIN_DEPTH_SCALE = 0.55;
export const MAX_DEPTH_SCALE = 1.85;

/** How a region's drawn section responds to its measurement: one factor for
 * the width the front view shows, one for the depth the profile shows. */
export interface AxisScale { width: number; depth: number }

/**
 * Split one measured change across the two axes of a section, in the model's
 * own terms: this region's circumference WAS `baselineCm` and IS `valueCm`.
 *
 * A NON-GIRTH region gets the plain ratio on both axes. A shoulder breadth or
 * an inseam is already a linear dimension — there is nothing to distribute,
 * and pretending otherwise would be the same category error in the other
 * direction.
 *
 * Both axes are clamped independently, and DEPTH is clamped harder. The split
 * deliberately amplifies depth (that is the point), so an extreme waist that
 * is merely wide in front can be several times deeper in profile, and past a
 * point that stops being a body. The clamp is a drawing limit and never
 * touches the number the table and the callout report. The RAW ratio is
 * clamped first, as it always was, so the drawing of a 3x waist is the
 * drawing of a 1.6x waist and says so (`clamped`).
 */
export function axisScales(region: SimulationRegion, baselineCm: number, valueCm: number): AxisScale {
  const raw = valueCm / baselineCm;
  const r = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
  const girth = GIRTH_OF[region];
  if (girth === undefined || !CIRCUMFERENCE_REGIONS.has(region)) return { width: r, depth: r };
  const { width, depth } = girthFactors(girth, baselineCm, baselineCm * r);
  return {
    width: Math.min(MAX_SCALE, Math.max(MIN_SCALE, width)),
    depth: Math.min(MAX_DEPTH_SCALE, Math.max(MIN_DEPTH_SCALE, depth)),
  };
}


export interface ScaleResult {
  /** Per region, how its section is drawn on each axis — see `axisScales`.
   * The front view reads `width`, the profile reads `depth`, and a girth
   * change moves them by DIFFERENT amounts on purpose. */
  scales: Record<SimulationRegion, AxisScale>;
  driven: Set<SimulationRegion>;
  actualCm: Partial<Record<SimulationRegion, number>>;
  /**
   * THE CENTIMETRE VALUE THE DRAWING ACTUALLY USED, for every region.
   *
   * `actualCm` holds only the MEASURED ones. This is that, plus the baseline
   * for a region nobody measured, plus the inherited value for a knee or an
   * ankle following its thigh (`LEG_FALLOFF`). It is the number a garment's
   * allowance is added to, and having it here is what keeps ONE definition of
   * "the body" — the alternative is a garment layer re-deriving a body from
   * `actualCm` and a baseline table, and drifting from the figure beside it.
   *
   * It is NOT clamped. The clamp lives inside `axisScales` and is a drawing
   * limit; a garment measurement reported to a person is `effectiveCm + ease`
   * and is never clamped by anything.
   */
  effectiveCm: Record<SimulationRegion, number>;
  /** Which POM to select if the user clicks this region's callout — the
   * FIRST pom driving it, when several average into one region. Purely
   * additive over the previous return shape; the arithmetic above it is
   * untouched. */
  firstPomId: Partial<Record<SimulationRegion, string>>;
  /** Regions whose real value sits outside [MIN_SCALE, MAX_SCALE] — shown
   * so the user knows a callout's LINE reflects a clamped drawing, never
   * hidden silently. The legend's and callout's NUMBER is never clamped. */
  clamped: Set<SimulationRegion>;
  /**
   * HOW MANY MEASUREMENTS EACH REGION IS DRAWN FROM.
   *
   * The croquis has one chest, so two chest measurements are averaged into it
   * — which is correct for a drawing and is NOT what any single row of the
   * measurement table says. Carried out of here so that table can mark those
   * rows rather than appear to disagree with the picture beside it.
   */
  regionCounts: Partial<Record<SimulationRegion, number>>;
}

export function computeScales(
  poms: SpecificationPom[], baseSizeLabel: string, baseline: Record<SimulationRegion, number>,
): ScaleResult {
  /* ONE aggregation rule, in lib/fit.ts, so the figure and the measurement
     table can never average the same measurements differently. */
  return scalesFromBody(bodyByRegion(poms, baseSizeLabel), baseline);
}

/**
 * The same arithmetic, from a body already aggregated per region — a
 * specification's POMs through `bodyByRegion` (above), or a person's own
 * numbers through `drawBody` (below). One body of code for both, so the croquis
 * and the Body view cannot scale the same centimetres differently.
 */
export function scalesFromBody(
  sums: Partial<Record<BodyRegion, RegionBody>>, baseline: Record<SimulationRegion, number>,
): ScaleResult {
  const scales = {} as Record<SimulationRegion, AxisScale>;
  const actualCm: Partial<Record<SimulationRegion, number>> = {};
  const driven = new Set<SimulationRegion>();
  const firstPomId: Partial<Record<SimulationRegion, string>> = {};
  const clamped = new Set<SimulationRegion>();
  const raws: Partial<Record<SimulationRegion, number>> = {};
  const effectiveCm = {} as Record<SimulationRegion, number>;
  for (const region of Object.keys(baseline) as SimulationRegion[]) {
    const entry = sums[region];
    if (entry === undefined) {
      scales[region] = { width: 1, depth: 1 };
      // Nobody measured this, so the drawing is showing the baseline body.
      // Recorded rather than left implicit: a garment's allowance is added to
      // this number, and "the default body" has to be a value the garment
      // layer can read rather than a gap it has to guess at.
      effectiveCm[region] = baseline[region];
      continue;
    }
    driven.add(region);
    firstPomId[region] = entry.firstPomId;
    const avg = entry.cm;
    actualCm[region] = avg;
    const raw = avg / baseline[region];
    raws[region] = raw;
    effectiveCm[region] = avg;
    const clampedRaw = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
    if (clampedRaw !== raw) clamped.add(region);
    scales[region] = axisScales(region, baseline[region], avg);
  }
  /**
   * An unmeasured knee or ankle follows the thigh part of the way down — see
   * `LEG_FALLOFF`. This runs AFTER the loop and only over regions the loop left
   * at 1, so it can never overwrite a measured value, and `driven` is not
   * touched: the legend still reads "Default" for a landmark nobody measured,
   * which is the truth. What changes is only how the leg is DRAWN when the
   * measurement is absent, which is a drawing default and was one before.
   */
  for (const { region, from, share } of LEG_FALLOFF) {
    if (driven.has(region)) continue;
    const source = raws[from];
    if (source === undefined) continue;
    const inherited = 1 + (source - 1) * share;
    scales[region] = axisScales(region, baseline[region], baseline[region] * inherited);
    effectiveCm[region] = baseline[region] * inherited;
  }
  const regionCounts: Partial<Record<SimulationRegion, number>> = {};
  for (const [region, entry] of Object.entries(sums) as [SimulationRegion, { count: number }][]) {
    regionCounts[region] = entry.count;
  }
  return { scales, driven, actualCm, firstPomId, clamped, effectiveCm, regionCounts };
}

/**
 * ══ THE GARMENT IS THE SAME BODY, EVALUATED AT THE GARMENT'S MEASUREMENTS ══
 *
 * A garment measurement IS `body + ease` — see `lib/garment.ts` — so the
 * garment's drawn cross-section is what `axisScales` gives for that larger
 * circumference, on both axes, by exactly the perimeter split the body uses.
 * There is no second geometry, no second set of fractions, and nothing to
 * drift: `buildFigure` is called twice on one set of art constants, once with
 * the body's scales and once with these.
 *
 * That is what makes the three properties this phase needs fall out rather
 * than be arranged. The garment follows the body because it is derived from
 * it. The garment deepens as well as widens, because the split does. And the
 * ease stays constant as the body changes, because it is added in centimetres
 * BEFORE anything is turned into a drawing.
 *
 * A region with no allowance (`ease` 0, or a region this garment does not
 * enclose) gets exactly the body's own scale, so the two figures coincide
 * there and no garment is drawn over a part it does not cover.
 */
export function garmentScalesFor(
  baseline: Record<SimulationRegion, number>,
  effectiveCm: Record<SimulationRegion, number>,
  easeCm: Partial<Record<SimulationRegion, number>>,
): Record<SimulationRegion, AxisScale> {
  const out = {} as Record<SimulationRegion, AxisScale>;
  for (const region of Object.keys(baseline) as SimulationRegion[]) {
    const ease = easeCm[region] ?? 0;
    out[region] = axisScales(region, baseline[region], effectiveCm[region] + ease);
  }
  return out;
}

/* ── geometry: one shared layout consumed by both the silhouette and the
   on-figure callouts, so a label can never point at a stale coordinate ── */

export const REGIONS_TOP_TO_BOTTOM: readonly SimulationRegion[] = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'inseam', 'thigh', 'knee', 'ankle', 'length',
];
/** Which side of the figure each region's callout column lives in — chosen
 * so every region on one side already sits at a different body height,
 * never so two callouts fight for the same row. */
export const CALLOUT_SIDE: Record<SimulationRegion, 'left' | 'right'> = {
  neck: 'right', shoulder: 'right', chest: 'right', waist: 'right', hip: 'right',
  // `ankle` goes RIGHT rather than joining the other three leg measurements,
  // because the left column's anchors already run thigh → knee → inseam down
  // one leg and a fourth would land on top of the inseam's. The right column
  // has nothing below the hip, so the ankle has that whole span to itself.
  ankle: 'right',
  length: 'left', sleeve: 'left', thigh: 'left', knee: 'left', inseam: 'left',
};

/**
 * Every coordinate the figure is drawn from. One layout, consumed by the
 * silhouette, the on-figure callouts and the selection band alike, so a
 * label or a band can never point at a coordinate the body is not at.
 */
export interface Figure {
  cx: number;
  headCy: number; headRX: number; headRY: number;
  neckTop: number; neckH: number; neckTopW: number; neckBaseW: number;
  shoulderY: number; shoulderW: number;
  chestY: number; chestW: number;
  waistY: number; waistW: number;
  hipY: number; hipW: number;
  /**
   * The same four sections on the axis this view does NOT show — depths in
   * the front view, breadths in the profile. Present in both views on
   * purpose: the profile torso is built from these rather than from
   * fractions of the widths above, which is what stops a profile from being
   * a squashed front view.
   */
  chestD: number; waistD: number; hipD: number; neckD: number; shoulderD: number;
  /** The build's own shape parameters, carried here so the silhouette draws
   * from ONE object rather than reaching back into a table by kind — the same
   * reason every coordinate above lives here. */
  build: BuildProportions;
  /** Where the pelvis closes and the legs begin. Driven by torso length, so
   * a longer body starts its legs lower — never by inseam, which changes how
   * long they are from here down. */
  legTopY: number;
  kneeY: number; ankleY: number; footY: number;
  /** Where the calf is at its widest, and how wide — between knee and ankle
   * rather than at either, because that is where a calf actually is. */
  calfY: number;
  /** Mid-thigh, the widest part of the upper leg below the pelvis. */
  midThighY: number; midThighW: number;
  thighW: number; kneeW: number; calfW: number; ankleW: number;
  /** Forward extent and thickness of the foot. Driven by body KIND alone and
   * never by a measured value — see their assignment. */
  footLen: number; footW: number;
  elbowY: number; wristY: number;
  /** The forearm's widest point, a little below the elbow, and the biceps'
   * a little below the shoulder. An arm that runs straight from joint to
   * joint is a cone; these two are what make it a limb. */
  bicepsY: number; bicepsW: number; forearmY: number; forearmW: number;
  /** Where the fingertips end — the figure's lowest arm coordinate, and the
   * one a continuity check needs to prove the hand is on the wrist. */
  handTipY: number;
  upperArmW: number; elbowW: number; wristW: number;
  /** Halfway down the neck, where a throat is barely wider than under the
   * jaw — the flare belongs at the base, in the trapezius, not up here. */
  neckMidW: number;
  /** Horizontal centre of one leg and one arm, on the RIGHT half. */
  legCx: number; armShoulderX: number; armElbowX: number; armWristX: number;
  /** Per-region anchor points on the RIGHT half of the figure — mirrored
   * for the left, used both to draw the silhouette and to aim a callout
   * leader line at the true edge of the body. */
  anchor: Record<SimulationRegion, { x: number; y: number }>;
}

/**
 * ══ THE THREE BASELINE BUILDS, AS PROPORTIONS RATHER THAN AS A SCALE ══
 *
 * `BASELINES` already says how many centimetres an average build measures, and
 * `ratios` turns that into a per-region size. What it cannot say is SHAPE — a
 * child is not a small adult and a woman is not a narrower man, and dividing
 * one set of centimetres by another can never produce that difference.
 *
 * These are the shape parameters, one row per build, each documented by what
 * it is claiming about a body. They are schematic and deliberately
 * unexaggerated: this is a garment-fitting aid, and a caricature would make
 * the measurements harder to read, not easier.
 *
 *   headRx        head width. Read against `torsoLen`/`legLen` below, this is
 *                 what produces a child's larger head-to-body ratio — the head
 *                 barely shrinks while the body does.
 *   shoulderSlope how far the deltoid drops below the neck. Squarer on a man.
 *   waistShaping  how far the waist indents and the hip flares beyond what the
 *                 measurements alone give. A child has almost none: a young
 *                 body is close to a soft tube with no adult waist.
 *   torsoLen      torso height, against the man's.
 *   legLen        leg length, against the man's. Kids are shorter-legged in
 *                 PROPORTION, not merely shorter, which is most of why a
 *                 scaled-down adult reads as an adult in the distance.
 *   limbTaper     how much thinner a limb gets from shoulder to wrist.
 */
export interface BuildProportions {
  headRx: number;
  shoulderSlope: number;
  waistShaping: number;
  torsoLen: number;
  legLen: number;
  limbTaper: number;
}

export const PROPORTIONS: Record<SimulationBodyKind, BuildProportions> = {
  /** Squarer shoulders, a straighter torso, and the least waist shaping of the
   * two adults — a man's silhouette runs closer to shoulder-to-hip. */
  man: {
    headRx: 13, shoulderSlope: 5, waistShaping: 1, torsoLen: 1, legLen: 1, limbTaper: 1,
  },
  /** A sloped shoulder, a defined waist and a hip that carries more of the
   * silhouette than the shoulder does. Stated as proportion, not as anatomy
   * for its own sake: these are the relationships a garment is cut around. */
  woman: {
    headRx: 12.2, shoulderSlope: 7, waistShaping: 1.35, torsoLen: 0.96, legLen: 1.02, limbTaper: 0.94,
  },
  /**
   * A child, and NOT an adult at 70%.
   *
   * The head stays nearly adult-sized while the body does not, which is the
   * single strongest cue that a figure is a child. The legs are shorter in
   * proportion to the torso than an adult's, and there is essentially no waist
   * shaping — the shoulder-waist-hip relationship an adult body has simply has
   * not developed yet, and drawing one on a child would be inventing it.
   */
  kid: {
    headRx: 12.4, shoulderSlope: 3.4, waistShaping: 0.5, torsoLen: 1, legLen: 0.9, limbTaper: 0.86,
  },
};

/** How far the torso curve indents at the waist and flares at the hip beyond
 * the measured widths — a drawing shape, never a dimension. */
export const SHAPING: Record<SimulationBodyKind, number> =
  Object.fromEntries(
    (Object.keys(PROPORTIONS) as SimulationBodyKind[]).map((k) => [k, PROPORTIONS[k].waistShaping]),
  ) as Record<SimulationBodyKind, number>;

export function buildFigure(
  scales: Record<SimulationRegion, AxisScale>, ratios: Record<SimulationRegion, number>,
  view: 'front' | 'side', kind: SimulationBodyKind,
): Figure {
  const cx = 100;
  /**
   * One region's half-extent IN THE VIEW BEING DRAWN.
   *
   * The front view asks for width; the profile asks for depth, and gets its
   * own scale factor rather than the width's — that is the whole of the
   * change (see `axisScales`). `SECTION_ASPECT` still sets how deep the
   * section is to begin with, because a shoulder is genuinely shallower than
   * it is broad before any measurement says anything.
   */
  const half = (region: SimulationRegion, artConstant: number): number => {
    const base = artConstant * ratios[region];
    return view === 'front'
      ? (base * scales[region].width) / 2
      : (base * SECTION_ASPECT[region] * scales[region].depth) / 2;
  };
  /** The same region's half-extent on the axis the current view does NOT
   * show. The profile torso needs it to place a bust or a seat correctly
   * relative to the body's breadth, and the metrics blob reports it so a
   * test can assert on depth without rendering the other view. */
  const halfOther = (region: SimulationRegion, artConstant: number): number => {
    const base = artConstant * ratios[region];
    return view === 'front'
      ? (base * SECTION_ASPECT[region] * scales[region].depth) / 2
      : (base * scales[region].width) / 2;
  };

  const build = PROPORTIONS[kind];
  const headRX = build.headRx;
  const headRY = headRX * 1.18;
  const headCy = 8 + headRY;

  // The head's own ellipse reaches to headCy + headRY, so a neck that starts
  // level with the chin is entirely hidden behind it. It starts higher and
  // runs longer, so a real length of it shows between jaw and shoulder.
  const neckTop = headCy + headRY * 0.68;
  const neckH = 13 * ratios.length;
  const neckTopW = half('neck', 14) * 2;
  const neckBaseW = half('neck', 19) * 2;
  // A throat is nearly parallel-sided under the jaw and flares only at the
  // very bottom, where the trapezius runs out to the shoulders. Interpolating
  // linearly between top and base instead — which two joints force — gives a
  // truncated cone, which is the "cylinder attached to the head" §9 names.
  const neckMidW = neckTopW + (neckBaseW - neckTopW) * 0.16;

  const shoulderY = neckTop + neckH;
  const shoulderW = half('shoulder', 52) * 2;
  const torsoH = 64 * ratios.length * build.torsoLen * scales.length.width;
  const chestY = shoulderY + torsoH * 0.26;
  const chestW = half('chest', 47) * 2;
  const waistY = shoulderY + torsoH * 0.58;
  const waistW = half('waist', 36) * 2;
  const hipY = shoulderY + torsoH;
  const hipW = half('hip', 48) * 2;

  // The pelvis closes below the hip line; that is where a leg starts.
  const legTopY = hipY + 15 * ratios.length;
  const legH = 86 * ratios.inseam * build.legLen * scales.inseam.width;
  const kneeY = legTopY + legH * 0.5;
  const ankleY = legTopY + legH;
  const footY = ankleY + (view === 'front' ? 8 : 7);
  const midThighY = legTopY + (kneeY - legTopY) * 0.42;
  const calfY = kneeY + (ankleY - kneeY) * 0.32;

  /**
   * ── THREE MEASURED LANDMARKS DOWN THE LEG, NOT ONE ──
   *
   * `kneeW` and `ankleW` were `thighW * 0.72` and `thighW * 0.42`: the leg was
   * one shape scaled by one number, which is exactly the global scaling this
   * phase is about. They are their own regions now, with their own baselines
   * and their own art constants — and the constants are chosen so that an
   * average body draws the same leg it drew before (19 · 0.72 = 13.7,
   * 19 · 0.42 = 8.0), because the default figure was not the thing that was
   * wrong. What changes is that a measured knee now moves the knee, and an
   * unmeasured one follows the thigh only part of the way (`LEG_FALLOFF`).
   */
  const thighW = half('thigh', 19) * 2;
  const kneeW = half('knee', 13.7) * 2;
  const ankleW = half('ankle', 8) * 2;
  /**
   * ── A CALF IS WIDER THAN THE KNEE ABOVE IT ──
   *
   * `calfW = thighW * 0.62` put the calf BETWEEN knee and ankle in width as
   * well as in position, so the leg tapered monotonically from hip to foot —
   * a cone, which is the straight cylinder §26 asks to be rid of. A real calf
   * belly is the widest thing on the lower leg and sits about a third of the
   * way down from the knee.
   *
   * Nothing measures a calf, so it is not a region: it is a BLEND of the two
   * landmarks either side of it (the same construction the torso uses between
   * chest and waist) lifted by a fixed bulge. That keeps it responsive to both
   * a measured knee and a measured ankle without inventing a third number.
   */
  const CALF_BULGE = 1.24;
  const calfW = ((kneeW / 2) * 0.62 + (ankleW / 2) * 0.38) * CALF_BULGE * 2;
  // Likewise the widest point of the upper leg, just below the pelvis.
  const midThighW = ((thighW / 2) * 0.66 + (kneeW / 2) * 0.34) * 2;
  /**
   * FEET ARE NOT SIZED BY ANY MEASUREMENT. They were once derived from
   * `thighW`, so widening a thigh silently grew the shoes. Nothing in a
   * garment spec measures a foot, so these scale with the body KIND alone —
   * and that stays true now that the ankle IS measured: a foot that grew with
   * a measured ankle would be the same error one joint further down. Where the
   * foot has to MEET the ankle it takes the wider of the two, which is a
   * continuity guarantee rather than a size claim.
   */
  const footLen = (view === 'front' ? 13 : 30) * ratios.inseam;
  const footW = (view === 'front' ? 13 : 7) * ratios.inseam;

  const sleeveLen = 74 * ratios.sleeve * scales.sleeve.width;
  const elbowY = shoulderY + sleeveLen * 0.46;
  const wristY = shoulderY + sleeveLen;
  const armKindScale = Math.max(0.62, Math.min(1.05, ratios.sleeve));
  /**
   * A limb thins from shoulder to wrist, and by how much is a property of the
   * BUILD rather than of any measurement — nothing in a garment spec measures
   * a forearm. `limbTaper` below 1 keeps a child's arm stubbier relative to
   * its own length, which is what stops a scaled-down adult reading as an
   * adult seen from further away.
   */
  const taper = build.limbTaper;
  const upperArmW = 9.2 * armKindScale;
  const elbowW = 9.2 * armKindScale * (0.75 * taper + (1 - taper) * 0.95);
  const wristW = 9.2 * armKindScale * (0.52 * taper + (1 - taper) * 0.86);
  /**
   * ── AN ARM IS NOT A CONE EITHER ──
   *
   * Three joints — shoulder, elbow, wrist — can only ever produce two straight
   * tapers, so the elbow was the only place the outline changed direction and
   * it read as the seam between two shapes. The two widest points of a real
   * arm are NOT at the joints: the biceps sits below the deltoid and the
   * forearm belly sits below the elbow, which is why an elbow reads as a
   * narrowing rather than as a bend.
   *
   * `forearmW` is deliberately WIDER than `elbowW`. That is the whole of §6:
   * the joint is the pinch between two bellies, so the silhouette runs
   * out-in-out-in and the elbow needs no shape of its own to be visible.
   */
  const bicepsW = upperArmW * 1.03;
  const forearmW = elbowW * 1.06;
  const bicepsY = shoulderY + (elbowY - shoulderY) * 0.32;
  const forearmY = elbowY + (wristY - elbowY) * 0.3;

  /**
   * ── AN ARM HANGS BESIDE THE BODY, NOT THROUGH IT ──
   *
   * Placing the limb relative to the SHOULDER alone is right only while the
   * shoulder is the widest thing on the torso. It often is not: a large chest
   * or a large hip reaches further out, and the arm then ran inside the
   * ribcage — visible as a limb glued flat to the body with no daylight, on
   * exactly the fuller figures a fitting cares about most.
   *
   * So the elbow and wrist clear whatever the torso's widest half-extent
   * actually is, plus the arm's own half-width and a small gap. The shoulder
   * joint still sits ON the deltoid, because that is where an arm attaches;
   * only the hanging part is pushed clear.
   */
  /**
   * ── AND IN PROFILE IT HANGS *OVER* THE BODY, NOT IN FRONT OF IT ──
   *
   * The clearance rule above is a FRONT-VIEW rule, and it was being applied in
   * both views because `shoulderW` and `chestW` are simply "the extent in the
   * view being drawn". In profile those are DEPTHS, so "clear the widest part
   * of the torso" put the arm clear of the CHEST — a limb floating in the air
   * in front of the sternum with daylight all round it, which is the exact
   * defect the rule exists to prevent, produced by the rule itself.
   *
   * From the side an arm is directly beside the body, which from that angle
   * means ON it: the near arm overlaps the torso for its whole length and only
   * the hand hangs clear below the hip. So the profile places it as a fraction
   * of each section's own depth and draws it in FRONT of the torso (see the
   * layering note in the render), which is how a profile croquis reads.
   */
  const ARM_GAP = 1.6;
  const torsoWidestHalf = Math.max(shoulderW, chestW, waistW, hipW) / 2;
  const armShoulderX = view === 'side'
    ? cx + chestW * 0.22
    : cx + shoulderW / 2 - upperArmW * 0.42;
  const armElbowX = view === 'side'
    ? cx + waistW * 0.42
    : cx + Math.max(shoulderW / 2 + 0.5, torsoWidestHalf + elbowW / 2 + ARM_GAP);
  const armWristX = view === 'side'
    ? cx + hipW * 0.4
    : cx + Math.max(shoulderW / 2 + 2, torsoWidestHalf + wristW / 2 + ARM_GAP + 0.6);
  // Thighs converge at the crotch — they are not two columns hung under the
  // hip at hip spacing. Placing them by their OWN width leaves a narrow, tall
  // notch between them; placing them by hipW left an 9-unit gap that no
  // amount of curve could make read as a crotch. The torso's pelvis then
  // tapers from the hip line out at hipW down to these, which is the taper a
  // real pelvis has.
  // In profile the legs are in line with each other, so there is one leg
  // column near the centre — not two at front-view spacing, which pushed the
  // pelvis wider than the hip depth and gave the profile a skirt.
  const legCx = view === 'front' ? cx + thighW * 0.62 : cx + 1.5;
  // The hand runs on past the wrist; this is where it stops. Reported so a
  // continuity check can prove the hand is attached to the arm rather than
  // floating below it, without parsing a path.
  const handTipY = wristY + wristW * 2.2 + wristW * 0.3;

  /**
   * THE OTHER AXIS, MEASURED THE SAME WAY.
   *
   * The profile used to be drawn from fractions of the FRONT widths — the
   * back of the chest at `chestW * 0.32`, the seat at `hipW * 0.46`. That is
   * the front view squashed, which is exactly what a profile must not be: a
   * waist could not deepen without also widening, because there was only one
   * number.
   *
   * These come from `halfOther`, so in the front view they are the depths and
   * in the profile they are the breadths. Same measurement, same split, the
   * other axis.
   */
  const chestD = halfOther('chest', 47) * 2;
  const waistD = halfOther('waist', 36) * 2;
  const hipD = halfOther('hip', 48) * 2;
  const neckD = halfOther('neck', 19) * 2;
  const shoulderD = halfOther('shoulder', 52) * 2;

  const anchor: Record<SimulationRegion, { x: number; y: number }> = {
    neck: { x: cx + neckBaseW / 2, y: neckTop + neckH * 0.55 },
    shoulder: { x: cx + shoulderW / 2, y: shoulderY },
    chest: { x: cx + chestW / 2, y: chestY },
    waist: { x: cx + waistW / 2, y: waistY },
    hip: { x: cx + hipW / 2, y: hipY },
    sleeve: { x: armElbowX + elbowW / 2, y: elbowY },
    thigh: { x: legCx + thighW / 2, y: legTopY + legH * 0.2 },
    knee: { x: legCx + kneeW / 2, y: kneeY },
    ankle: { x: legCx + ankleW / 2, y: ankleY },
    // NOT at the ankle any more. `inseam` is a LENGTH and its anchor used to
    // sit exactly where the new `ankle` girth's does — two different
    // measurements pointing at one pixel, which is the collision `length` and
    // `sleeve` already had to be separated for. It moves to the shin, between
    // the knee and the ankle it runs between, and the along-band below still
    // draws the full legTopY → ankleY span it actually measures.
    inseam: { x: legCx - thighW * 0.35, y: legTopY + legH * 0.76 },
    // NOT the torso's vertical midpoint. An elbow at rest sits close to
    // mid-torso height, so a midpoint anchor lands right beside SLEEVE's own
    // anchor for ordinary proportions — not a coincidence of any one
    // measurement set, but a structural collision between two different
    // regions' markers. Anchored instead near the BOTTOM of the same
    // shoulderY-to-hipY span MeasurementBand already draws for `length`
    // (the along-indicator), where a garment length/hem naturally reads.
    length: { x: cx + hipW / 2, y: hipY - 6 },
  };

  return {
    cx, headCy, headRX, headRY, neckTop, neckH, neckTopW, neckBaseW,
    shoulderY, shoulderW, chestY, chestW, waistY, waistW, hipY, hipW,
    legTopY, kneeY, ankleY, footY, calfY, midThighY, midThighW,
    thighW, kneeW, calfW, ankleW, footLen, footW,
    elbowY, wristY, upperArmW, elbowW, wristW, neckMidW,
    bicepsY, bicepsW, forearmY, forearmW, handTipY,
    legCx, armShoulderX, armElbowX, armWristX, anchor,
    chestD, waistD, hipD, neckD, shoulderD, build,
  };
}

/** One point on a limb's centre line, with the limb's half-width there. */
export interface Joint { x: number; y: number; hw: number }

/**
 * A limb as ONE closed, continuously tapering outline through its joints —
 * not a stack of uniform capsules.
 *
 * The old figure drew each segment as a rounded rect of constant width, so
 * an arm stepped abruptly from upper-arm thickness to forearm thickness at
 * the elbow and read as two sausages rather than a limb. This runs a cubic
 * down one edge and back up the other, with control points held vertical, so
 * the width changes smoothly through every joint and the joint itself is
 * where the taper turns rather than where two shapes butt together.
 */
export function taperedLimb(joints: Joint[], round: 'cap' | 'flat'): string {
  const first = joints[0];
  const last = joints[joints.length - 1];
  if (first === undefined || last === undefined) return '';

  const edge = (side: 1 | -1, order: Joint[]): string => order.slice(1).map((to, i) => {
    const from = order[i];
    if (from === undefined) return '';
    const dy = (to.y - from.y) * 0.42;
    return `C ${from.x + side * from.hw} ${from.y + dy}, `
      + `${to.x + side * to.hw} ${to.y - dy}, ${to.x + side * to.hw} ${to.y}`;
  }).join(' ');

  const end = round === 'cap'
    ? `A ${last.hw} ${last.hw} 0 0 1 ${last.x - last.hw} ${last.y}`
    : `L ${last.x - last.hw} ${last.y}`;

  return [
    `M ${first.x + first.hw} ${first.y}`,
    edge(1, joints),
    end,
    edge(-1, [...joints].reverse()),
    'Z',
  ].join(' ');
}

/* ══ THE BODY'S OWN OUTLINE, AS PATH STRINGS ══
 *
 * Moved out of `components/body/Silhouette.tsx` (Update 5, Prompt 14a) so the
 * Body view draws a person with the croquis's own paths rather than with a
 * second drawing of a body. Every formula below is the silhouette's, unchanged;
 * only where it runs has moved. `Silhouette` calls `bodyOutline` for the body
 * and keeps the garment layers, which read `torsoShapeOf`, `edge` and
 * `profileSegment` from here for the same reason — one torso, described once.
 */

/**
 * One edge of the torso, as a cubic through the width anchors with the
 * control points held VERTICAL at each end.
 *
 * That is what makes a torso read as a torso: the curve leaves the
 * shoulder going straight down and arrives at the chest going straight
 * down, so the widest point of the ribcage bulges between them and the
 * waist pulls in without a corner. The previous version offset the control
 * points horizontally by a fixed 5–7 units, which against a 47-unit torso
 * was too small to see — hence a rounded rectangle.
 */
export function edge(pts: { x: number; y: number }[], tension = 0.45): string {
  return pts.slice(1).map((to, i) => {
    const from = pts[i];
    if (from === undefined) return '';
    const dy = (to.y - from.y) * tension;
    return `C ${from.x} ${from.y + dy}, ${to.x} ${to.y - dy}, ${to.x} ${to.y}`;
  }).join(' ');
}

/**
 * ── WHERE ONE LANDMARK'S INFLUENCE ENDS AND THE NEXT BEGINS — §7, §13 ──
 *
 * The torso is drawn through points at four measured heights — shoulder,
 * chest, waist, hip — and the silhouette between them has to come from
 * somewhere. It used to come from coefficients written inline
 * (`chestW * 0.47`, `waistW * 0.58 + hipW * 0.42`), which are a falloff,
 * just an undocumented one nobody could check or reason about.
 *
 * `blend` states it: an in-between point is a WEIGHTED SUM of the landmarks
 * either side of it, weights summing to 1. That is what makes a chest change
 * fade out before it reaches the waist rather than stopping at an edge, and
 * it is why the underarm moves most of the way with the chest while the
 * abdomen moves mostly with the hip.
 *
 * The MEASURED landmarks themselves are never blended — the curve passes
 * exactly through `chestW/2` at `chestY`, which is what keeps the chest ring
 * and the chest silhouette the same width (§14). Blending them would put the
 * ring and the body at different places for no gain.
 */
export const blend = (parts: [number, number][]): number =>
  parts.reduce((sum, [halfWidth, weight]) => sum + halfWidth * weight, 0);

/**
 * ── ONE DESCRIPTION OF A TORSO, EVALUATED TWICE ──
 *
 * Everything below used to read `f` directly, because there was only ever
 * one figure to describe. There are two now — the body, and the same body at
 * the garment's measurements — and the garment has to be cut on exactly the
 * blends and flares the body is drawn with, or the two shapes drift apart at
 * every height BETWEEN the measured landmarks, which is most of a torso.
 *
 * So this is a function of a `Figure` rather than a block of constants. The
 * body calls it, the garment calls it, and there is no second set of
 * coefficients anywhere for the two to disagree about.
 */
export interface TorsoShape {
  waistPull: number; hipFlare: number;
  underarmY: number; lowerRibY: number; abdomenY: number;
  neckX: number; deltoidX: number;
  /** Landmark points down the RIGHT edge, shoulder to pelvis, ascending in
   * y. Both figures produce the same y values for every torso landmark —
   * only `inseam` ease moves anything vertically, and that is below all of
   * these — so index i of one pairs with index i of the other. */
  right: { x: number; y: number }[];
  /** The half-width at ANY height, from the same points. Linear between
   * landmarks, which errs INSIDE the drawn cubic (it leaves each point
   * vertically and bows outward), so a garment cut on this sits inside the
   * body's own outline rather than crossing it. */
  halfAtY: (y: number) => number;
}

/** The torso of one figure — `shapeOf` from the silhouette, with its two
 * closures (the build's shaping, the centre line) passed in. */
export function torsoShapeOf(fig: Figure, kind: SimulationBodyKind, cx: number): TorsoShape {
  /**
   * How sharply the torso curves — an ART constant per kind, never a width.
   * A woman's waist indents further and her hip flares more; a child stays
   * closer to a soft tube with no adult waist shaping. Widths remain purely
   * `scales`-driven, so a measured value still sets the actual dimension.
   */
  const shaping = SHAPING[kind];
  const waistPull = (fig.chestW / 2 - fig.waistW / 2) * 0.18 * shaping;
  const hipFlare = (fig.hipW / 2 - fig.waistW / 2) * 0.12 * shaping;
  const underarmY = fig.shoulderY + (fig.chestY - fig.shoulderY) * 0.62;
  const lowerRibY = fig.chestY + (fig.waistY - fig.chestY) * 0.55;
  const abdomenY = fig.waistY + (fig.hipY - fig.waistY) * 0.48;
  const right = [
    { x: cx + fig.shoulderW / 2, y: fig.shoulderY + 3 },
    // Just under the arm: mostly chest, with the deltoid still carrying some
    // of it. A shoulder change therefore reaches a little way down the
    // ribcage instead of stopping dead at the armhole.
    { x: cx + blend([[fig.chestW / 2, 0.78], [fig.shoulderW / 2, 0.22]]), y: underarmY },
    { x: cx + fig.chestW / 2, y: fig.chestY },
    // Lower ribs: the chest's influence fading as the waist's takes over.
    { x: cx + blend([[fig.chestW / 2, 0.42], [fig.waistW / 2, 0.58]]), y: lowerRibY },
    { x: cx + fig.waistW / 2 - waistPull, y: fig.waistY },
    { x: cx + blend([[fig.waistW / 2, 0.58], [fig.hipW / 2, 0.42]]), y: abdomenY },
    { x: cx + fig.hipW / 2 + hipFlare, y: fig.hipY },
    // The pelvis ends exactly where the leg's own outer edge is, so the
    // torso and the thigh share a silhouette instead of stepping past each
    // other — the step is what made this read as a tunic over trousers.
    { x: fig.legCx + fig.thighW / 2, y: fig.legTopY - 5 },
  ];
  const halfAtY = (y: number): number => {
    const first = right[0];
    const last = right[right.length - 1];
    if (first === undefined || last === undefined) return 0;
    if (y <= first.y) return first.x - cx;
    for (let i = 1; i < right.length; i += 1) {
      const a = right[i - 1];
      const b = right[i];
      if (a === undefined || b === undefined) continue;
      if (y <= b.y) return (a.x - cx) + ((b.x - cx) - (a.x - cx)) * ((y - a.y) / (b.y - a.y));
    }
    return last.x - cx;
  };
  return {
    waistPull, hipFlare, underarmY, lowerRibY, abdomenY,
    neckX: cx + fig.neckBaseW / 2, deltoidX: cx + fig.shoulderW / 2,
    right, halfAtY,
  };
}

/** One profile section split into its back and front — `seg` from the
 * silhouette, with the centre line passed in. */
export function profileSegment(cx: number, depth: number, backShare: number): { back: number; front: number } {
  return {
    back: cx - depth * backShare,
    front: cx + depth * (1 - backShare),
  };
}

/** An ellipse's geometry, as the silhouette renders it. */
export interface FigureEllipse { cx: number; cy: number; rx: number; ry: number }

/** One side's limb: right is the figure's `side = 1`, left `side = -1`. */
export interface SidePaths<T> { right: T; left: T }

/**
 * EVERY PATH OF THE BODY ITSELF — no garment, no guide, no band — and the
 * pieces the garment layers are cut against. The silhouette renders these
 * and the Body view renders these; neither describes a body a second time.
 */
export interface BodyOutline {
  torso: TorsoShape;
  segments: Record<'chest' | 'waist' | 'hip' | 'neck' | 'shoulder', { back: number; front: number }>;
  crotchY: number;
  paths: {
    torso: string;
    neck: string;
    head: string;
    hairline: string;
    /** Brows, nose and mouth — drawn on a front view only. */
    face: { browLeft: string; browRight: string; nose: string; mouth: string };
    legs: SidePaths<{ limb: string; foot: string }>;
    arms: SidePaths<{ limb: string; hand: string; thumb: string }>;
    anatomy: { shoulder: string; waist: string; hip: string; knees: SidePaths<string> };
  };
  ellipses: { ground: FigureEllipse; torsoShine: FigureEllipse; headShine: FigureEllipse };
}

export function bodyOutline(
  f: Figure, view: 'front' | 'side', kind: SimulationBodyKind, ratios: Record<SimulationRegion, number>,
): BodyOutline {
  const { cx } = f;
  /**
   * SIDE VIEW IS A DIFFERENT SHAPE, NOT A NARROWER ONE.
   *
   * Each section is already drawn at its own DEPTH here, but a profile also
   * has features a front view does not: a face, a seat that rounds
   * continuously into the thigh with no crotch to show, and one foot
   * pointing the way the body faces (+1, so everything leans right).
   */
  const profile = view === 'side';
  const shapeOf = (fig: Figure): TorsoShape => torsoShapeOf(fig, kind, cx);

  const body = shapeOf(f);
  const { waistPull, hipFlare, underarmY, lowerRibY, abdomenY, neckX, deltoidX } = body;
  const underarmHalfW = (body.right[1]?.x ?? cx) - cx;
  const lowerRibHalfW = (body.right[3]?.x ?? cx) - cx;
  const abdomenHalfW = (body.right[5]?.x ?? cx) - cx;
  const torsoRight = body.right;
  const torsoLeft = torsoRight.map((p) => ({ x: cx - (p.x - cx), y: p.y })).reverse();
  /**
   * The shoulder slope, neck → deltoid on the right and deltoid → neck on
   * the left. `back` reverses it by SWAPPING the control points, which is
   * how a cubic is traversed the other way — replaying the forward one on
   * the return leg drew a degenerate loop and left the left shoulder as a
   * flat bar cut straight across.
   */
  const shoulderSlope = (side: 1 | -1, back = false): string => {
    const nx = cx + side * (neckX - cx);
    const dx = cx + side * (deltoidX - cx);
    // How far the trapezius rises above the deltoid — squarer on a man,
    // more sloped on a woman, gentlest on a child. A build parameter, not a
    // measurement: no tape reads a shoulder slope.
    const cp1 = `${nx + (dx - nx) * 0.5} ${f.shoulderY - f.build.shoulderSlope}`;
    const cp2 = `${dx - side * 1.5} ${f.shoulderY - 2}`;
    return back
      ? `C ${cp2}, ${cp1}, ${nx} ${f.shoulderY - 4}`
      : `C ${cp1}, ${cp2}, ${dx} ${f.shoulderY + 3}`;
  };

  const outerX = f.legCx + f.thighW / 2;
  const crotchY = f.legTopY + 5;

  /**
   * ── THE PROFILE IS BUILT FROM DEPTH, AND IT IS NOT SYMMETRIC ──
   *
   * In this view `f.chestW` IS the chest depth (see `half`), so the section's
   * total front-to-back extent is already the right size. What a profile adds
   * is that the two sides of that extent are different things: the back is a
   * spine, nearly straight from shoulder to seat, and the front is a chest,
   * an abdomen and a pelvis, which is where a body actually changes shape.
   *
   * So each section's depth is divided between a BACK share and a FRONT
   * share rather than halved. The back shares are near-constant down the
   * torso; the front shares carry the variation. The consequence is the one
   * §6 asks for: a waist that deepens pushes the ABDOMEN forward and leaves
   * the spine where it was, instead of the whole body fattening evenly in
   * both directions.
   *
   * `backShare + frontShare = 1` for every row, so the total depth at each
   * height is exactly the measured section — the split decides where it goes,
   * never how much there is.
   */
  const seg = (depth: number, backShare: number): { back: number; front: number } => profileSegment(cx, depth, backShare);
  const chestSeg = seg(f.chestW, 0.42);
  // The abdomen carries the largest front share of the torso: a waist gains
  // forward, not backward, which is the whole reason a fitting looks at a
  // profile at all.
  const waistSeg = seg(f.waistW, 0.34);
  const hipSeg = seg(f.hipW, 0.47);
  const neckSeg = seg(f.neckBaseW, 0.45);
  const shoulderSeg = seg(f.chestW, 0.46);

  const back = [
    { x: neckSeg.back, y: f.shoulderY - 4 },
    { x: shoulderSeg.back, y: f.shoulderY + 5 },
    { x: chestSeg.back, y: f.chestY },
    { x: waistSeg.back, y: f.waistY },
    { x: hipSeg.back, y: f.hipY },
    { x: cx - f.thighW * 0.34, y: f.legTopY + 4 },
  ];
  const front = [
    { x: neckSeg.front, y: f.shoulderY - 4 },
    { x: shoulderSeg.front, y: f.shoulderY + 9 },
    { x: chestSeg.front, y: f.chestY },
    { x: waistSeg.front, y: f.waistY },
    { x: hipSeg.front, y: f.hipY },
    { x: cx + f.thighW * 0.44, y: f.legTopY + 4 },
  ];

  const profileTorsoD = (): string => {
    return [
      `M ${back[0]!.x} ${back[0]!.y}`,
      edge(back),
      `C ${back[5]!.x} ${f.legTopY + 10}, ${front[5]!.x} ${f.legTopY + 10}, ${front[5]!.x} ${front[5]!.y}`,
      edge([...front].reverse(), 0.5),
      `C ${front[0]!.x - 2} ${f.shoulderY - 8}, ${back[0]!.x + 2} ${f.shoulderY - 8}, ${back[0]!.x} ${back[0]!.y}`,
      'Z',
    ].join(' ');
  };

  const torsoD = profile ? profileTorsoD() : [
    `M ${neckX} ${f.shoulderY - 4}`,
    shoulderSlope(1),
    edge(torsoRight),
    // The crotch is the LOWEST point of the torso and sits between the
    // thighs, so the pelvis closes as two curves meeting in an inverted V.
    // Drawing it as one arc between the OUTER edges of the legs — which is
    // what a single Q across the bottom gives — spans the whole pelvis and
    // reads as a tunic hem the legs hang out of, whichever way it bows.
    // In PROFILE there is nothing to see between the legs, so the pelvis
    // simply rounds off; drawing a crotch there put a notch in a silhouette
    // that should be a continuous seat-to-thigh curve.
    ...(profile
      ? [`C ${outerX} ${crotchY}, ${cx - (outerX - cx)} ${crotchY}, `
        + `${cx - (outerX - cx)} ${f.legTopY - 5}`]
      : [
        `C ${outerX} ${f.legTopY + 3}, ${cx + f.thighW * 0.38} ${crotchY}, ${cx} ${crotchY}`,
        `C ${cx - f.thighW * 0.38} ${crotchY}, ${cx - (outerX - cx)} ${f.legTopY + 3}, `
          + `${cx - (outerX - cx)} ${f.legTopY - 5}`,
      ]),
    edge(torsoLeft),
    shoulderSlope(-1, true),
    'Z',
  ].join(' ');

  /**
   * The neck, through THREE points rather than two — §9.
   *
   * Two joints can only draw a truncated cone, and a cone is what made this
   * read as a cylinder stuck under the head. The middle point sits barely
   * wider than the throat, so the whole flare happens in the bottom third
   * where the trapezius actually runs out to the shoulders, and the outline
   * leaves the jaw vertically instead of already spreading.
   */
  const neckD = taperedLimb([
    { x: cx, y: f.neckTop - 2, hw: f.neckTopW / 2 },
    { x: cx, y: f.neckTop + f.neckH * 0.6, hw: f.neckMidW / 2 },
    { x: cx, y: f.shoulderY + 3, hw: f.neckBaseW / 2 },
  ], 'flat');

  /**
   * ── A FOOT, FROM THE FRONT AND FROM THE SIDE — §5 ──
   *
   * The old shape was one path used for both views with the toe direction
   * flipped, so the front view drew a 14-unit spur sticking sideways out of
   * each ankle. From the front a foot is foreshortened almost to nothing: what
   * you see is the instep widening from the ankle to the ball and a rounded
   * toe. From the side it is the opposite — the longest thing on the body,
   * with a heel BEHIND the leg and the forefoot well ahead of it.
   *
   * Neither is sized by a measurement (see `footLen`/`footW`), but both have
   * to MEET the ankle wherever the ankle happens to be, so the join takes the
   * wider of the foot and the ankle. That is a continuity guarantee: a
   * measured ankle can never pull out from under the foot.
   */
  const footD = (x: number, side: 1 | -1): string => {
    const join = Math.max(f.footW / 2, f.ankleW / 2);
    const drop = f.footY - f.ankleY;
    if (!profile) {
      // Front: the instep spreads from the ankle to the ball, with the toe
      // splayed a few degrees outward the way a standing foot rests.
      const ball = f.footW * 0.56;
      const lean = side * f.footW * 0.14;
      return `M ${x - join} ${f.ankleY}
              C ${x - join - 0.6} ${f.ankleY + drop * 0.45}, ${x + lean - ball} ${f.footY - 2.4},
                ${x + lean - ball * 0.82} ${f.footY - 0.4}
              Q ${x + lean} ${f.footY + 2.2}, ${x + lean + ball * 0.82} ${f.footY - 0.4}
              C ${x + lean + ball} ${f.footY - 2.4}, ${x + join + 0.6} ${f.ankleY + drop * 0.45},
                ${x + join} ${f.ankleY} Z`;
    }
    // Side: heel behind the leg, forefoot ahead of it, and an instep that
    // rises back to the front of the ankle rather than cutting straight across.
    const heel = x - f.footLen * 0.3;
    const toe = x + f.footLen * 0.7;
    return `M ${x - join} ${f.ankleY}
            C ${heel - 1.2} ${f.ankleY + drop * 0.4}, ${heel - 1.6} ${f.footY - 1.6},
              ${heel + 1.4} ${f.footY + 0.6}
            L ${toe - 3.2} ${f.footY + 0.6}
            Q ${toe + 0.8} ${f.footY + 0.4}, ${toe - 0.8} ${f.footY - 2.6}
            C ${x + f.footLen * 0.26} ${f.footY - 4.4}, ${x + join * 1.15} ${f.ankleY + drop * 0.3},
              ${x + join} ${f.ankleY} Z`;
  };

  const leg = (side: 1 | -1): { limb: string; foot: string } => {
    const x = cx + side * (f.legCx - cx);
    /* Five joints: hip, mid-thigh, knee, calf, ankle. The knee is the
       narrow point BETWEEN two bellies rather than a shape of its own —
       §3 asks for a transition, not a hinge — and the calf is wider than
       the knee above it, which is what stops the lower leg being the
       cylinder §26 rules out. */
    return {
      limb: taperedLimb([
        { x, y: f.legTopY - 8, hw: f.thighW / 2 },
        { x, y: f.midThighY, hw: f.midThighW / 2 },
        { x, y: f.kneeY, hw: f.kneeW / 2 },
        { x, y: f.calfY, hw: f.calfW / 2 },
        { x, y: f.ankleY, hw: f.ankleW / 2 },
      ], 'flat'),
      foot: footD(x, side),
    };
  };

  const arm = (side: 1 | -1): { limb: string; hand: string; thumb: string } => {
    const sx = cx + side * (f.armShoulderX - cx);
    const ex = cx + side * (f.armElbowX - cx);
    const wx = cx + side * (f.armWristX - cx);
    const at = (from: number, to: number, t: number): number => from + (to - from) * t;
    return {
      /* Five joints: shoulder, biceps, elbow, forearm, wrist. The two
         bellies are what make the elbow read as a joint — see `bicepsW`
         and `forearmW` in buildFigure. */
      limb: taperedLimb([
        { x: sx, y: f.shoulderY + 1, hw: f.upperArmW / 2 },
        { x: at(sx, ex, 0.32), y: f.bicepsY, hw: f.bicepsW / 2 },
        { x: ex, y: f.elbowY, hw: f.elbowW / 2 },
        { x: at(ex, wx, 0.3), y: f.forearmY, hw: f.forearmW / 2 },
        { x: wx, y: f.wristY, hw: f.wristW / 2 },
      ], 'flat'),
      /* A hand: a palm that is WIDER than the wrist it hangs off, then
         fingers tapering closed. Three joints gave a wedge narrowing from
         the wrist down, which is the mannequin paddle §7 asks to be rid
         of — a real hand's widest point is across the knuckles. */
      hand: taperedLimb([
        { x: wx, y: f.wristY - 1, hw: f.wristW / 2 },
        { x: wx, y: f.wristY + f.wristW * 0.55, hw: f.wristW * 0.66 },
        { x: wx, y: f.wristY + f.wristW * 1.5, hw: f.wristW * 0.56 },
        { x: wx, y: f.wristY + f.wristW * 2.2, hw: f.wristW * 0.3 },
      ], 'cap'),
      /* The thumb, on the side facing the body — an indication, not a
         digit. It is what stops the hand reading as a mitten, and it is
         the only asymmetry either hand has. */
      thumb: `M ${wx - side * f.wristW * 0.44} ${f.wristY + f.wristW * 0.3}
              Q ${wx - side * f.wristW * 0.92} ${f.wristY + f.wristW * 0.72},
                ${wx - side * f.wristW * 0.7} ${f.wristY + f.wristW * 1.32}
              Q ${wx - side * f.wristW * 0.36} ${f.wristY + f.wristW * 1.06},
                ${wx - side * f.wristW * 0.34} ${f.wristY + f.wristW * 0.5} Z`,
    };
  };

  /** A profile head: a skull with a brow, nose and chin, rather than an
   * ellipse that looks identical from every angle. */
  const headD = profile
    ? `M ${cx - f.headRX * 0.75} ${f.headCy - f.headRY * 0.15}
       C ${cx - f.headRX} ${f.headCy - f.headRY * 0.95}, ${cx + f.headRX * 0.55} ${f.headCy - f.headRY * 1.15}, ${cx + f.headRX * 0.72} ${f.headCy - f.headRY * 0.3}
       L ${cx + f.headRX * 0.8} ${f.headCy + f.headRY * 0.14}
       L ${cx + f.headRX * 1.0} ${f.headCy + f.headRY * 0.36}
       L ${cx + f.headRX * 0.76} ${f.headCy + f.headRY * 0.46}
       Q ${cx + f.headRX * 0.7} ${f.headCy + f.headRY * 0.9}, ${cx + f.headRX * 0.1} ${f.headCy + f.headRY}
       Q ${cx - f.headRX * 0.7} ${f.headCy + f.headRY * 0.9}, ${cx - f.headRX * 0.75} ${f.headCy - f.headRY * 0.15} Z`
    /**
     * A FRONT HEAD IS NOT AN EGG — §10.
     *
     * The old path was four symmetric cubics: one continuous oval, widest
     * around the eyes and tapering evenly to a rounded point. That is a shape,
     * not a head. A head has three distinct widths going down — cranium,
     * cheekbone, jaw — and the change of direction between them is what reads
     * as a face at any size.
     *
     * So each side runs cranium → temple → cheekbone → jaw corner → chin, and
     * the chin is a short flat-ish arc rather than the bottom of an oval.
     * Nothing here is an identity: it is the generic skull every croquis uses,
     * and the actor's own face lives in Photo mode where it belongs.
     */
    : `M ${cx} ${f.headCy - f.headRY}
       C ${cx - f.headRX * 0.60} ${f.headCy - f.headRY}, ${cx - f.headRX * 0.94} ${f.headCy - f.headRY * 0.66}, ${cx - f.headRX * 0.92} ${f.headCy - f.headRY * 0.16}
       C ${cx - f.headRX * 0.91} ${f.headCy + f.headRY * 0.08}, ${cx - f.headRX * 0.84} ${f.headCy + f.headRY * 0.30}, ${cx - f.headRX * 0.66} ${f.headCy + f.headRY * 0.54}
       C ${cx - f.headRX * 0.52} ${f.headCy + f.headRY * 0.80}, ${cx - f.headRX * 0.28} ${f.headCy + f.headRY}, ${cx} ${f.headCy + f.headRY}
       C ${cx + f.headRX * 0.28} ${f.headCy + f.headRY}, ${cx + f.headRX * 0.52} ${f.headCy + f.headRY * 0.80}, ${cx + f.headRX * 0.66} ${f.headCy + f.headRY * 0.54}
       C ${cx + f.headRX * 0.84} ${f.headCy + f.headRY * 0.30}, ${cx + f.headRX * 0.91} ${f.headCy + f.headRY * 0.08}, ${cx + f.headRX * 0.92} ${f.headCy - f.headRY * 0.16}
       C ${cx + f.headRX * 0.94} ${f.headCy - f.headRY * 0.66}, ${cx + f.headRX * 0.60} ${f.headCy - f.headRY}, ${cx} ${f.headCy - f.headRY} Z`;

  const knee = (side: 1 | -1): string => {
    const lx = cx + side * (f.legCx - cx);
    return `M ${lx - f.kneeW * 0.3} ${f.kneeY - 1} Q ${lx} ${f.kneeY + 2.4}, ${lx + f.kneeW * 0.3} ${f.kneeY - 1}`;
  };

  return {
    torso: body,
    segments: { chest: chestSeg, waist: waistSeg, hip: hipSeg, neck: neckSeg, shoulder: shoulderSeg },
    crotchY,
    paths: {
      torso: torsoD,
      neck: neckD,
      head: headD,
      hairline: profile
        ? `M ${cx - f.headRX * 0.48} ${f.headCy - f.headRY * 0.42}
               C ${cx - f.headRX * 0.30} ${f.headCy - f.headRY * 0.92}, ${cx + f.headRX * 0.55} ${f.headCy - f.headRY * 0.78}, ${cx + f.headRX * 0.62} ${f.headCy - f.headRY * 0.2}
               C ${cx + f.headRX * 0.10} ${f.headCy - f.headRY * 0.02}, ${cx - f.headRX * 0.22} ${f.headCy + f.headRY * 0.42}, ${cx - f.headRX * 0.34} ${f.headCy + f.headRY * 0.88}`
        /**
         * ONE ARC OVER THE SKULL, AND THAT IS ALL — §11.
         *
         * There were two. The second ran from temple to temple bowing down
         * to 0.70 of the head's own radius, which is BELOW the eyes and
         * through the nose: on screen it read as a wide grin drawn across
         * the middle of an otherwise blank face, and it was the single
         * loudest mark on the figure. Whatever it was meant to be — a jaw
         * line, on a shape that already draws its own jaw — it crossed the
         * features rather than framing them.
         *
         * A hairline sits ON the cranium. This one starts at the temples,
         * rises over the crown and comes down the other side, so the face
         * below it is left to the four minimal marks in `face-detail`.
         */
        : `M ${cx - f.headRX * 0.88} ${f.headCy - f.headRY * 0.12}
               C ${cx - f.headRX * 0.90} ${f.headCy - f.headRY * 0.86}, ${cx + f.headRX * 0.90} ${f.headCy - f.headRY * 0.86}, ${cx + f.headRX * 0.88} ${f.headCy - f.headRY * 0.12}`,
      face: {
        browLeft: `M ${cx - f.headRX * 0.43} ${f.headCy + f.headRY * 0.05} Q ${cx - f.headRX * 0.22} ${f.headCy - f.headRY * 0.04}, ${cx - f.headRX * 0.05} ${f.headCy + f.headRY * 0.05}`,
        browRight: `M ${cx + f.headRX * 0.05} ${f.headCy + f.headRY * 0.05} Q ${cx + f.headRX * 0.22} ${f.headCy - f.headRY * 0.04}, ${cx + f.headRX * 0.43} ${f.headCy + f.headRY * 0.05}`,
        nose: `M ${cx} ${f.headCy + f.headRY * 0.08} Q ${cx - f.headRX * 0.07} ${f.headCy + f.headRY * 0.34}, ${cx + f.headRX * 0.06} ${f.headCy + f.headRY * 0.38}`,
        mouth: `M ${cx - f.headRX * 0.22} ${f.headCy + f.headRY * 0.58} Q ${cx} ${f.headCy + f.headRY * 0.68}, ${cx + f.headRX * 0.22} ${f.headCy + f.headRY * 0.58}`,
      },
      legs: { right: leg(1), left: leg(-1) },
      arms: { right: arm(1), left: arm(-1) },
      anatomy: {
        shoulder: profile
          ? `M ${cx - f.shoulderW * 0.08} ${f.shoulderY + 7} Q ${cx + f.chestW * 0.12} ${f.shoulderY + 11}, ${cx + f.chestW * 0.28} ${f.shoulderY + 8}`
          : `M ${cx - f.shoulderW * 0.31} ${f.shoulderY + 8} Q ${cx - f.shoulderW * 0.12} ${f.shoulderY + 13}, ${cx} ${f.shoulderY + 10} Q ${cx + f.shoulderW * 0.12} ${f.shoulderY + 13}, ${cx + f.shoulderW * 0.31} ${f.shoulderY + 8}`,
        waist: `M ${cx - f.waistW * 0.38} ${f.waistY + 3} Q ${cx} ${f.waistY + 7}, ${cx + f.waistW * 0.38} ${f.waistY + 3}`,
        hip: `M ${cx - f.hipW * 0.4} ${f.hipY + 2} Q ${cx} ${f.hipY + 7}, ${cx + f.hipW * 0.4} ${f.hipY + 2}`,
        /* A knee crease per leg — a hairline at the joint, which is what says
           "knee" without drawing the circular hinge §3 rules out. It is cut
           from the SAME kneeW the silhouette is, so it can never be wider
           than the leg it sits on. */
        knees: { right: knee(1), left: knee(-1) },
      },
    },
    ellipses: {
      ground: { cx, cy: f.footY + 5, rx: 26 * ((ratios.hip + ratios.shoulder) / 2), ry: 3.5 },
      torsoShine: {
        cx: cx - f.chestW / 7, cy: f.chestY + (f.hipY - f.shoulderY) * 0.14,
        rx: f.chestW * 0.2, ry: (f.hipY - f.shoulderY) * 0.15,
      },
      headShine: {
        cx: cx - f.headRX * 0.28, cy: f.headCy - f.headRY * 0.34,
        rx: f.headRX * 0.34, ry: f.headRY * 0.28,
      },
    },
  };
}

/* ══ DRAWBODY — A PERSON'S BODY, FROM THEIR OWN NUMBERS (Update 5, Prompt 14a) ══
 *
 * The one entry point the Body view draws through. It takes the numbers a team
 * keeps for a person (0131's columns, in centimetres), a build and a view, and
 * returns the croquis's own figure for them: the same baselines, the same girth
 * split, the same leg falloff, the same paths. Nothing here is a second model of
 * a body; it is the croquis asked about a person instead of a specification.
 *
 * ── WHICH NUMBER DRIVES WHICH REGION (Appendix I of the pack) ──
 *
 *   neck, shoulder width, chest, waist, hips, thigh, knee, ankle, inseam
 *                         drive the croquis region of the same name;
 *   sleeve length         drives `sleeve`; arm length drives it only when no
 *                         sleeve length was recorded;
 *   knee, ankle           follow the thigh when missing (`LEG_FALLOFF`), and say so;
 *   height                is the figure's SCALE: a rule from crown to floor,
 *                         labelled with the height. The croquis's builds carry no
 *                         stature of their own, so stretching the drawing against
 *                         a height nobody sourced would be inventing one;
 *   back length           is printed, never drawn (`length` stays the build's);
 *   the rest              (head, the bust bands, bicep, wrist, calf, outseam,
 *                         weight) are printed beside the figure, not drawn.
 *
 * Making a printed number a drawn one is a change to this module and its tests,
 * never to a screen.
 *
 * ── WHAT IT REFUSES ──
 *
 * A number that is not a positive, finite length throws, naming the field: the
 * Body view catches that and lists the saved numbers instead of drawing a body
 * nobody measured. A drawn body is never guessed: choosing the build is the
 * caller's job (D48), and an unmeasured person is not drawn at all.
 */

/** 0131's columns and the older eleven, in centimetres (weight in kilograms). */
export interface BodyNumbers {
  heightCm?: number | null;
  weightKg?: number | null;
  headCm?: number | null;
  neckCm?: number | null;
  shoulderWidthCm?: number | null;
  chestCm?: number | null;
  upperBustCm?: number | null;
  underBustCm?: number | null;
  waistCm?: number | null;
  hipsCm?: number | null;
  sleeveLengthCm?: number | null;
  armLengthCm?: number | null;
  bicepCm?: number | null;
  wristCm?: number | null;
  backLengthCm?: number | null;
  thighCm?: number | null;
  kneeCm?: number | null;
  calfCm?: number | null;
  ankleCm?: number | null;
  inseamCm?: number | null;
  outseamCm?: number | null;
}

export type BodyNumberField = keyof BodyNumbers;

/** The build a person is drawn on. The croquis calls a child's build `kid`. */
export type FigureBuild = 'man' | 'woman' | 'child';

export type DrawnView = 'front' | 'side' | 'back';

/** Where a region's drawn centimetres came from. */
export type RegionSource = 'measured' | 'build' | 'follows-thigh';

export const BUILD_KIND: Record<FigureBuild, SimulationBodyKind> = { man: 'man', woman: 'woman', child: 'kid' };

/** Which of a person's numbers drives each croquis region, in authority order. */
export const REGION_FIELDS: Readonly<Record<SimulationRegion, readonly BodyNumberField[]>> = {
  neck: ['neckCm'],
  shoulder: ['shoulderWidthCm'],
  chest: ['chestCm'],
  waist: ['waistCm'],
  hip: ['hipsCm'],
  sleeve: ['sleeveLengthCm', 'armLengthCm'],
  inseam: ['inseamCm'],
  thigh: ['thighCm'],
  knee: ['kneeCm'],
  ankle: ['ankleCm'],
  /* A garment's length, not a person's: back length is printed, not drawn. */
  length: [],
};

export interface DrawnRegion {
  region: SimulationRegion;
  /** The centimetres the drawing used — the measurement itself, the build's
   * figure, or what the thigh gives a knee or an ankle. Never clamped. */
  drawnCm: number;
  source: RegionSource;
  /** The drawing is at its limit here; `drawnCm` is unaffected. */
  clamped: boolean;
  /** The number this region was drawn from, when it was measured. */
  from: BodyNumberField | null;
  /** For a girth, the front width that loop draws at, in centimetres
   * (`lib/body-girth.ts`); null for a length or a span. */
  widthCm: number | null;
}

export interface DrawnCallout {
  region: SimulationRegion;
  side: 'left' | 'right';
  /** Where the region is on the drawn body, in the figure's own coordinates. */
  anchor: { x: number; y: number };
}

/** One path of a drawn body, named by what it is. */
export interface DrawnPath { key: string; d: string; part: 'body' | 'detail' | 'back' }

export interface DrawnBody {
  view: DrawnView;
  build: FigureBuild;
  viewBox: string;
  figure: Figure;
  /** The body, then its marks, in paint order. */
  paths: DrawnPath[];
  ellipses: BodyOutline['ellipses'];
  /** Every croquis region, head to toe. */
  regions: DrawnRegion[];
  callouts: DrawnCallout[];
  /** The figure's scale, when a height was measured: a rule from the crown to
   * the floor, labelled with the height. */
  height: { cm: number; x: number; top: number; bottom: number } | null;
  /** The torso's right edge, shoulder to pelvis — the points its path is drawn
   * through — so a claim about a height on the body is checkable as numbers. */
  torso: { x: number; y: number }[];
  /** Named levels on the drawn body: the lower ribs, where the under-bust is,
   * and the waist. */
  levels: { underBust: number; waist: number };
}

/** The figure's coordinate space — the croquis's own. */
export const BODY_VIEWBOX = '0 0 200 250';

function usableNumber(field: BodyNumberField, value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`drawBody: ${field} must be a positive length, got ${String(value)}`);
  }
  return value;
}

/**
 * The back's own details, drawn over the FRONT's outline: one body, two sides,
 * as `lib/body-views.ts` does for the engine. Placed from the shoulder width
 * and the torso's own levels, never measured — nothing here measures a back.
 *
 *   spine  the centre line from the nape to the small of the back
 *   blades one each side, their inner edge at half the shoulder's half-width
 *          (`BLADE_SPREAD` in lib/body-views.ts), from just under the shoulder
 *          line to just below the chest line
 *   seat   the fold where the seat meets the thigh, at the top of the legs
 */
export function backDetails(f: Figure): { spine: string; blades: SidePaths<string>; seat: string } {
  const { cx } = f;
  const nape = f.neckTop + f.neckH * 0.55;
  const bladeTop = f.shoulderY + (f.chestY - f.shoulderY) * 0.2;
  const bladeBottom = f.chestY + (f.waistY - f.chestY) * 0.25;
  const inner = (f.shoulderW / 2) * 0.5;
  const blade = (side: 1 | -1): string => {
    const x = cx + side * inner;
    const out = cx + side * (inner + f.shoulderW * 0.14);
    return `M ${x} ${bladeTop} Q ${out} ${(bladeTop + bladeBottom) / 2}, ${x + side * 1.5} ${bladeBottom}`;
  };
  return {
    spine: `M ${cx} ${nape} L ${cx} ${f.hipY - 4}`,
    blades: { right: blade(1), left: blade(-1) },
    seat: `M ${cx - f.hipW * 0.34} ${f.legTopY + 1} Q ${cx} ${f.legTopY + 6}, ${cx + f.hipW * 0.34} ${f.legTopY + 1}`,
  };
}

/**
 * A PERSON'S BODY, DRAWN.
 *
 * Pure: no React, no DOM, no clock, no randomness — the same input gives the
 * same paths, byte for byte. Throws on a number that is not a positive length.
 */
export function drawBody(input: { numbers: BodyNumbers; build: FigureBuild; view: DrawnView }): DrawnBody {
  const { numbers, build, view } = input;
  const kind = BUILD_KIND[build];
  const baseline = BASELINES[kind];
  const ratios = {} as Record<SimulationRegion, number>;
  for (const region of Object.keys(baseline) as SimulationRegion[]) ratios[region] = regionRatio(baseline, region);

  /* Every number is checked, drawn or printed: a malformed weight is as much a
     sign of a broken record as a malformed chest. */
  for (const field of Object.keys(numbers) as BodyNumberField[]) usableNumber(field, numbers[field]);

  /* The person's numbers as the croquis's per-region aggregate — one value
     each, so `bodyByRegion`'s mean is that value exactly. */
  const sums: Partial<Record<BodyRegion, RegionBody>> = {};
  const fromField: Partial<Record<SimulationRegion, BodyNumberField>> = {};
  for (const region of REGIONS_TOP_TO_BOTTOM) {
    for (const field of REGION_FIELDS[region]) {
      const value = usableNumber(field, numbers[field]);
      if (value === null) continue;
      sums[region] = { cm: value, count: 1, firstPomId: field };
      fromField[region] = field;
      break;
    }
  }
  const { scales, driven, clamped, effectiveCm } = scalesFromBody(sums, baseline);

  /* The back is the front's outline: the same widths, the same scales. */
  const drawnAs: 'front' | 'side' = view === 'side' ? 'side' : 'front';
  const figure = buildFigure(scales, ratios, drawnAs, kind);
  const outline = bodyOutline(figure, drawnAs, kind, ratios);
  const p = outline.paths;

  const paths: DrawnPath[] = [];
  const add = (key: string, d: string, part: DrawnPath['part']): void => { paths.push({ key, d, part }); };
  /* Paint order is the silhouette's: far limbs, the neck, the near leg, the
     torso, the profile's near arm, the head, then the marks. */
  if (drawnAs === 'front') {
    add('arm-left', p.arms.left.limb, 'body');
    add('hand-left', p.arms.left.hand, 'body');
    add('thumb-left', p.arms.left.thumb, 'body');
    add('arm-right', p.arms.right.limb, 'body');
    add('hand-right', p.arms.right.hand, 'body');
    add('thumb-right', p.arms.right.thumb, 'body');
    add('leg-left', p.legs.left.limb, 'body');
    add('foot-left', p.legs.left.foot, 'body');
  }
  add('neck', p.neck, 'body');
  add('leg-right', p.legs.right.limb, 'body');
  add('foot-right', p.legs.right.foot, 'body');
  add('torso', p.torso, 'body');
  if (drawnAs === 'side') {
    add('arm-right', p.arms.right.limb, 'body');
    add('hand-right', p.arms.right.hand, 'body');
    add('thumb-right', p.arms.right.thumb, 'body');
  }
  add('head', p.head, 'body');
  if (view === 'front') {
    add('brow-left', p.face.browLeft, 'detail');
    add('brow-right', p.face.browRight, 'detail');
    add('nose', p.face.nose, 'detail');
    add('mouth', p.face.mouth, 'detail');
  }
  if (view !== 'back') {
    add('hairline', p.hairline, 'detail');
    add('collar', p.anatomy.shoulder, 'detail');
    add('waistline', p.anatomy.waist, 'detail');
    add('hipline', p.anatomy.hip, 'detail');
  }
  add('knee-right', p.anatomy.knees.right, 'detail');
  if (drawnAs === 'front') add('knee-left', p.anatomy.knees.left, 'detail');
  if (view === 'back') {
    const back = backDetails(figure);
    add('spine', back.spine, 'back');
    add('blade-left', back.blades.left, 'back');
    add('blade-right', back.blades.right, 'back');
    add('seat', back.seat, 'back');
  }

  const regions: DrawnRegion[] = REGIONS_TOP_TO_BOTTOM.map((region) => {
    const drawnCm = effectiveCm[region];
    const girth = GIRTH_OF[region];
    return {
      region,
      drawnCm,
      source: driven.has(region) ? 'measured' : followedFrom(region, driven) !== null ? 'follows-thigh' : 'build',
      clamped: clamped.has(region),
      from: fromField[region] ?? null,
      widthCm: girth === undefined || !CIRCUMFERENCE_REGIONS.has(region) ? null : frontWidthCm(girth, drawnCm),
    };
  });

  const callouts: DrawnCallout[] = REGIONS_TOP_TO_BOTTOM.map((region) => {
    const side = CALLOUT_SIDE[region];
    const a = figure.anchor[region];
    return { region, side, anchor: side === 'left' ? { x: figure.cx - (a.x - figure.cx), y: a.y } : { x: a.x, y: a.y } };
  });

  const heightCm = usableNumber('heightCm', numbers.heightCm);
  return {
    view,
    build,
    viewBox: BODY_VIEWBOX,
    figure,
    paths,
    ellipses: outline.ellipses,
    regions,
    callouts,
    height: heightCm === null ? null : { cm: heightCm, x: 188, top: figure.headCy - figure.headRY, bottom: figure.footY },
    torso: outline.torso.right.map((pt) => ({ x: pt.x, y: pt.y })),
    levels: { underBust: outline.torso.lowerRibY, waist: figure.waistY },
  };
}
