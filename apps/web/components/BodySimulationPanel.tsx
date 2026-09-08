/**
 * The body simulation panel — a measurement-driven fashion croquis.
 *
 * ── THE FIGURE, AND NOTHING ELSE ──
 *
 * This file used to carry a SECOND actor surface as well: a photo layer, a
 * Select/Measure tool pair, an upload button, a named default actor profile,
 * and measurement points held in React state. All of it duplicated
 * ActorReferenceWorkspace, and this copy kept nothing across a reload — so the
 * more finished-looking of the two surfaces was the one that forgot.
 *
 * It is gone. What is left is the one thing only this file can do: redraw a
 * body from the specification's own measurements. It is now rendered INSIDE
 * that workspace, as its Simulation mode, and takes `view` and `selectedPomId`
 * from it — so the photograph and the drawing cannot disagree about which way
 * the body faces or what is selected. The deformation mathematics below is
 * untouched by that move.
 *
 * This repository ships no Three.js, no WebGL, no body mesh, and no approved
 * Man/Woman/Kid art. Building a fake one would satisfy the letter of "there
 * is a body simulation panel" while failing the actual requirement: a NUMBER
 * changing is not simulation, a picture that never moves is not simulation.
 * So this draws honest, deterministic geometry instead — every curve below
 * is computed from the spec's own measurement values on every render, and
 * the panel says so on its own face.
 *
 * ── HOW A MEASUREMENT BECOMES A VISIBLE CHANGE (UNCHANGED FROM BEFORE) ──
 *
 * Each body region (chest, waist, hip, shoulder, sleeve, inseam, neck,
 * thigh, knee, ankle, garment length) has a BASELINE centimetre value per body
 * kind (`BASELINES` below — ordinary sizing-chart figures, not measured from
 * anyone real). Which region a POM drives is decided by `regionFor` in strict
 * order of authority — see its own comment. That answer used to be NARROWED
 * afterwards, because a knee and an ankle were real, stored, reported
 * measurements that moved nothing here — which is what "not built yet" should
 * look like. Both are drawn now, so the narrowing is gone rather than widened,
 * and an unmeasured knee or ankle follows its thigh only part of the way down
 * (`LEG_FALLOFF`) instead of scaling with it.
 *
 * Length/span measurements drive length/span directly. Circumference
 * measurements do not: a girth is a PERIMETER, so it is split across the
 * section's width and its depth by `axisScales` before anything is drawn. The
 * displayed number remains the real centimetre value; only the drawing is
 * approximated, and only within stated clamps.
 *
 * The live-edit architecture is unchanged: the editor passes POMs that
 * already include unsaved keystrokes, and this component recomputes geometry
 * from those values on every render.
 *
 * ── WHAT'S NEW: A REAL SILHOUETTE, ON-FIGURE CALLOUTS, FRONT/SIDE ──
 *
 * The old figure was a circle head, a straight-edged polygon torso, two
 * stroked polylines for arms, and two plain rects for legs — mathematically
 * correct but visually a wireframe. This version builds the torso as one
 * continuous curve through shoulder→chest→waist→hip (via `bulgeCurve`, a
 * cubic Bezier per segment whose control points push outward for a chest
 * or hip and inward for a waist taper — no external curve library), and
 * each limb as two tapering rounded capsules (upper-arm/forearm,
 * thigh/calf) rotated to their real joint angle, so an elbow and a knee
 * actually read as joints instead of a bend in a stroked line. Feet exist
 * now; they never did before.
 *
 * On-figure callouts: for every DRIVEN region, a dashed leader line runs
 * from a fixed-position label to that region's true (scale-dependent)
 * anchor point on the body — the label's ROW is fixed (so nine possible
 * callouts can never visually collide), but the line's endpoint genuinely
 * moves with the measurement, the same technical-flat convention a real
 * spec sheet uses. Both `Silhouette` and `RegionAnnotations` consume the
 * SAME `buildFigure()` output, so the callout line and the body edge it
 * points at can never drift out of sync with each other.
 *
 * Side view is a REAL, different silhouette — not the front view redrawn
 * narrower, and since the axis split (below) not even the front view's
 * PROPORTIONS. A measured circumference is a perimeter, so it is distributed
 * across the section's width and its depth by different amounts: a waist that
 * grows pushes the abdomen forward far more than it broadens the body, and
 * that difference is only visible in profile. The profile path then gives
 * chest, abdomen, pelvis, spine, face and foot their own side-view anatomy,
 * built from those depths rather than from fractions of the front widths.
 *
 * ── HOW A MEASUREMENT REACHES THE DRAWING, END TO END ──
 *
 *     measured cm  ->  ratio against the build's baseline  ->  axisScales
 *                  ->  { width, depth }  ->  buildFigure  ->  Figure
 *                  ->  silhouette, garment, rings, callouts, metrics
 *
 * Everything downstream of `Figure` reads the SAME object, which is what
 * keeps a chest ring the width of the chest it is drawn on. Nothing consults
 * a measurement twice, and nothing describes a shape a second time.
 *
 * ── WHAT'S NEW THIS PASS: A WHOLE LEG, AND LIMBS THAT ARE NOT CONES ──
 *
 * Every limb in this drawing used to run straight from one joint to the next,
 * which makes a cone: an arm narrowed evenly from deltoid to wrist and a leg
 * from hip to ankle, so the only place either outline changed direction was
 * the joint itself — the seam between two shapes rather than a body. Real
 * limbs are the other way round. The widest points are the BELLIES between the
 * joints (biceps, forearm, mid-thigh, calf) and the joint is the pinch, which
 * is why an elbow or a knee reads as a narrowing and needs no shape of its
 * own. Each limb now runs through five points instead of three, and the calf
 * is deliberately WIDER than the knee above it.
 *
 * Below the hip that needed the two landmarks 0060 had already named. `knee`
 * and `ankle` are ordinary regions now — own baselines, own aspects, own
 * girth splits, own rings and callouts — and the art constants are chosen so
 * that an average body draws exactly the leg it drew before. The head, neck,
 * hand and foot were rebuilt on the same principle: three widths down a skull
 * rather than an oval, a neck that flares only in its bottom third, a palm
 * wider than the wrist it hangs from, and a foot that is a different shape
 * from the front than it is in profile rather than the same spur flipped.
 *
 * ── OPTIONAL SECTION CONTEXT, STABLE TEST HOOKS ──
 *
 * `section` (the spec's existing Upper Body / Bottom toggle, reused as-is —
 * see `UPPER_REGIONS`/`BOTTOM_REGIONS`) only ever DIMS the other group's
 * callout and legend row (`.is-dimmed`); it never hides, disables, or
 * excludes a measurement that exists, per the brief's own "do not delete or
 * disable unrelated measurements" instruction. Each driven callout now also
 * carries `data-region`, `data-driven`, and `data-region-value` — plain
 * semantic attributes a test can read directly, instead of only the
 * `data-metrics` JSON blob or a CSS class's text content.
 */
'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';

import type { BodyRegion, SimulationBodyKind, SketchView, SpecificationPom, SpecificationSection } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

const BODY_KINDS: readonly SimulationBodyKind[] = ['man', 'woman', 'kid'];

/** Ordinary sizing-chart figures for an "average" adult/child build, in
 * centimetres — NOT measured from any real person or asset. */
