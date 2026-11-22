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
import { bodyByRegion, regionForPom } from './fit';
import { GIRTH_SPLIT, SECTION_DEPTH, girthFactors, type GirthKey } from './body-girth';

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
  const sums = bodyByRegion(poms, baseSizeLabel);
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