const BASELINES: Record<SimulationBodyKind, Record<SimulationRegion, number>> = {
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
type SimulationRegion = BodyRegion;

const REGION_WORDS: Record<SimulationRegion, readonly string[]> = {
  neck: ['neck'],
  shoulder: ['shoulder'],
  chest: ['chest', 'bust'],
  waist: ['waist'],
  hip: ['hip'],
  sleeve: ['sleeve', 'arm'],
  inseam: ['inseam', 'leg'],
  thigh: ['thigh'],
  knee: ['knee'],
  ankle: ['ankle'],
  length: ['length', 'torso'],
};

/**
 * Which region a POM drives, in strict order of authority:
 *
 *   1. the MEASUREMENT's own `bodyRegion`   — chosen at creation (0058)
 *   2. the LIBRARY entry's `pomBodyRegion`  — the default it was created from
 *   3. a word in the POM's name             — LEGACY ONLY
 *
 * Step 3 is what this whole phase exists to stop depending on. It cannot
 * simply be deleted: rows written before 0058 carry no region of their own
 * and would silently stop driving anything, which is a regression on saved
 * work. So it stays, reachable only by a row that has neither explicit tag —
 * and no row created from now on is in that state, because the editor sends
 * a region with every measurement it creates.
 *
 * The ordering is the point. A measurement named "My Weird Measurement" and
 * tagged `chest` drives the chest; one named "Chest" and tagged `waist`
 * drives the waist. The name is no longer evidence.
 */
function regionFor(pom: SpecificationPom): BodyRegion | null {
  if (pom.bodyRegion !== null) return pom.bodyRegion;
  if (pom.pomBodyRegion !== null) return pom.pomBodyRegion;
  const name = (pom.pomName ?? '').toLowerCase();
  if (name === '') return null;
  for (const [region, words] of Object.entries(REGION_WORDS) as [SimulationRegion, readonly string[]][]) {
    if (words.some((w) => name.includes(w))) return region;
  }
  return null;
}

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
function simulationRegionFor(pom: SpecificationPom): SimulationRegion | null {
  return regionFor(pom);
}

/** Every region's ratio to MAN'S OWN baseline for that same region — see
 * this file's header comment for the full reasoning; unchanged. */
function regionRatio(baseline: Record<SimulationRegion, number>, region: SimulationRegion): number {
  return baseline[region] / BASELINES.man[region];
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;
const CIRCUMFERENCE_REGIONS: ReadonlySet<SimulationRegion> = new Set([
  'neck', 'chest', 'waist', 'hip', 'thigh', 'knee', 'ankle',
]);

/**
 * ══ CIRCUMFERENCE IS NOT WIDTH, AND IT IS NOT WIDTH-TIMES-A-CONSTANT EITHER ══
 *
 * A tape goes AROUND a body. What it reads is the perimeter of a cross-section
 * that has two axes: how wide the body is side-to-side, and how deep it is
 * front-to-back. A drawing that turns one measured circumference into one
 * number has already thrown away the distinction, and no amount of care
 * further down can put it back.
 *
 * That is what this used to do. `drawingScale` returned a single damped
 * scalar, and the side view multiplied it by a FIXED per-region depth ratio —
 * so a chest gaining 20cm grew exactly as much in profile as in front view,
 * proportionally. The profile was the front view at another aspect, which is
 * the one thing a profile must not be.
 *
 * ── THE MODEL ──
 *
 * Treat the section as an ellipse with half-width `a` and half-depth `b`.
 * For the modest eccentricities a torso actually has, its perimeter is very
 * nearly proportional to `a + b` (Ramanujan's approximation departs from this
 * by under 2% for the axis ratios in `SECTION_ASPECT` below, which is far
 * inside the honesty of the baselines themselves). So a measured circumference
 * ratio `r` is a constraint on the SUM:
 *
 *     a·ka + b·kb  =  (a + b)·r
 *
 * One equation, two unknowns — and the missing information is anatomical, not
 * mathematical. `GIRTH_SPLIT` supplies it: φ is the share of the CHANGE that
 * goes into depth rather than width. Solving,
 *
 *     kb = 1 + (r − 1)·φ·(a + b)/b
 *     ka = 1 + (r − 1)·(1 − φ)·(a + b)/a
 *
 * which satisfies the constraint exactly, and reduces to ka = kb = r when the
 * split matches the baseline proportions — i.e. a body that simply scales.
 *
 * ── WHY THE DAMPING EXPONENT IS GONE ──
 *
 * The old `** 0.72` existed because ALL of a girth change was being pushed
 * into one visible axis, which overstated the front view; the exponent pulled
 * it back by an amount nothing justified. With the change split across two
 * axes there is nothing to compensate for, and the numbers land in the same
 * region anyway: a 20% chest gain now widens the front view by 16% and deepens
 * the profile by 25%, where the old curve widened it by 14% and deepened it by
 * the same 14%. The difference is not the magnitude. It is that the profile
 * now says something the front view does not.
 */

/**
 * Baseline half-depth as a fraction of half-width, per region — the SHAPE of
 * each cross-section before any measurement moves it. Schematic constants, not
 * measured data: shoulders are far shallower front-to-back than side-to-side,
 * a ribcage is relatively deep, a thigh is nearly round.
 *
 * This used to be applied as a multiplier to a finished width. It is now an
 * INPUT to the split above — the `b` in `a + b` — which is the difference
 * between a profile that is derived from the front view and one that is
 * derived from the same measurement.
 */
const SECTION_ASPECT: Record<SimulationRegion, number> = {
  neck: 0.86, shoulder: 0.46, chest: 0.78, waist: 0.72, hip: 0.78,
  sleeve: 1, inseam: 1, thigh: 0.9, length: 1,
  // A knee is very slightly deeper than it is broad (patella to popliteal
  // fossa); an ankle more so, because the Achilles sits well behind the
  // joint while the malleoli pinch it narrow side to side.
  knee: 1, ankle: 1.05,
};

/**
 * φ — how much of a girth change lands in DEPTH rather than width.
 *
 * These are anatomy, stated as constants because this product has no measured
 * depth to derive them from, and saying so is better than hiding the guess
 * inside a curve. Each is the direction a body actually changes in:
 *
 *   waist 0.70 — abdominal change is overwhelmingly front-to-back. A waist
 *                that gains 15cm reads as a belly in profile and barely
 *                widens from the front, which is why a fitting needs the
 *                side view at all.
 *   chest 0.55 — ribcage and bust change in both axes, depth a little more.
 *   hip   0.42 — pelvic width is skeletal and gains sit laterally; hips
 *                broaden more than they deepen.
 *   neck  0.50 — near-round, so a change divides evenly.
 *   thigh 0.50 — near-round, same reasoning.
 *
 * A region that is not a girth never reaches this table: shoulder is a
 * point-to-point breadth and sleeve, inseam and length are lengths.
 */
const GIRTH_SPLIT: Record<SimulationRegion, number> = {
  neck: 0.5, chest: 0.55, waist: 0.7, hip: 0.42, thigh: 0.5,
  // Both near-round and both mostly bone, so a change divides evenly —
  // there is no soft tissue on either to favour one axis the way an abdomen
  // favours depth.
  knee: 0.5, ankle: 0.5,
  shoulder: 0.5, sleeve: 0.5, inseam: 0.5, length: 0.5,
};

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
const LEG_FALLOFF: readonly { region: SimulationRegion; from: SimulationRegion; share: number }[] = [
  { region: 'knee', from: 'thigh', share: 0.55 },
  { region: 'ankle', from: 'thigh', share: 0.15 },
];

/** Depth swings further than width by construction, so it gets its own, wider
 * band — narrow enough that a profile stays a body, wide enough that the
 * amplification the split exists to produce is actually visible. */
const MIN_DEPTH_SCALE = 0.55;
const MAX_DEPTH_SCALE = 1.85;

/** How a region's drawn section responds to its measurement: one factor for
 * the width the front view shows, one for the depth the profile shows. */
interface AxisScale { width: number; depth: number }

/**
 * Split one measured ratio across the two axes of a section.
 *
 * A NON-GIRTH region gets the ratio on both axes unchanged. A shoulder breadth
 * or an inseam is already a linear dimension — there is nothing to distribute,
 * and pretending otherwise would be the same category error in the other
 * direction.
 *
 * Both axes are clamped independently, and DEPTH is clamped harder. The split
 * deliberately amplifies depth (that is the point), so an extreme waist that
 * is merely wide in front can be several times deeper in profile, and past a
 * point that stops being a body. The clamp is a drawing limit and never
 * touches the number the table and the callout report.
 */
function axisScales(region: SimulationRegion, raw: number): AxisScale {
  const r = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
  if (!CIRCUMFERENCE_REGIONS.has(region)) return { width: r, depth: r };

  const a = 1;
  const b = SECTION_ASPECT[region];
  const phi = GIRTH_SPLIT[region];
  const sum = a + b;
  const width = 1 + (r - 1) * (1 - phi) * (sum / a);
  const depth = 1 + (r - 1) * phi * (sum / b);
  return {
    width: Math.min(MAX_SCALE, Math.max(MIN_SCALE, width)),
    depth: Math.min(MAX_DEPTH_SCALE, Math.max(MIN_DEPTH_SCALE, depth)),
  };
}


interface ScaleResult {
  /** Per region, how its section is drawn on each axis — see `axisScales`.
   * The front view reads `width`, the profile reads `depth`, and a girth
   * change moves them by DIFFERENT amounts on purpose. */
  scales: Record<SimulationRegion, AxisScale>;
  driven: Set<SimulationRegion>;
  actualCm: Partial<Record<SimulationRegion, number>>;
  /** Which POM to select if the user clicks this region's callout — the
   * FIRST pom driving it, when several average into one region. Purely
   * additive over the previous return shape; the arithmetic above it is
   * untouched. */
  firstPomId: Partial<Record<SimulationRegion, string>>;
  /** Regions whose real value sits outside [MIN_SCALE, MAX_SCALE] — shown
   * so the user knows a callout's LINE reflects a clamped drawing, never
   * hidden silently. The legend's and callout's NUMBER is never clamped. */
  clamped: Set<SimulationRegion>;
}

function computeScales(
  poms: SpecificationPom[], baseSizeLabel: string, baseline: Record<SimulationRegion, number>,
): ScaleResult {
  const sums: Partial<Record<SimulationRegion, { total: number; count: number; firstPomId: string }>> = {};
  for (const pom of poms) {
    const region = simulationRegionFor(pom);
    if (region === null) continue;
    const valueCm = pom.values[baseSizeLabel]?.valueCm ?? pom.baseValueCm;
    const entry = sums[region] ?? { total: 0, count: 0, firstPomId: pom.id };
    entry.total += valueCm;
    entry.count += 1;
    sums[region] = entry;
  }
  const scales = {} as Record<SimulationRegion, AxisScale>;
  const actualCm: Partial<Record<SimulationRegion, number>> = {};
  const driven = new Set<SimulationRegion>();
  const firstPomId: Partial<Record<SimulationRegion, string>> = {};
  const clamped = new Set<SimulationRegion>();
  const raws: Partial<Record<SimulationRegion, number>> = {};
  for (const region of Object.keys(baseline) as SimulationRegion[]) {
    const entry = sums[region];
    if (entry === undefined || entry.count === 0) {
      scales[region] = { width: 1, depth: 1 };
      continue;
    }
    driven.add(region);
    firstPomId[region] = entry.firstPomId;
    const avg = entry.total / entry.count;
    actualCm[region] = avg;
    const raw = avg / baseline[region];
    raws[region] = raw;
    const clampedRaw = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
    if (clampedRaw !== raw) clamped.add(region);
    scales[region] = axisScales(region, raw);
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
    scales[region] = axisScales(region, 1 + (source - 1) * share);
  }
  return { scales, driven, actualCm, firstPomId, clamped };
}

/* ── geometry: one shared layout consumed by both the silhouette and the
   on-figure callouts, so a label can never point at a stale coordinate ── */

const REGIONS_TOP_TO_BOTTOM: readonly SimulationRegion[] = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'inseam', 'thigh', 'knee', 'ankle', 'length',
];
/** Which side of the figure each region's callout column lives in — chosen
 * so every region on one side already sits at a different body height,
 * never so two callouts fight for the same row. */
const CALLOUT_SIDE: Record<SimulationRegion, 'left' | 'right'> = {
  neck: 'right', shoulder: 'right', chest: 'right', waist: 'right', hip: 'right',
  // `ankle` goes RIGHT rather than joining the other three leg measurements,
  // because the left column's anchors already run thigh → knee → inseam down
  // one leg and a fourth would land on top of the inseam's. The right column
  // has nothing below the hip, so the ankle has that whole span to itself.
  ankle: 'right',
  length: 'left', sleeve: 'left', thigh: 'left', knee: 'left', inseam: 'left',
};

/** Which regions belong to each optional Upper Body / Bottom section — used
 * only to DIM the other group's callouts and legend rows when a section is
 * active (never to hide or disable them; see the panel's own comment).
 * `length` is deliberately in neither set: a garment's "length" measurement
 * is genuinely ambiguous between a jacket's body length and a trouser's
 * length, and guessing one convention over the other would be exactly the
 * kind of unverified industry-convention guess CLAUDE.md says not to make. */
const UPPER_REGIONS: ReadonlySet<SimulationRegion> = new Set(['neck', 'shoulder', 'chest', 'waist', 'sleeve']);
const BOTTOM_REGIONS: ReadonlySet<SimulationRegion> = new Set(['hip', 'inseam', 'thigh', 'knee', 'ankle']);

/**
 * Every coordinate the figure is drawn from. One layout, consumed by the
 * silhouette, the on-figure callouts and the selection band alike, so a
 * label or a band can never point at a coordinate the body is not at.
 */
interface Figure {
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
interface BuildProportions {
  headRx: number;
  shoulderSlope: number;
  waistShaping: number;
  torsoLen: number;
  legLen: number;
  limbTaper: number;
}

const PROPORTIONS: Record<SimulationBodyKind, BuildProportions> = {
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
const SHAPING: Record<SimulationBodyKind, number> =
  Object.fromEntries(
    (Object.keys(PROPORTIONS) as SimulationBodyKind[]).map((k) => [k, PROPORTIONS[k].waistShaping]),
  ) as Record<SimulationBodyKind, number>;

function buildFigure(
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
interface Joint { x: number; y: number; hw: number }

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
function taperedLimb(joints: Joint[], round: 'cap' | 'flat'): string {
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

/**
 * THE SELECTED REGION, DRAWN AS THE MEASUREMENT IT IS.
 *
 * Chest, waist, hip and shoulder all share ONE torso path, so stroking that
 * path says "the torso" and not which of the four is meant — it was doing
 * exactly that for chest. A girth is drawn as an elliptical measuring plane
 * around the body at that height; a span/length is drawn as a ruled measure.
 * It is the convention a tailoring diagram already uses, and it never
 * touches a shared shape.
 */
function MeasurementBand({ region, f }: { region: SimulationRegion; f: Figure }): React.ReactElement | null {
  const { cx } = f;

  /** Girths: an elliptical plane at one height, given as half-width. */
  const across: Partial<Record<SimulationRegion, { y: number; half: number; centre: number }>> = {
    neck: { y: f.neckTop + f.neckH * 0.55, half: f.neckBaseW / 2, centre: cx },
    shoulder: { y: f.shoulderY, half: f.shoulderW / 2, centre: cx },
    chest: { y: f.chestY, half: f.chestW / 2, centre: cx },
    waist: { y: f.waistY, half: f.waistW / 2, centre: cx },
    hip: { y: f.hipY, half: f.hipW / 2, centre: cx },
    thigh: { y: f.anchor.thigh.y, half: f.thighW / 2, centre: f.legCx },
    knee: { y: f.kneeY, half: f.kneeW / 2, centre: f.legCx },
    ankle: { y: f.ankleY, half: f.ankleW / 2, centre: f.legCx },
  };
  /** Lengths: a vertical span down one line. */
  const along: Partial<Record<SimulationRegion, { x: number; y1: number; y2: number }>> = {
    sleeve: { x: f.armElbowX + f.elbowW / 2 + 4, y1: f.shoulderY, y2: f.wristY },
    inseam: { x: f.legCx, y1: f.legTopY, y2: f.ankleY },
    length: { x: cx + f.hipW / 2 + 6, y1: f.shoulderY, y2: f.hipY },
  };

  const girth = across[region];
  if (girth !== undefined) {
    const x1 = girth.centre - girth.half;
    const x2 = girth.centre + girth.half;
    const ringRy = Math.max(3.2, girth.half * (region === 'shoulder' ? 0.08 : 0.16));
    return (
      <g className="bodysim__band" data-testid={`bodysim-band-${region}`} data-band="ring">
        <ellipse cx={girth.centre} cy={girth.y} rx={girth.half} ry={ringRy} className="bodysim__band-ring" />
        <line x1={x1} y1={girth.y} x2={x2} y2={girth.y} className="bodysim__band-rule" />
        <line x1={x1} y1={girth.y - 3.5} x2={x1} y2={girth.y + 3.5} className="bodysim__band-tick" />
        <line x1={x2} y1={girth.y - 3.5} x2={x2} y2={girth.y + 3.5} className="bodysim__band-tick" />
      </g>
    );
  }

  const span = along[region];
  if (span === undefined) return null;
  return (
    <g className="bodysim__band" data-testid={`bodysim-band-${region}`} data-band="along">
      <line x1={span.x} y1={span.y1} x2={span.x} y2={span.y2} className="bodysim__band-rule" />
      <line x1={span.x - 3.5} y1={span.y1} x2={span.x + 3.5} y2={span.y1} className="bodysim__band-tick" />
      <line x1={span.x - 3.5} y1={span.y2} x2={span.x + 3.5} y2={span.y2} className="bodysim__band-tick" />
    </g>
  );
}

/**
 * Quiet circumference guides for every measured girth. These are deliberately
 * separate from MeasurementBand: the selected region still owns the precise
 * rule and ticks, while the remaining rings provide the visual connection
 * between a circumference value and the surface it controls.
 */
function CircumferenceGuides({
  driven, f,
}: {
  driven: Set<SimulationRegion>;
  f: Figure;
}): React.ReactElement {
  const rings: Partial<Record<SimulationRegion, { cx: number; cy: number; rx: number; ry: number }>> = {
    neck: {
      cx: f.cx, cy: f.neckTop + f.neckH * 0.55,
      rx: f.neckBaseW / 2, ry: Math.max(2.2, f.neckBaseW * 0.1),
    },
    chest: {
      cx: f.cx, cy: f.chestY,
      rx: f.chestW / 2, ry: Math.max(3.2, f.chestW * 0.07),
    },
    waist: {
      cx: f.cx, cy: f.waistY,
      rx: f.waistW / 2, ry: Math.max(2.8, f.waistW * 0.07),
    },
    hip: {
      cx: f.cx, cy: f.hipY,
      rx: f.hipW / 2, ry: Math.max(3.2, f.hipW * 0.07),
    },
    thigh: {
      cx: f.legCx, cy: f.anchor.thigh.y,
      rx: f.thighW / 2, ry: Math.max(2.4, f.thighW * 0.13),
    },
    knee: {
      cx: f.legCx, cy: f.kneeY,
      rx: f.kneeW / 2, ry: Math.max(2, f.kneeW * 0.15),
    },
    ankle: {
      cx: f.legCx, cy: f.ankleY,
      rx: f.ankleW / 2, ry: Math.max(1.6, f.ankleW * 0.18),
    },
  };

  return (
    <g className="bodysim__circumference-guides" aria-hidden="true">
      {(['neck', 'chest', 'waist', 'hip', 'thigh', 'knee', 'ankle'] as const).map((region) => {
        const ring = rings[region];
        if (!driven.has(region) || ring === undefined) return null;
        return (
          <ellipse
            key={region}
            data-testid={`bodysim-guide-${region}`}
            data-region={region}
            cx={ring.cx}
            cy={ring.cy}
            rx={ring.rx}
            ry={ring.ry}
            className="bodysim__circumference-guide"
          />
        );
      })}
    </g>
  );
}

function Silhouette({
  view, scales, ratios, driven, selectedRegion, kind,
}: {
  view: 'front' | 'side'; scales: Record<SimulationRegion, AxisScale>; ratios: Record<SimulationRegion, number>;
  driven: Set<SimulationRegion>;
  selectedRegion: SimulationRegion | null;
  kind: SimulationBodyKind;
}): React.ReactElement {
  const gradientId = useId();
  const shadowId = useId();
  const f = buildFigure(scales, ratios, view, kind);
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
  function edge(pts: { x: number; y: number }[], tension = 0.45): string {
    return pts.slice(1).map((to, i) => {
      const from = pts[i];
      if (from === undefined) return '';
      const dy = (to.y - from.y) * tension;
      return `C ${from.x} ${from.y + dy}, ${to.x} ${to.y - dy}, ${to.x} ${to.y}`;
    }).join(' ');
  }

  /**
   * How sharply the torso curves — an ART constant per kind, never a width.
   * A woman's waist indents further and her hip flares more; a child stays
   * closer to a soft tube with no adult waist shaping. Widths remain purely
   * `scales`-driven, so a measured value still sets the actual dimension.
   */
  const shaping = SHAPING[kind];
  const waistPull = (f.chestW / 2 - f.waistW / 2) * 0.18 * shaping;
  const hipFlare = (f.hipW / 2 - f.waistW / 2) * 0.12 * shaping;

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
  const blend = (parts: [number, number][]): number =>
    parts.reduce((sum, [halfWidth, weight]) => sum + halfWidth * weight, 0);

  const underarmY = f.shoulderY + (f.chestY - f.shoulderY) * 0.62;
  // Just under the arm: mostly chest, with the deltoid still carrying some of
  // it. A shoulder change therefore reaches a little way down the ribcage
  // instead of stopping dead at the armhole.
  const underarmHalfW = blend([[f.chestW / 2, 0.78], [f.shoulderW / 2, 0.22]]);
  // Lower ribs: the chest's influence fading as the waist's takes over.
  const lowerRibY = f.chestY + (f.waistY - f.chestY) * 0.55;
  const lowerRibHalfW = blend([[f.chestW / 2, 0.42], [f.waistW / 2, 0.58]]);
  const abdomenY = f.waistY + (f.hipY - f.waistY) * 0.48;
  const abdomenHalfW = blend([[f.waistW / 2, 0.58], [f.hipW / 2, 0.42]]);
  /**
   * The torso's own half-width at ANY height between waist and hip, from the
   * three points the silhouette is drawn through.
   *
   * A garment cut on this can never escape the body, at any height, for any
   * measurements — which is what a single blend written for one fixed height
   * could not promise. The waistband was cut from the 0.58-weighted blend and
   * then moved UP to 0.24, where the body is far closer to the waist, so it
   * stood proud of the silhouette on both sides. Asking for the width at the
   * height you are actually drawing at is the fix, and it is one function
   * rather than a constant per band.
   */
  const torsoHalfAt = (t: number): number => {
    const waistHalf = f.waistW / 2 - waistPull;
    const hipHalf = f.hipW / 2 + hipFlare;
    return t <= 0.48
      ? waistHalf + (abdomenHalfW - waistHalf) * (t / 0.48)
      : abdomenHalfW + (hipHalf - abdomenHalfW) * ((t - 0.48) / 0.52);
  };

  /**
   * The torso, from the deltoid down to where the pelvis closes.
   *
   * The shoulder line is NOT part of this list. A trapezius leaves the neck
   * almost horizontally and turns down at the deltoid, so it needs a
   * horizontal tangent at one end and a vertical one at the other; feeding
   * it through `edge`, which holds both ends vertical, produced a small S
   * and a squared-off corner where a shoulder slope should be.
   */
  const neckX = cx + f.neckBaseW / 2;
  const deltoidX = cx + f.shoulderW / 2;
  const torsoRight = [
    { x: deltoidX, y: f.shoulderY + 3 },
    { x: cx + underarmHalfW, y: underarmY },
    { x: cx + f.chestW / 2, y: f.chestY },
    { x: cx + lowerRibHalfW, y: lowerRibY },
    { x: cx + f.waistW / 2 - waistPull, y: f.waistY },
    { x: cx + abdomenHalfW, y: abdomenY },
    { x: cx + f.hipW / 2 + hipFlare, y: f.hipY },
    // The pelvis ends exactly where the leg's own outer edge is, so the
    // torso and the thigh share a silhouette instead of stepping past each
    // other — the step is what made this read as a tunic over trousers.
    { x: f.legCx + f.thighW / 2, y: f.legTopY - 5 },
  ];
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
  const seg = (depth: number, backShare: number): { back: number; front: number } => ({
    back: cx - depth * backShare,
    front: cx + depth * (1 - backShare),
  });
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

  const fillUrl = `url(#${gradientId})`;

  /**
   * THE GARMENT IS CUT ON THE BODY IT IS SHOWN OVER — §20.
   *
   * In profile it now follows the same back and front edges the torso is
   * drawn from, inset by a small ease, rather than its own set of fractions
   * of the width. So a waist that deepens carries the garment's front with
   * it, and the fit reads as a fit rather than as two shapes that happen to
   * be near each other. `EASE` is a drawing inset, not a claimed allowance.
   */
  const EASE = 1.4;
  const fittedTopD = profile ? [
    `M ${chestSeg.back + EASE} ${f.shoulderY + 4}`,
    `C ${chestSeg.back + EASE} ${f.chestY - 2}, ${waistSeg.back + EASE} ${f.waistY - 8}, ${waistSeg.back + EASE} ${f.waistY + 4}`,
    `C ${cx} ${f.waistY + 8}, ${waistSeg.front - EASE} ${f.waistY + 6}, ${waistSeg.front - EASE} ${f.waistY + 2}`,
    `C ${chestSeg.front - EASE} ${f.chestY + 2}, ${chestSeg.front - EASE} ${f.chestY - 6}, ${shoulderSeg.front - EASE} ${f.shoulderY + 8}`,
    `C ${cx + 2} ${f.shoulderY + 3}, ${cx - 2} ${f.shoulderY + 2}, ${chestSeg.back + EASE} ${f.shoulderY + 4}`,
    'Z',
  ].join(' ') : (() => {
    /**
     * IN FRONT VIEW THE TOP IS CUT ON THE TORSO'S OWN EDGE.
     *
     * It ran on its own fractions before — `chestW * 0.48`, `waistW * 0.46` —
     * which is a second description of a shape that already exists, and the
     * two drifted apart at the underarm and the waist. It now walks the same
     * blended half-widths the silhouette does, inset by the ease, so the
     * garment sits ON the body at every height including the ones between
     * landmarks.
     */
    const at = (halfW: number): number => Math.max(2, halfW - EASE);
    const rightSeam = [
      { x: cx + at(f.shoulderW / 2 - 4), y: f.shoulderY + 6 },
      { x: cx + at(underarmHalfW), y: underarmY },
      { x: cx + at(f.chestW / 2), y: f.chestY },
      { x: cx + at(lowerRibHalfW), y: lowerRibY },
      { x: cx + at(f.waistW / 2 - waistPull), y: f.waistY + 4 },
    ];
    // Same points, mirrored, still running shoulder -> waist.
    const leftSeam = rightSeam.map((pt) => ({ x: cx - (pt.x - cx), y: pt.y }));
    const leftShoulder = leftSeam[0];
    const leftHem = leftSeam[leftSeam.length - 1];
    const rightShoulder = rightSeam[0];
    if (leftShoulder === undefined || leftHem === undefined || rightShoulder === undefined) return '';
    return [
      `M ${leftShoulder.x} ${leftShoulder.y}`,
      edge(leftSeam),                                   // down the left side
      // The hem: level at the seams, riding a little higher at the centre.
      `C ${cx - f.waistW * 0.2} ${f.waistY + 8}, ${cx + f.waistW * 0.2} ${f.waistY + 8}, `
        + `${rightSeam[rightSeam.length - 1]!.x} ${rightSeam[rightSeam.length - 1]!.y}`,
      edge([...rightSeam].reverse()),                   // back up the right side
      // The neckline, dipping between the shoulders.
      `C ${cx + f.neckBaseW * 0.5} ${f.shoulderY + 2}, ${cx - f.neckBaseW * 0.5} ${f.shoulderY + 2}, `
        + `${leftShoulder.x} ${leftShoulder.y}`,
      'Z',
    ].join(' ');
  })();

  /**
   * ── THE LEGGINGS FOLLOW THE LEGS, BECAUSE THEY ARE BUILT FROM THEM ──
   *
   * This was one path that began at the LEFT hip and then traced the RIGHT
   * leg — `legCx` is the right leg's centre, and the left half was never
   * drawn. The result was a diagonal wedge across the pelvis in every front
   * view, and it had been there long enough to look deliberate.
   *
   * It is now what it depicts: a yoke over the pelvis, and one tube per leg
   * built from the SAME joints as the leg beneath it (`taperedLimb`, the same
   * call the body makes) with a small ease added. A garment cannot drift off
   * the limb it is on, because it is not describing the limb a second time.
   */
  const legWrapD = (side: 1 | -1): string => {
    const x = cx + side * (f.legCx - cx);
    return taperedLimb([
      { x, y: f.legTopY - 4, hw: f.thighW / 2 + EASE },
      { x, y: f.midThighY, hw: f.midThighW / 2 + EASE * 0.9 },
      { x, y: f.kneeY, hw: f.kneeW / 2 + EASE * 0.8 },
      { x, y: f.calfY, hw: f.calfW / 2 + EASE * 0.8 },
      { x, y: f.ankleY - 2, hw: f.ankleW / 2 + EASE * 0.6 },
    ], 'flat');
  };

  /**
   * ── THE YOKE IS CUT ON THE TORSO'S OWN EDGE — §27 ──
   *
   * It used to be built from its own corners: a shape whose top two sat at the
   * HIP's full width but four units ABOVE the hip line, where the body is
   * still on its way in from the waist and is narrower. So both corners stuck
   * out past the silhouette, and the straight line between them cut a hard
   * horizontal bar across the pelvis — it read as shorts pulled on over the
   * body rather than as a garment on it.
   *
   * It now walks the SAME points the torso walks — the abdomen blend, the hip
   * with its flare, the pelvis close — inset by the ease and run through the
   * same `edge` curve. A garment cut on the body's own outline cannot escape
   * it, whatever the measurements do, which is a property the old version had
   * no way to guarantee.
   */
  // High enough to meet the top's hem (which sits at `waistY + 4..8`), so the
  // two garments overlap the way a tucked-in shirt does rather than leaving a
  // band of bare body between them.
  const YOKE_TOP_T = 0.24;
  const yokeTopY = f.waistY + (f.hipY - f.waistY) * YOKE_TOP_T;
  /**
   * Hoisted out of the front-view branch so the metrics blob can report it
   * BESIDE the body's own half-width at the same height. That pair is the only
   * way a test can catch the defect this replaced — a band cut to the body's
   * width at one height and then drawn at another — because both numbers on
   * their own look entirely reasonable.
   */
  const yokeBandHalf = torsoHalfAt(YOKE_TOP_T) - EASE;
  const hipYokeD = profile ? [
    `M ${waistSeg.back + EASE} ${yokeTopY}`,
    edge([
      { x: waistSeg.back + EASE, y: yokeTopY },
      { x: hipSeg.back + EASE, y: f.hipY },
      { x: cx - f.thighW * 0.34, y: f.legTopY + 4 },
    ]),
    `C ${cx - f.thighW * 0.2} ${f.legTopY + 8}, ${cx + f.thighW * 0.3} ${f.legTopY + 8}, `
      + `${cx + f.thighW * 0.44} ${f.legTopY + 4}`,
    edge([
      { x: cx + f.thighW * 0.44, y: f.legTopY + 4 },
      { x: hipSeg.front - EASE, y: f.hipY },
      { x: waistSeg.front - EASE, y: yokeTopY },
    ]),
    `L ${waistSeg.back + EASE} ${yokeTopY}`,
    'Z',
  ].join(' ') : (() => {
    // The half-width at the waistband's own height, from the same blend the
    // silhouette uses — so the band sits ON the body at a height that lies
    // between two measured landmarks rather than at either.
    const bandHalf = yokeBandHalf;
    const right = [
      { x: cx + bandHalf, y: yokeTopY },
      { x: cx + f.hipW / 2 + hipFlare - EASE, y: f.hipY },
      { x: outerX - EASE * 0.7, y: f.legTopY - 4 },
    ];
    const left = right.map((pt) => ({ x: cx - (pt.x - cx), y: pt.y }));
    return [
      `M ${left[0]!.x} ${left[0]!.y}`,
      edge(left),
      // The same inverted V the torso closes on, a touch lower so the two
      // share the crotch instead of one cutting across the other.
      `C ${cx - f.thighW * 0.36} ${crotchY + 2}, ${cx - f.thighW * 0.24} ${crotchY + 3}, ${cx} ${crotchY + 3}`,
      `C ${cx + f.thighW * 0.24} ${crotchY + 3}, ${cx + f.thighW * 0.36} ${crotchY + 2}, `
        + `${right[2]!.x} ${right[2]!.y}`,
      edge([...right].reverse()),
      // A waistband that follows the body round rather than cutting straight
      // across it.
      `C ${cx + bandHalf * 0.4} ${yokeTopY - 2.4}, ${cx - bandHalf * 0.4} ${yokeTopY - 2.4}, `
        + `${left[0]!.x} ${left[0]!.y}`,
      'Z',
    ].join(' ');
  })();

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

  const leg = (side: 1 | -1): React.ReactElement => {
    const x = cx + side * (f.legCx - cx);
    return (
      <g key={`leg${side}`}>
        {/* Five joints: hip, mid-thigh, knee, calf, ankle. The knee is the
            narrow point BETWEEN two bellies rather than a shape of its own —
            §3 asks for a transition, not a hinge — and the calf is wider than
            the knee above it, which is what stops the lower leg being the
            cylinder §26 rules out. */}
        <path
          d={taperedLimb([
            { x, y: f.legTopY - 8, hw: f.thighW / 2 },
            { x, y: f.midThighY, hw: f.midThighW / 2 },
            { x, y: f.kneeY, hw: f.kneeW / 2 },
            { x, y: f.calfY, hw: f.calfW / 2 },
            { x, y: f.ankleY, hw: f.ankleW / 2 },
          ], 'flat')}
          style={{ fill: fillUrl }} className="bodysim__leg"
        />
        <path d={footD(x, side)} style={{ fill: fillUrl }} className="bodysim__foot" />
      </g>
    );
  };

  /**
   * `layer` exists only to keep the KEY unique. In profile the arm is rendered
   * from a different slot in the children list (over the torso rather than
   * under it), and two slots that could both mint `arm1` is precisely the
   * collision that once reconciled an arm against a leg and left stale arms in
   * the DOM — see the keying note in the render below.
   */
  const arm = (side: 1 | -1, layer: 'under' | 'over' = 'under'): React.ReactElement => {
    const sx = cx + side * (f.armShoulderX - cx);
    const ex = cx + side * (f.armElbowX - cx);
    const wx = cx + side * (f.armWristX - cx);
    const at = (from: number, to: number, t: number): number => from + (to - from) * t;
    return (
      <g key={`arm-${layer}-${side}`}>
        {/* Five joints: shoulder, biceps, elbow, forearm, wrist. The two
            bellies are what make the elbow read as a joint — see `bicepsW`
            and `forearmW` in buildFigure. */}
        <path
          d={taperedLimb([
            { x: sx, y: f.shoulderY + 1, hw: f.upperArmW / 2 },
            { x: at(sx, ex, 0.32), y: f.bicepsY, hw: f.bicepsW / 2 },
            { x: ex, y: f.elbowY, hw: f.elbowW / 2 },
            { x: at(ex, wx, 0.3), y: f.forearmY, hw: f.forearmW / 2 },
            { x: wx, y: f.wristY, hw: f.wristW / 2 },
          ], 'flat')}
          style={{ fill: fillUrl }} className="bodysim__arm"
        />
        {/* A hand: a palm that is WIDER than the wrist it hangs off, then
            fingers tapering closed. Three joints gave a wedge narrowing from
            the wrist down, which is the mannequin paddle §7 asks to be rid
            of — a real hand's widest point is across the knuckles. */}
        <path
          d={taperedLimb([
            { x: wx, y: f.wristY - 1, hw: f.wristW / 2 },
            { x: wx, y: f.wristY + f.wristW * 0.55, hw: f.wristW * 0.66 },
            { x: wx, y: f.wristY + f.wristW * 1.5, hw: f.wristW * 0.56 },
            { x: wx, y: f.wristY + f.wristW * 2.2, hw: f.wristW * 0.3 },
          ], 'cap')}
          style={{ fill: fillUrl }} className="bodysim__hand"
        />
        {/* The thumb, on the side facing the body — an indication, not a
            digit. It is what stops the hand reading as a mitten, and it is
            the only asymmetry either hand has. */}
        <path
          d={`M ${wx - side * f.wristW * 0.44} ${f.wristY + f.wristW * 0.3}
              Q ${wx - side * f.wristW * 0.92} ${f.wristY + f.wristW * 0.72},
                ${wx - side * f.wristW * 0.7} ${f.wristY + f.wristW * 1.32}
              Q ${wx - side * f.wristW * 0.36} ${f.wristY + f.wristW * 1.06},
                ${wx - side * f.wristW * 0.34} ${f.wristY + f.wristW * 0.5} Z`}
          style={{ fill: fillUrl }} className="bodysim__hand"
        />
      </g>
    );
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

  return (
    <svg
      viewBox="0 0 200 250" className="bodysim__figure" role="img"
      aria-label={`Schematic ${view}-view body silhouette`}
      data-testid="bodysim-figure"
      // The exact numbers this figure was drawn from — real computed
      // geometry, not a test fixture. Reading this beats parsing a Bezier
      // `d` string or a rotated shape's bounding box, both of which are
      // implementation detail a redraw could reasonably change without the
      // underlying measurement mapping changing at all.
      data-metrics={JSON.stringify({
        shoulderW: f.shoulderW, chestW: f.chestW, waistW: f.waistW, hipW: f.hipW,
        neckBaseW: f.neckBaseW, headRX: f.headRX, thighW: f.thighW,
        calfW: f.calfW, footLen: f.footLen, footW: f.footW,
        shoulderY: f.shoulderY, elbowY: f.elbowY, wristY: f.wristY,
        legTopY: f.legTopY, kneeY: f.kneeY, ankleY: f.ankleY,
        armShoulderX: f.armShoulderX, armElbowX: f.armElbowX, armWristX: f.armWristX,
        upperArmW: f.upperArmW, elbowW: f.elbowW, wristW: f.wristW,
        // ── EVERY JOINT, SO A CONTINUITY CHECK NEED NOT PARSE A PATH ──
        // §39 wants proof that neck meets shoulder, knee meets calf, foot
        // meets ankle. Those are all statements about two numbers, and a test
        // that reads them is asserting the geometry rather than the rendering.
        kneeW: f.kneeW, ankleW: f.ankleW, midThighW: f.midThighW,
        neckTopW: f.neckTopW, neckMidW: f.neckMidW,
        bicepsW: f.bicepsW, forearmW: f.forearmW,
        neckTop: f.neckTop, neckH: f.neckH, headRY: f.headRY,
        midThighY: f.midThighY, calfY: f.calfY, footY: f.footY,
        bicepsY: f.bicepsY, forearmY: f.forearmY, handTipY: f.handTipY,
        legCx: f.legCx, cx: f.cx,
        // The waistband's half-width, and the body's at the SAME height.
        // Front view only: the profile yoke is asymmetric (a back and a front
        // share, not a half-width) and is inset from `waistSeg`/`hipSeg`
        // directly, so comparing it against this would compare two different
        // quantities and pass for the wrong reason.
        yokeBandHalf, torsoHalfAtBand: torsoHalfAt(YOKE_TOP_T),
        // The axis this view does NOT show. Reported so a test can prove that
        // a girth change moves width and depth by DIFFERENT amounts without
        // having to render both views and correlate two renders — which would
        // be comparing two things that could both be wrong the same way.
        chestD: f.chestD, waistD: f.waistD, hipD: f.hipD, neckD: f.neckD,
        waistY: f.waistY, chestY: f.chestY, hipY: f.hipY, headCy: f.headCy,
      })}
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--surface)" />
          <stop offset="45%" stopColor="var(--inset)" />
          <stop offset="100%" stopColor="var(--rule-strong)" />
        </linearGradient>
        <linearGradient id={`${gradientId}-side-shade`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--ink-muted)" stopOpacity="0" />
          <stop offset="60%" stopColor="var(--ink-muted)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--ink-muted)" stopOpacity=".26" />
        </linearGradient>
        <radialGradient id={`${gradientId}-shine`} cx="32%" cy="26%" r="60%">
          <stop offset="0%" stopColor="var(--surface)" stopOpacity=".95" />
          <stop offset="100%" stopColor="var(--surface)" stopOpacity="0" />
        </radialGradient>
        <filter id={shadowId} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" floodColor="#20160c" floodOpacity=".28" />
        </filter>
      </defs>

      <ellipse
        cx={cx} cy={f.footY + 5} rx={26 * ((ratios.hip + ratios.shoulder) / 2)} ry={3.5}
        className="bodysim__ground"
      />

      <g filter={`url(#${shadowId})`}>
        {/* Far limbs first, so the near ones and the torso overlap them —
            that overlap is the whole reason the figure reads as solid. */}
        {/* Arms are drawn BEHIND the torso, both of them. An arm hanging at
            the side overlaps the body only at the shoulder, and that is
            exactly where its own outline should disappear — drawn on top,
            the limb's flat upper edge cut a visible seam across the
            deltoid. */}
        {/* THE KEYS ARE UNIQUE ACROSS ALL FOUR LIMBS, not just within a
            pair. `key={side}` gave the left arm and the left leg the same
            key; React keys siblings against one map, so with the far limbs
            becoming null in profile it reconciled an arm against a leg and
            LEFT THE OLD ARM IN THE DOM. Arms accumulated on every view
            toggle — 2, 3, 5, 6 — while legs stayed correct, which is what
            made it look like a drawing bug rather than a keying one. */}
        {profile ? null : arm(-1)}
        {profile ? null : arm(1)}
        {profile ? null : leg(-1)}
        <path d={neckD} style={{ fill: fillUrl }} className={`bodysim__neck${selectedRegion === 'neck' ? ' is-selected' : ''}`} />
        {leg(1)}
        {/* Chest, waist, hip and shoulder share this ONE torso path, so it is
            never stroked for a selection — outlining the whole shape says
            "the torso", not which of the four is meant. `MeasurementBand`
            draws the selected region at its own coordinates instead. */}
        <path d={torsoD} style={{ fill: fillUrl }} className="bodysim__torso" />
        <path d={torsoD} fill={`url(#${gradientId}-side-shade)`} className="bodysim__torso-shade" />
        <path d={fittedTopD} className="bodysim__fitted-top" />
        {/* Yoke first, then one wrap per leg — in profile the far leg is
            behind the near one, so only one is drawn there, exactly as the
            body itself does. */}
        <path d={hipYokeD} className="bodysim__leggings" />
        {(profile ? [1] : [1, -1] as const).map((side) => (
          <path key={`wrap${side}`} d={legWrapD(side as 1 | -1)} className="bodysim__leggings" />
        ))}
        {/* THE PROFILE ARM IS THE NEAR ONE, so it is drawn OVER the torso and
            over what the torso is wearing. Underneath it would be invisible
            for its whole length — which is what "beside the body" means from
            this angle — and pushing it clear of the chest to make it visible
            is the defect this replaced. */}
        {profile ? arm(1, 'over') : null}
        <ellipse
          cx={cx - f.chestW / 7} cy={f.chestY + (f.hipY - f.shoulderY) * 0.14}
          rx={f.chestW * 0.2} ry={(f.hipY - f.shoulderY) * 0.15}
          className="bodysim__torso-shine" fill={`url(#${gradientId}-shine)`}
        />
        <path d={headD} style={{ fill: fillUrl }} className="bodysim__head" />
        {!profile ? (
          <g className="bodysim__face-detail">
            <path d={`M ${cx - f.headRX * 0.43} ${f.headCy + f.headRY * 0.05} Q ${cx - f.headRX * 0.22} ${f.headCy - f.headRY * 0.04}, ${cx - f.headRX * 0.05} ${f.headCy + f.headRY * 0.05}`} />
            <path d={`M ${cx + f.headRX * 0.05} ${f.headCy + f.headRY * 0.05} Q ${cx + f.headRX * 0.22} ${f.headCy - f.headRY * 0.04}, ${cx + f.headRX * 0.43} ${f.headCy + f.headRY * 0.05}`} />
            <path d={`M ${cx} ${f.headCy + f.headRY * 0.08} Q ${cx - f.headRX * 0.07} ${f.headCy + f.headRY * 0.34}, ${cx + f.headRX * 0.06} ${f.headCy + f.headRY * 0.38}`} />
            <path d={`M ${cx - f.headRX * 0.22} ${f.headCy + f.headRY * 0.58} Q ${cx} ${f.headCy + f.headRY * 0.68}, ${cx + f.headRX * 0.22} ${f.headCy + f.headRY * 0.58}`} />
          </g>
        ) : null}
        <ellipse
          cx={cx - f.headRX * 0.28} cy={f.headCy - f.headRY * 0.34}
          rx={f.headRX * 0.34} ry={f.headRY * 0.28}
          className="bodysim__head-shine" fill={`url(#${gradientId}-shine)`}
        />
        <path
          d={profile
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
               C ${cx - f.headRX * 0.90} ${f.headCy - f.headRY * 0.86}, ${cx + f.headRX * 0.90} ${f.headCy - f.headRY * 0.86}, ${cx + f.headRX * 0.88} ${f.headCy - f.headRY * 0.12}`}
          className="bodysim__hairline"
        />
        <g className="bodysim__anatomy-detail">
          <path
            d={profile
              ? `M ${cx - f.shoulderW * 0.08} ${f.shoulderY + 7} Q ${cx + f.chestW * 0.12} ${f.shoulderY + 11}, ${cx + f.chestW * 0.28} ${f.shoulderY + 8}`
              : `M ${cx - f.shoulderW * 0.31} ${f.shoulderY + 8} Q ${cx - f.shoulderW * 0.12} ${f.shoulderY + 13}, ${cx} ${f.shoulderY + 10} Q ${cx + f.shoulderW * 0.12} ${f.shoulderY + 13}, ${cx + f.shoulderW * 0.31} ${f.shoulderY + 8}`}
          />
          <path d={`M ${cx - f.waistW * 0.38} ${f.waistY + 3} Q ${cx} ${f.waistY + 7}, ${cx + f.waistW * 0.38} ${f.waistY + 3}`} />
          <path d={`M ${cx - f.hipW * 0.4} ${f.hipY + 2} Q ${cx} ${f.hipY + 7}, ${cx + f.hipW * 0.4} ${f.hipY + 2}`} />
          {/* A knee crease per drawn leg — a hairline at the joint, which is
              what says "knee" without drawing the circular hinge §3 rules out.
              It is cut from the SAME kneeW the silhouette is, so it can never
              be wider than the leg it sits on. */}
          {(profile ? [1] : [1, -1] as const).map((side) => {
            const lx = cx + (side as 1 | -1) * (f.legCx - cx);
            return (
              <path
                key={`knee${side}`}
                d={`M ${lx - f.kneeW * 0.3} ${f.kneeY - 1} Q ${lx} ${f.kneeY + 2.4}, ${lx + f.kneeW * 0.3} ${f.kneeY - 1}`}
              />
            );
          })}
        </g>
      </g>
      <CircumferenceGuides driven={driven} f={f} />
      {selectedRegion !== null ? <MeasurementBand region={selectedRegion} f={f} /> : null}
    </svg>
  );
}

const REGION_LABEL: Record<SimulationRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', waist: 'Waist', hip: 'Hip',
  sleeve: 'Sleeve', inseam: 'Inseam', thigh: 'Thigh', knee: 'Knee', ankle: 'Ankle',
  length: 'Length',
};

/**
 * On-figure callouts — one dashed leader line and label per DRIVEN region,
 * reading `buildFigure()`'s own anchor points so a label can never point
 * somewhere the body edge actually isn't. Each side's rows stack from a
 * fixed top position in `CALLOUT_SIDE` order, so however many (or few)
 * regions are driven, nothing ever overlaps.
 */
function RegionAnnotations({
  view, scales, ratios, driven, actualCm, clamped, unit, selectedRegion, onSelectRegion, section, kind,
}: {
  view: 'front' | 'side';
  scales: Record<SimulationRegion, AxisScale>;
  ratios: Record<SimulationRegion, number>;
  driven: Set<SimulationRegion>;
  actualCm: Partial<Record<SimulationRegion, number>>;
  clamped: Set<SimulationRegion>;
  unit: MeasurementUnit;
  selectedRegion: SimulationRegion | null;
  onSelectRegion: ((region: SimulationRegion) => void) | undefined;
  /** Which optional section is active, if any — only ever DIMS the other
   * group's callouts, never hides or disables a measurement that exists. */
  section: SpecificationSection | null;
  /** Same layout inputs the silhouette uses, so a leader line can only ever
   * end where the body edge actually is. */
  kind: SimulationBodyKind;
}): React.ReactElement {
  const f = buildFigure(scales, ratios, view, kind);
  const rowH = 24;
  const leftLabelX = 6;
  const rightLabelX = 194;
  const leftLeaderStartX = 52;
  const rightLeaderStartX = 148;

  const leftRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'left' && driven.has(r));
  const rightRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'right' && driven.has(r));

  /**
   * EACH LABEL SITS BESIDE ITS OWN ANCHOR, then moves only as far as it must
   * to stop touching its neighbour.
   *
   * Rows used to stack from a fixed top position in region order, so a label
   * near the bottom of the body was drawn near the top of the panel and its
   * leader crossed the whole figure to reach back down. With nine of them the
   * lines fanned across the body and each other, which is what a spec sheet's
   * callouts specifically must not do.
   *
   * This is the standard one-pass leader layout: take each label's ideal Y
   * from the anchor it points at, sort, then push down anything closer than
   * `rowH` to the one above; if that runs past the bottom, shift the whole
   * column up by the overflow. The result is short, shallow leaders, and it
   * re-solves itself whenever the geometry moves — which it does on every
   * keystroke.
   */
  const TOP = 22;
  const BOTTOM = 236;
  const layout = (regions: SimulationRegion[]): Map<SimulationRegion, number> => {
    const rows = regions
      .map((region) => ({ region, y: f.anchor[region].y }))
      .sort((a, b) => a.y - b.y);
    let previous = -Infinity;
    for (const row of rows) {
      row.y = Math.max(row.y, previous + rowH, TOP);
      previous = row.y;
    }
    const overflow = (rows[rows.length - 1]?.y ?? 0) - BOTTOM;
    if (overflow > 0) for (const row of rows) row.y -= overflow;
    return new Map(rows.map((row) => [row.region, row.y]));
  };
  const leftRows = layout(leftRegions);
  const rightRows = layout(rightRegions);

  const callout = (region: SimulationRegion, side: 'left' | 'right'): React.ReactElement => {
    const value = actualCm[region];
    const labelY = (side === 'left' ? leftRows : rightRows).get(region) ?? TOP;
    const labelX = side === 'left' ? leftLabelX : rightLabelX;
    const leaderStartX = side === 'left' ? leftLeaderStartX : rightLeaderStartX;
    const anchorPoint = f.anchor[region];
    const mirroredAnchorX = side === 'left' ? f.cx - (anchorPoint.x - f.cx) : anchorPoint.x;
    const isSelected = selectedRegion === region;
    const textAnchor = side === 'left' ? 'start' : 'end';
    // Dimmed only when a section IS active AND this region belongs to the
    // OPPOSITE group — never merely "not in the current group", which used
    // to dim `length` under BOTH Upper Body and Bottom despite the stated
    // intent below: `length` sits in neither set and stays neutral either
    // way. Every measurement stays fully visible and selectable regardless;
    // this is a visual emphasis cue only, never a disable.
    const isDimmed = section === 'upper' ? BOTTOM_REGIONS.has(region)
      : section === 'bottom' ? UPPER_REGIONS.has(region) : false;
    const displayValue = value !== undefined ? `${toDisplay(value, unit, 'length')}${unit}` : '';
    const cardX = side === 'right' ? labelX - 60 : labelX - 4;
    const interactive = onSelectRegion !== undefined;
    const selectThis = (): void => onSelectRegion?.(region);
    return (
      <g
        key={region}
        className={`bodysim__callout${isSelected ? ' is-selected' : ''}${isDimmed ? ' is-dimmed' : ''}`}
        onClick={interactive ? selectThis : undefined}
        onKeyDown={interactive ? (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectThis(); }
        } : undefined}
        style={interactive ? { cursor: 'pointer' } : undefined}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? `${REGION_LABEL[region]}, ${displayValue}${isSelected ? ', selected' : ''} — select this measurement` : undefined}
        aria-pressed={interactive ? isSelected : undefined}
        data-testid={`bodysim-callout-${region}`}
        data-region={region}
        data-driven="true"
        data-selected={isSelected ? 'true' : 'false'}
        data-region-value={value !== undefined ? String(value) : undefined}
      >
        {/* A dashed line and small text are mostly UNPAINTED pixels — SVG
            hit-testing (`pointer-events: auto` == `visiblePainted`) only
            catches a click where something is actually painted, so without
            this the click falls through to the figure sitting underneath.
            The card background (below) already gives a real, generous click
            target, so this only needs to cover it — never `fill="none"`,
            which would opt back OUT of hit-testing entirely. */}
        <rect
          x={cardX} y={labelY - 9} width={58} height={20} rx="3"
          className="bodysim__callout-card"
        />
        {/* Out of the card horizontally, then straight to the anchor — an
            elbow, not a diagonal from the card's corner. With the label
            already beside its anchor this is a short, nearly flat run. */}
        <path
          d={`M ${leaderStartX} ${labelY - 3} L ${leaderStartX + (side === 'left' ? 6 : -6)} ${labelY - 3} L ${mirroredAnchorX} ${anchorPoint.y}`}
          className="bodysim__leader"
          fill="none"
        />
        {/* The precise "this body region responded" cue — a focus ring at
            the region's own true anchor point, drawn identically for all 9
            regions regardless of whether that region owns a dedicated path
            (chest/neck do; shoulder/waist/hip share the torso path and
            sleeve/thigh/inseam/length have no path of their own at all).
            Chest and Neck ALSO get the torso/neck path's own stroke change
            (see Silhouette) — this ring is the one mechanism guaranteed to
            work for every region without ever touching a shared path, which
            is what keeps "only the relevant region responds" true even for
            the four that share one torso outline. */}
        <circle cx={mirroredAnchorX} cy={anchorPoint.y} r="6" className="bodysim__region-ring" />
        <circle cx={mirroredAnchorX} cy={anchorPoint.y} r="2.4" className="bodysim__leader-dot" />
        <text x={labelX} y={labelY} textAnchor={textAnchor} className="bodysim__callout-label">
          {REGION_LABEL[region]}
        </text>
        <text x={labelX} y={labelY + 12} textAnchor={textAnchor} className="bodysim__callout-value">
          {displayValue}
          {clamped.has(region) ? ' ✧' : ''}
        </text>
      </g>
    );
  };

  return (
    <svg viewBox="0 0 200 250" className="bodysim__annotations">
      {leftRegions.map((r) => callout(r, 'left'))}
      {rightRegions.map((r) => callout(r, 'right'))}
    </svg>
  );
}

const KIND_LABEL: Record<SimulationBodyKind, string> = { man: 'Men', woman: 'Women', kid: 'Kids' };

export function BodySimulationPanel({
  bodyKind, onSelectBodyKind, poms, baseSizeLabel, sizeLabels, unit, selectedPomId, onSelectPom, section,
  view,
}: {
  bodyKind: SimulationBodyKind | null;
  onSelectBodyKind: (kind: SimulationBodyKind) => void;
  poms: SpecificationPom[];
  baseSizeLabel: string;
  /**
   * Every size the specification currently grades to. Drives the preview-size
   * control below; a single-label range (Character mode) renders no control at
   * all, because there is nothing to choose between.
   */
  sizeLabels: string[];
  unit: MeasurementUnit;
  /** Both optional and purely additive — the panel works exactly as before
   * if a caller never passes them. When present, they tie the SAME shared
   * selection state the canvas and table already use into the body figure
   * too: select a POM anywhere, its region highlights everywhere. */
  selectedPomId?: string | null;
  onSelectPom?: (id: string | null) => void;
  /**
   * WHICH SIDE OF THE BODY, OWNED BY THE WORKSPACE ABOVE — not by this panel.
   *
   * This used to be local state with its own Front/Side buttons, which is what
   * made the croquis feel like a separate tool: switching to Side on the
   * photograph left the figure facing front, and there were two controls for
   * one question. The workspace owns the answer now and both renderings read
   * it, so Photo and Simulation cannot disagree about which way the body is
   * turned. Same reasoning as `selectedPomId`, one level up.
   */
  view: 'front' | 'side';
  /** The spec's own optional Upper Body / Bottom toggle — reused as-is, no
   * new field. Purely a visual emphasis cue (see `RegionAnnotations`'s doc
   * comment): every measurement stays visible whether or not this is set. */
  section?: SpecificationSection | null;
}): React.ReactElement {
  /**
   * ── WHICH SIZE THE FIGURE IS SHOWING, WHICH IS NOT THE BASE SIZE ──
   *
   * The base size is a GRADING ANCHOR — the size the pattern is cut at — and
   * changing it re-grades the whole range around the new anchor
   * (`recalculateAllPomsForSpecification`). The value at the base size is
   * therefore always `baseValueCm`, so re-basing can never move this figure;
   * it re-labels which column holds the number rather than changing it.
   *
   * "Show me what size L looks like" is a different question, and this is it.
   * It reads each size's own stored, already-graded value — no interpolation,
   * no second grading rule, and nothing written back. Null means "follow the
   * base size", which is also what a label dropped from the range falls back
   * to, so this can never point at a size the spec no longer has.
   */
  const [previewSize, setPreviewSize] = useState<string | null>(null);
  const activeSize = previewSize !== null && sizeLabels.includes(previewSize)
    ? previewSize : baseSizeLabel;
  const kind = bodyKind ?? 'man';
  const baseline = BASELINES[kind];
  const ratios = useMemo(() => {
    const result = {} as Record<SimulationRegion, number>;
    for (const region of Object.keys(baseline) as SimulationRegion[]) result[region] = regionRatio(baseline, region);
    return result;
  }, [baseline]);
  const { scales, driven, actualCm, firstPomId, clamped } = useMemo(
    () => computeScales(poms, activeSize, baseline),
    [poms, activeSize, baseline],
  );
  const figure = useMemo(() => buildFigure(scales, ratios, view, kind), [scales, ratios, view, kind]);

  const selectedRegion = useMemo(() => {
    if (selectedPomId === null || selectedPomId === undefined) return null;
    const pom = poms.find((p) => p.id === selectedPomId);
    return pom === undefined ? null : simulationRegionFor(pom);
  }, [poms, selectedPomId]);

  const handleSelectRegion = onSelectPom === undefined ? undefined : (region: SimulationRegion): void => {
    const id = firstPomId[region];
    if (id !== undefined) onSelectPom(id);
  };

  const drivenCount = driven.size;
  const totalRegions = REGIONS_TOP_TO_BOTTOM.length;
  const hasClamped = clamped.size > 0;
  const activeSection = section ?? null;
  // Same rule as RegionAnnotations's own isDimmed — dimmed only when the
  // region is in the OPPOSITE group, so `length` (in neither) stays neutral
  // under both Upper Body and Bottom, matching the comment on UPPER_REGIONS
  // / BOTTOM_REGIONS above rather than contradicting it.
  const isRegionDimmed = (region: SimulationRegion): boolean => (
    activeSection === 'upper' ? BOTTOM_REGIONS.has(region)
      : activeSection === 'bottom' ? UPPER_REGIONS.has(region) : false
  );

  const measuredCount = drivenCount;
  const defaultCount = totalRegions - drivenCount;

  return (
    <div className="bodysim" data-testid="body-simulation-panel">
      <div className="bodysim__head">
        {/* Not "Actor Model" any more: this is a drawing, and the workspace
            around it is where the actor is. Saying so is the difference
            between a fitting aid and a claim about a person. */}
        <h3 className="bodysim__title">Fitting croquis · drawn from the measurements</h3>
        <p className="bodysim__status" data-testid="bodysim-status">
          {drivenCount} of {totalRegions} regions measured
          {sizeLabels.length > 1 ? (
            <span className="bodysim__status-note" data-testid="bodysim-size-note">
              {' '}· at size {activeSize}{activeSize === baseSizeLabel ? ' (base)' : ''}
            </span>
          ) : null}
          {hasClamped ? <span className="bodysim__status-note"> · ✧ shown at display limit, value unaffected</span> : null}
          {activeSection !== null ? (
            <span className="bodysim__status-note" data-testid="bodysim-section-note">
              {' '}· showing {activeSection === 'upper' ? 'Upper Body' : 'Bottom'} measurements
            </span>
          ) : null}
        </p>
      </div>

      <div className="bodysim__controls">
        <div className="bodysim__kind-row" role="group" aria-label="Body kind">
          {BODY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={`bodysim__kind${kind === k ? ' is-active' : ''}`}
              aria-pressed={kind === k}
              data-testid={`bodysim-kind-${k}`}
              onClick={() => onSelectBodyKind(k)}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      {sizeLabels.length > 1 ? (
        <div className="bodysim__size-row" role="group" aria-label="Size shown" data-testid="bodysim-size-row">
          <span className="bodysim__size-caption">Showing</span>
          {sizeLabels.map((label) => (
            <button
              key={label}
              type="button"
              className={`bodysim__size${activeSize === label ? ' is-active' : ''}`}
              aria-pressed={activeSize === label}
              data-testid={`bodysim-size-${label}`}
              title={label === baseSizeLabel ? `${label} — the base size` : `Show size ${label}`}
              onClick={() => setPreviewSize(label)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {/*
        THE CROQUIS, AND NOTHING ELSE ON TOP OF IT.

        This stage used to carry a photograph, an ephemeral point overlay and
        its own zoom, all of which the actor workspace above now owns for both
        modes at once. What is left is the one thing only this file can do:
        redraw a body from the specification's own measurements.

        There is no transform here on purpose. The workspace's zoom and pan act
        on an ANCESTOR of this element, which is the same reason a mark cannot
        drift off the photograph — one transform, applied above everything it
        has to keep together.
      */}
      <div className="bodysim__stage" data-testid="bodysim-stage">
        <div className="bodysim__stage-content">
          <Silhouette
            view={view} scales={scales} ratios={ratios} driven={driven}
            selectedRegion={selectedRegion} kind={kind}
          />
          <RegionAnnotations
            view={view} scales={scales} ratios={ratios} driven={driven} actualCm={actualCm} clamped={clamped}
            unit={unit} selectedRegion={selectedRegion} onSelectRegion={handleSelectRegion}
            section={activeSection} kind={kind}
          />
        </div>
      </div>

      <div className="bodysim__summary" data-testid="bodysim-summary">
        <span className="bodysim__stat bodysim__stat--measured">
          <strong data-testid="bodysim-measured-count">{measuredCount}</strong> Measured
        </span>
        <span className="bodysim__stat bodysim__stat--default">
          <strong data-testid="bodysim-default-count">{defaultCount}</strong> Default
        </span>
      </div>

      <p className="bodysim__disclaimer">
        Measurement-driven fashion croquis, redrawn from this spec&rsquo;s own measurements.
        {view === 'side' ? ' Side depth is an approximate proportion, not a measured dimension.' : ''}
      </p>

      <ul className="bodysim__legend" data-testid="bodysim-legend">
        {REGIONS_TOP_TO_BOTTOM.map((region) => (
          <li
            key={region}
            className={`${driven.has(region) ? 'is-driven' : 'is-default'}${isRegionDimmed(region) ? ' is-dimmed' : ''}${selectedRegion === region ? ' is-selected' : ''}`}
            data-region={region}
            data-selected={selectedRegion === region ? 'true' : 'false'}
          >
            <span className="bodysim__legend-dot" aria-hidden="true" />
            <span className="bodysim__legend-label">{REGION_LABEL[region]}</span>
            <span className="bodysim__legend-value">
              {driven.has(region) && actualCm[region] !== undefined
                ? `${toDisplay(actualCm[region], unit, 'length')}${unit}`
                : 'Default'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
