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

import type {
  BodyRegion, FitProfile, GarmentIdentity, GarmentIdentityUsage, GarmentType, SimulationBodyKind,
  SketchView, SpecificationPom, SpecificationSection,
} from '../lib/api';
import {
  easeFor, garmentFit, patternFor, FIT_LABELS, FIT_PROFILES, GARMENT_PATTERNS, GARMENT_TYPES,
  type GarmentConfig, type GarmentPattern, type Hem, type RegionEase,
} from '../lib/garment';
import { bodyByRegion, fitForPom, regionForPom, type FitStatus } from '../lib/fit';
import { toDisplay, type MeasurementUnit } from '../lib/units';
import { REGION_LABELS } from '../lib/api';
import { GIRTH_SPLIT, SECTION_DEPTH, girthFactors, type GirthKey } from '../lib/body-girth';

const BODY_KINDS: readonly SimulationBodyKind[] = ['man', 'woman', 'kid'];

/** How a body kind reads in a sentence about its default build. */
const BODY_KIND_READING: Record<SimulationBodyKind, string> = { man: 'adult man’s', woman: 'adult woman’s', kid: 'child’s' };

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
type SimulationRegion = Exclude<BodyRegion, 'height' | 'upper-bust' | 'under-bust'>;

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
const NOT_DRAWN: ReadonlySet<BodyRegion> = new Set<BodyRegion>(['height', 'upper-bust', 'under-bust']);

function simulationRegionFor(pom: SpecificationPom): SimulationRegion | null {
  const region = regionForPom(pom);
  if (region === null || NOT_DRAWN.has(region)) return null;
  return region as SimulationRegion;
}

/** Every region's ratio to MAN'S OWN baseline for that same region — see
 * this file's header comment for the full reasoning; unchanged. */
function regionRatio(baseline: Record<SimulationRegion, number>, region: SimulationRegion): number {
  return baseline[region] / BASELINES.man[region];
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;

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
const CIRCUMFERENCE_REGIONS: ReadonlySet<SimulationRegion> = new Set([
  'neck', 'chest', 'waist', 'hip', 'thigh', 'knee', 'ankle',
]);

/** The model's own name for each girth region. One table, so the croquis
 * cannot file a region under one section here and another in the engine. */
const GIRTH_OF: Partial<Record<SimulationRegion, GirthKey>> = {
  neck: 'neck', chest: 'chest', waist: 'waist', hip: 'hip', thigh: 'thigh', knee: 'knee', ankle: 'ankle',
};

/**
 * Baseline half-depth as a fraction of half-width, per region — the SHAPE of
 * each cross-section before any measurement moves it. For a girth it is the
 * model's `SECTION_DEPTH`; for a region that is not a girth it is a drawing
 * constant: shoulders are far shallower front-to-back than side-to-side, and
 * a length has no section at all.
 */
const SECTION_ASPECT: Record<SimulationRegion, number> = {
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
const LEG_FALLOFF: readonly { region: SimulationRegion; from: SimulationRegion; share: number }[] = [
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
function followedFrom(
  region: SimulationRegion, driven: ReadonlySet<SimulationRegion>,
): SimulationRegion | null {
  if (driven.has(region)) return null;
  return LEG_FALLOFF.find((f) => f.region === region && driven.has(f.from))?.from ?? null;
}

/** Depth swings further than width by construction, so it gets its own, wider
 * band — narrow enough that a profile stays a body, wide enough that the
 * amplification the split exists to produce is actually visible. */
const MIN_DEPTH_SCALE = 0.55;
const MAX_DEPTH_SCALE = 1.85;

/** How a region's drawn section responds to its measurement: one factor for
 * the width the front view shows, one for the depth the profile shows. */
interface AxisScale { width: number; depth: number }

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
function axisScales(region: SimulationRegion, baselineCm: number, valueCm: number): AxisScale {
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


interface ScaleResult {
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

function computeScales(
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
function garmentScalesFor(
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

/**
 * ONE GARMENT, READY TO DRAW — its own measurements, its own cut, its own
 * place in the stack.
 *
 * `scales` is this garment's `body + ease` on both axes; `pattern` is its cut.
 * The body it sits on is not here, because there is only one and the drawing
 * already has it: that is the whole architecture of this phase, and it is why a
 * costume of three pieces builds three of these and one figure.
 */
/**
 * A garment that has been turned into paths — plus the envelope readers the
 * NEXT layer up needs to stay outside it.
 *
 * Nothing here is a measurement. The reported allowance is `body + ease` and
 * lives in the measurement table; this is the shape a piece of cloth occupies
 * in the drawing's own coordinate space.
 */
interface GarmentLayer {
  id: string;
  name: string;
  /** Half-width at a height, front view. */
  halfAt: (y: number) => number;
  /** The profile's two edges: back is a SMALLER x, front a larger one. */
  backAt: (y: number) => number;
  frontAt: (y: number) => number;
  /** Half-width of a trouser leg at a height. */
  legHalfAt: (y: number) => number;
  /** How far a sleeve stands off the arm's own half-width. */
  sleeveGirth: number;
  paths: {
    top: string | null;
    sleeves: string[];
    band: string | null;
    legs: string[];
    drape: string | null;
  };
  metrics: Record<string, unknown>;
}

interface GarmentLayerInput {
  id: string;
  name: string;
  scales: Record<SimulationRegion, AxisScale>;
  pattern: GarmentPattern;
  garmentType: GarmentType | null;
  fitProfile: FitProfile;
}

function Silhouette({
  view, scales, layers, activeLayerId, ratios, driven, selectedRegion, kind,
}: {
  view: 'front' | 'side'; scales: Record<SimulationRegion, AxisScale>; ratios: Record<SimulationRegion, number>;
  /**
   * EVERY VISIBLE GARMENT, IN LAYER ORDER — innermost first.
   *
   * Each is drawn from the ONE body below, at its own measurements. A jacket is
   * not derived from the shirt under it: both are derived from the actor, which
   * is what keeps the model deterministic and what stops a change of shirt
   * silently resizing a coat. Order decides only what is painted over what, and
   * how far out a layer is held so it does not vanish inside the one beneath.
   */
  layers: readonly GarmentLayerInput[];
  /** Which garment the panel is inspecting. Reported in `data-metrics` as
   * `garment`, so a single-garment costume reads exactly as it did before
   * there was more than one. */
  activeLayerId: string;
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
  interface TorsoShape {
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

  const shapeOf = (fig: Figure): TorsoShape => {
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
  };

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

  /** Linear read-off of a point list at one height — the profile's two edges
   * are asymmetric, so they cannot share `halfAtY`. */
  const atY = (pts: { x: number; y: number }[], y: number): number => {
    const first = pts[0]; const last = pts[pts.length - 1];
    if (first === undefined || last === undefined) return cx;
    if (y <= first.y) return first.x;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]; const b = pts[i];
      if (a === undefined || b === undefined) continue;
      if (y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y));
    }
    return last.x;
  };

  /**
   * ══ ONE GARMENT, DRAWN ══
   *
   * ── WHAT THIS REPLACED, TWICE ──
   *
   * First `const EASE = 1.4` — one number in the SVG's own coordinate space,
   * applied to every garment on every body at every region. Then a single
   * garment per specification, which was honest arithmetic about a costume that
   * is routinely three pieces.
   *
   * A garment measurement is `body + ease`, so a garment's SHAPE is what
   * `buildFigure` produces for those larger measurements — `g` below, built by
   * the same function from the same art constants as the body. Everything else
   * here is about CUT rather than size: where it stops, whether it has sleeves,
   * what the neckline does. Not one dimension is decided in this function.
   *
   * ── ONE BODY, N LAYERS ──
   *
   * This is called once per visible garment and closes over the ONE body
   * figure. There is no second croquis and no second set of measurements: a
   * shirt and a jacket on the same actor are two evaluations of one builder
   * over one set of POMs, which is why changing the shirt cannot move the
   * jacket and why neither can move the actor.
   *
   * ── AND IT CANNOT PENETRATE THE BODY, OR THE LAYER UNDER IT (§28, §34) ──
   *
   * `GARMENT_FLOOR` is the one drawing quantity left, and it is a floor rather
   * than an offset: the garment sits wherever its measurements put it, and no
   * closer than this to what is underneath. Two cases produce a garment exactly
   * ON the skin — an allowance of zero, which is a legal choice, and a body
   * already at `MAX_SCALE`, where the clamp gives the garment nowhere further
   * to go — and in both the outline would otherwise land on the body's own and
   * read as a rendering fault.
   *
   * `below` extends that to the layer underneath. A jacket with LESS room than
   * the shirt inside it is a real thing a user can configure, and drawing it
   * inside the shirt is not a fit judgement, it is a picture nobody can read.
   * So each layer clears the accumulated envelope of the ones under it by the
   * same floor. This is a DRAWING minimum and it is not collision detection —
   * it never touches the centimetres reported anywhere, which stay `body +
   * ease` exactly.
   */
  const makeLayer = (
    layer: GarmentLayerInput,
    below: GarmentLayer | null,
  ): GarmentLayer => {
    const { pattern } = layer;
    const g = buildFigure(layer.scales, ratios, view, kind);
    const garment = shapeOf(g);
    /**
     * ══ THE GARMENT ══
     *
     * ── WHAT THIS REPLACED ──
     *
     * `const EASE = 1.4`. One number, in the SVG's own coordinate space, applied
     * to every garment on every body at every region. It made the clothing
     * visible and said nothing true: not centimetres, no difference between a
     * fitted shirt and an oversized coat, no difference between a chest and a
     * cuff, and nothing a costume person could read, print, or work to.
     *
     * ── WHAT IT IS NOW ──
     *
     * A garment measurement is `body + ease`, so the garment's SHAPE is what
     * `buildFigure` produces for those larger measurements — `g` above, built by
     * the same function from the same art constants. Everything below is
     * therefore about CUT rather than size: where the garment stops, whether it
     * has sleeves, what the neckline does. Not one dimension is decided here.
     *
     * ── AND IT CANNOT PENETRATE THE BODY (§28) ──
     *
     * `GARMENT_FLOOR` is the one drawing quantity left, and it is a floor rather
     * than an offset: the garment sits wherever its measurements put it, and no
     * closer to the body than this. It exists for two cases that both produce a
     * garment exactly ON the skin — an allowance of zero, which is a legal
     * choice, and a body already at `MAX_SCALE`, where the clamp gives the
     * garment nowhere further to go. In both the outline would otherwise land on
     * the body's own and read as a rendering fault. It is a DRAWING minimum and
     * never touches the centimetres reported anywhere.
     */
    const GARMENT_FLOOR = 0.9;
    /** Clear of the body on the right (front view) or the front (profile). */
    const outward = (garmentX: number, bodyX: number): number => Math.max(garmentX, bodyX + GARMENT_FLOOR);
    /**
     * The same floor on a FULL extent rather than a half — both edges clear
     * what is underneath independently, so a width or a depth gains twice.
     *
     * ── AND IT CLEARS THE LAYER BELOW, NOT ONLY THE BODY ──
     *
     * The PATHS have always done this (see `gHalfAtY`), and for one version of
     * this function the reported extents did not: a jacket configured with less
     * room than the shirt under it was DRAWN outside it and REPORTED inside it,
     * and the number was the one a test believed. That is the Phase 6 lesson
     * arriving on a new surface — a metrics blob that disagrees with the picture
     * beside it is worse than no metrics at all.
     *
     * `key` names the region so the layer below can be asked about the same
     * one. With no layer below the arm contributes nothing, so a costume of one
     * garment reports exactly what it reported before there could be several.
     */
    const withFloor = (key: string, garmentExtent: number, bodyExtent: number): number => Math.max(
      garmentExtent,
      bodyExtent + GARMENT_FLOOR * 2,
      below === null ? 0 : (below.metrics[key] as number) + GARMENT_FLOOR * 2,
    );
    /** Clear of the body on the BACK, where clear means a smaller x. */
    const backward = (garmentX: number, bodyX: number): number => Math.min(garmentX, bodyX - GARMENT_FLOOR);

    /**
     * Where the garment stops, named by a body landmark rather than a number, so
     * a longer body carries its hem with it instead of leaving it behind. Read
     * off the GARMENT's figure: an inseam allowance lengthens a trouser leg.
     */
    const HEM_Y: Record<Hem, number> = {
      waist: g.waistY + 6, hip: g.hipY - 1, lowHip: g.legTopY - 3,
      midThigh: g.midThighY, knee: g.kneeY + 4, calf: g.calfY, ankle: g.ankleY - 2,
    };
    const hemY = HEM_Y[pattern.hem];
    /** How far a skirt or a dress swings out below the pelvis, per unit of
     * height. A cut, not an allowance — no measurement says how full a skirt is,
     * and pretending one did would be inventing a fact. */
    const DRAPE = pattern.legs === 'drape' ? (pattern.coverage === 'bottom' ? 0.26 : 0.1) : 0;

    const pelvisY = garment.right[garment.right.length - 1]?.y ?? g.legTopY;
    /**
     * The garment's half-width at any height.
     *
     * ── CLOTH HANGS FROM THE HIP; A BODY DOES NOT ──
     *
     * Below the hip the torso tapers IN to meet the thighs — that is a pelvis,
     * and the body silhouette is right to draw it. A skirt does not do that: it
     * leaves the widest point and falls. Following the body all the way to the
     * pelvis put an hourglass pinch in every dress and skirt exactly where the
     * skirt should have been at its straightest, and then flared out of it.
     *
     * So a draping garment hinges at the HIP and swings out from there, and a
     * garment with no drape simply stops following at the pelvis, where its own
     * hem is anyway.
     */
    const gHalfAtY = (y: number): number => {
      const onBody = (at: number): number => Math.max(
        garment.halfAtY(at),
        body.halfAtY(at) + GARMENT_FLOOR,
        // The layer under this one, if any. Same floor, same reason.
        below === null ? 0 : below.halfAt(at) + GARMENT_FLOOR,
      );
      if (DRAPE === 0) return onBody(Math.min(y, pelvisY));
      return y <= g.hipY ? onBody(y) : onBody(g.hipY) + (y - g.hipY) * DRAPE;
    };


    // The profile's two edges, at the garment's own depths and never inside the
    // body's. Same landmark heights as `back`/`front` above, so the garment
    // deepens exactly where and by as much as the body does (§26, §27).
    const gChestSeg = seg(g.chestW, 0.42);
    const gWaistSeg = seg(g.waistW, 0.34);
    const gHipSeg = seg(g.hipW, 0.47);
    const gBack = [
      { x: backward(seg(g.neckBaseW, 0.45).back, neckSeg.back), y: f.shoulderY - 4 },
      { x: backward(seg(g.chestW, 0.46).back, shoulderSeg.back), y: f.shoulderY + 5 },
      { x: backward(gChestSeg.back, chestSeg.back), y: f.chestY },
      { x: backward(gWaistSeg.back, waistSeg.back), y: f.waistY },
      { x: backward(gHipSeg.back, hipSeg.back), y: f.hipY },
      { x: backward(cx - g.thighW * 0.34, cx - f.thighW * 0.34), y: f.legTopY + 4 },
    ];
    const gFront = [
      { x: outward(seg(g.neckBaseW, 0.45).front, neckSeg.front), y: f.shoulderY - 4 },
      { x: outward(seg(g.chestW, 0.46).front, shoulderSeg.front), y: f.shoulderY + 9 },
      { x: outward(gChestSeg.front, chestSeg.front), y: f.chestY },
      { x: outward(gWaistSeg.front, waistSeg.front), y: f.waistY },
      { x: outward(gHipSeg.front, hipSeg.front), y: f.hipY },
      { x: outward(cx + g.thighW * 0.44, cx + f.thighW * 0.44), y: f.legTopY + 4 },
    ];
    /** The same hinge as `gHalfAtY`, on the profile's two asymmetric edges. */
    const drapeFrom = DRAPE === 0 ? f.legTopY + 4 : f.hipY;
    const rawBackAt = (y: number): number => (y <= drapeFrom
      ? atY(gBack, y)
      : atY(gBack, drapeFrom) - (y - drapeFrom) * DRAPE);
    const rawFrontAt = (y: number): number => (y <= drapeFrom
      ? atY(gFront, y)
      : atY(gFront, drapeFrom) + (y - drapeFrom) * DRAPE);
    /* Clear of the layer beneath on BOTH profile edges — a coat is in front of
       the shirt at the chest and behind it at the back, and a floor applied to
       only one of them would pinch the other closed. */
    const gBackAt = (y: number): number => (below === null
      ? rawBackAt(y) : Math.min(rawBackAt(y), below.backAt(y) - GARMENT_FLOOR));
    const gFrontAt = (y: number): number => (below === null
      ? rawFrontAt(y) : Math.max(rawFrontAt(y), below.frontAt(y) + GARMENT_FLOOR));

    /**
     * THE NECKLINE, which is the fastest way a viewer tells one garment from
     * another. Nothing here is a measurement — a lapel is a cut.
     */
    const necklineD = (lx: number, rx: number, topY: number): string => {
      const half = g.neckBaseW / 2;
      switch (pattern.neckline) {
        case 'none':
          return `L ${rx} ${topY}`;
        case 'v': {
          const dip = topY + (g.chestY - topY) * 0.62;
          return `L ${cx} ${dip} L ${rx} ${topY}`;
        }
        case 'lapel': {
          const dip = topY + (g.chestY - topY) * 0.78;
          return `L ${cx - half * 0.5} ${dip} L ${cx} ${dip + 2} L ${cx + half * 0.5} ${dip} L ${rx} ${topY}`;
        }
        case 'band':
          return `C ${cx - half * 0.72} ${topY + half * 0.22}, ${cx + half * 0.72} ${topY + half * 0.22}, ${rx} ${topY}`;
        case 'crew':
        default:
          return `C ${cx - half * 0.92} ${topY + half * 0.5}, ${cx + half * 0.92} ${topY + half * 0.5}, ${rx} ${topY}`;
      }
      void lx;
    };

    /**
     * One piece of cloth over the torso, from `topY` down to `bottomY`, cut on
     * the garment figure's own edge at every height in between — including the
     * heights between two measured landmarks, which is most of a torso and is
     * where a garment built from its own fractions drifts off the body.
     */
    const bodyPieceD = (topY: number, bottomY: number, withNeck: boolean): string => {
      if (bottomY <= topY) return '';
      const heights = [topY, ...garment.right.map((p) => p.y).filter((y) => y > topY && y < bottomY), bottomY];
      const right = profile
        ? heights.map((y) => ({ x: gFrontAt(y), y }))
        : heights.map((y) => ({ x: cx + gHalfAtY(y), y }));
      const left = profile
        ? heights.map((y) => ({ x: gBackAt(y), y }))
        : heights.map((y) => ({ x: cx - gHalfAtY(y), y }));
      const rTop = right[0]; const rBot = right[right.length - 1];
      const lTop = left[0]; const lBot = left[left.length - 1];
      if (rTop === undefined || rBot === undefined || lTop === undefined || lBot === undefined) return '';
      return [
        `M ${rTop.x} ${rTop.y}`,
        edge(right),
        // The hem, bowing a little below the seams the way cloth hangs.
        `C ${cx + (rBot.x - cx) * 0.4} ${bottomY + 2.4}, ${cx + (lBot.x - cx) * 0.4} ${bottomY + 2.4}, `
          + `${lBot.x} ${lBot.y}`,
        edge([...left].reverse()),
        withNeck ? necklineD(lTop.x, rTop.x, topY) : `L ${rTop.x} ${rTop.y}`,
        'Z',
      ].join(' ');
    };

    /**
     * ── THE SLEEVE IS ON THE ARM, NOT BESIDE IT ──
     *
     * Drawn on the BODY's arm centre line with the garment's own thickness. The
     * garment figure's arm sits fractionally further from the torso than the
     * body's does — `armElbowX` clears the widest part of a torso that has just
     * grown — and following that would slide the sleeve sideways off the limb it
     * is on. The width is what the allowance changes; the arm has not moved.
     *
     * There is no arm-girth measurement in this product, so the sleeve's own
     * girth allowance is a documented share of the CHEST's: a sleeve is drafted
     * from the armhole and the armhole from the chest. `sleeve` itself is a
     * LENGTH region, and it lengthens the sleeve through `g.wristY`.
     */
    const SLEEVE_GIRTH_SHARE = 0.35;
    const sleeveGirth = Math.max(
      Math.max(0, (g.chestW - f.chestW) / 2) * SLEEVE_GIRTH_SHARE + GARMENT_FLOOR,
      below === null ? 0 : below.sleeveGirth + GARMENT_FLOOR,
    );
    const sleeveEndY = pattern.sleeve === 'short'
      ? f.shoulderY + (f.elbowY - f.shoulderY) * 0.8
      : g.wristY - 1;

    const sleeveD = (side: 1 | -1): string => {
      const sx = cx + side * (f.armShoulderX - cx);
      const ex = cx + side * (f.armElbowX - cx);
      const wx = cx + side * (f.armWristX - cx);
      const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;
      const all: Joint[] = [
        { x: sx, y: f.shoulderY - 1, hw: f.upperArmW / 2 + sleeveGirth },
        { x: lerp(sx, ex, 0.32), y: f.bicepsY, hw: f.bicepsW / 2 + sleeveGirth },
        { x: ex, y: f.elbowY, hw: f.elbowW / 2 + sleeveGirth },
        { x: lerp(ex, wx, 0.3), y: f.forearmY, hw: f.forearmW / 2 + sleeveGirth },
        { x: wx, y: f.wristY, hw: f.wristW / 2 + sleeveGirth },
      ];
      const kept = all.filter((j) => j.y < sleeveEndY);
      const first = all[0];
      if (first === undefined) return '';
      if (kept.length === 0) kept.push(first);
      const xs = all.map((j) => ({ x: j.x, y: j.y }));
      const hws = all.map((j) => ({ x: j.hw, y: j.y }));
      kept.push({ x: atY(xs, sleeveEndY), y: sleeveEndY, hw: atY(hws, sleeveEndY) });
      return taperedLimb(kept, 'flat');
    };

    /**
     * THIS GARMENT'S LEG, as a set of half-widths down the limb.
     *
     * Hoisted out of the path builder because the layer ABOVE this one needs to
     * read it: trousers under a coat that reaches the knee have to be inside
     * it, and the only way the coat can know where the trouser is is to ask.
     */
    const legRows: { y: number; hw: number }[] = [
      { y: f.legTopY - 4, hw: Math.max(g.thighW / 2, f.thighW / 2 + GARMENT_FLOOR) },
      { y: f.midThighY, hw: Math.max(g.midThighW / 2, f.midThighW / 2 + GARMENT_FLOOR) },
      { y: f.kneeY, hw: Math.max(g.kneeW / 2, f.kneeW / 2 + GARMENT_FLOOR) },
      { y: f.calfY, hw: Math.max(g.calfW / 2, f.calfW / 2 + GARMENT_FLOOR) },
      { y: f.ankleY - 2, hw: Math.max(g.ankleW / 2, f.ankleW / 2 + GARMENT_FLOOR) },
    ].map((row) => ({
      y: row.y,
      hw: below === null ? row.hw : Math.max(row.hw, below.legHalfAt(row.y) + GARMENT_FLOOR),
    }));
    const legHalfAt = (y: number): number => atY(legRows.map((r) => ({ x: r.hw, y: r.y })), y);

    /**
     * A trouser leg, on the body's leg centre line at the garment's own width —
     * same reasoning as the sleeve, and cut at the pattern's hem so shorts stop
     * at mid-thigh and trousers reach the ankle.
     */
    const garmentLegD = (side: 1 | -1): string => {
      const x = cx + side * (f.legCx - cx);
      const rows = legRows;
      const legHem = HEM_Y[pattern.legHem];
      const kept = rows.filter((r) => r.y < legHem).map((r) => ({ x, y: r.y, hw: r.hw }));
      const hws = rows.map((r) => ({ x: r.hw, y: r.y }));
      const firstRow = rows[0];
      if (firstRow === undefined) return '';
      if (kept.length === 0) kept.push({ x, y: firstRow.y, hw: firstRow.hw });
      kept.push({ x, y: legHem, hw: atY(hws, legHem) });
      return taperedLimb(kept, 'flat');
    };

    /**
     * The waistband and the pelvis it sits over. Cut on the garment's own edge
     * at the band's own height — a band cut to the body's width somewhere ELSE
     * and drawn here is the defect this replaced, and it stood proud of the
     * silhouette on both sides.
     */
    const bandTopY = f.waistY + (f.hipY - f.waistY) * 0.24;
    const yokeD = (() => {
      const bottomY = f.legTopY - 4;
      const heights = [bandTopY, f.hipY, bottomY];
      const right = profile
        ? heights.map((y) => ({ x: gFrontAt(y), y }))
        : heights.map((y) => ({ x: cx + gHalfAtY(y), y }));
      const left = profile
        ? heights.map((y) => ({ x: gBackAt(y), y }))
        : heights.map((y) => ({ x: cx - gHalfAtY(y), y }));
      const rTop = right[0]; const rBot = right[right.length - 1];
      const lTop = left[0]; const lBot = left[left.length - 1];
      if (rTop === undefined || rBot === undefined || lTop === undefined || lBot === undefined) return '';
      const bandHalf = rTop.x - cx;
      return [
        `M ${lTop.x} ${lTop.y}`,
        edge(left),
        // The same inverted V the torso closes on, a touch lower so the two
        // share the crotch instead of one cutting across the other.
        ...(profile
          ? [`C ${cx - g.thighW * 0.2} ${crotchY + 3}, ${cx + g.thighW * 0.3} ${crotchY + 3}, ${rBot.x} ${rBot.y}`]
          : [
            `C ${cx - f.thighW * 0.36} ${crotchY + 2}, ${cx - f.thighW * 0.24} ${crotchY + 3}, ${cx} ${crotchY + 3}`,
            `C ${cx + f.thighW * 0.24} ${crotchY + 3}, ${cx + f.thighW * 0.36} ${crotchY + 2}, `
              + `${rBot.x} ${rBot.y}`,
          ]),
        edge([...right].reverse()),
        // A waistband that follows the body round rather than cutting across it.
        `C ${cx + bandHalf * 0.4} ${bandTopY - 2.4}, ${cx - bandHalf * 0.4} ${bandTopY - 2.4}, `
          + `${lTop.x} ${lTop.y}`,
        'Z',
      ].join(' ');
    })();

    const wearsTop = pattern.coverage !== 'bottom';
    const wearsBottom = pattern.coverage !== 'top';
    const hasLegs = wearsBottom && (pattern.legs === 'full' || pattern.legs === 'shorts');
    /** A dress and a skirt are ONE piece past the waist, so neither gets a
     * separate waistband — the band is what says "these are two garments". */
    const hasBand = wearsBottom && pattern.legs !== 'drape';
    const topTopY = f.shoulderY + 6;
    /** A top over a bottom stops at its own hem; a dress runs through to its.
     * A bottom-only garment has no upper piece at all. */
    const topHemY = wearsTop ? hemY : topTopY;
    const bottomTopY = pattern.coverage === 'full' ? hemY : bandTopY;
    /*
     * WHAT THE NEXT LAYER UP NEEDS, and what the drawing needs. Nothing here is
     * a centimetre — the reported allowance is `body + ease` and lives in the
     * measurement table; these are the shape this garment occupies so the one
     * over it can stay outside it.
     */
    return {
      id: layer.id,
      name: layer.name,
      halfAt: gHalfAtY,
      backAt: gBackAt,
      frontAt: gFrontAt,
      legHalfAt,
      sleeveGirth,
      paths: {
        top: wearsTop ? bodyPieceD(topTopY, topHemY, true) : null,
        sleeves: wearsTop && pattern.sleeve !== 'none'
          ? [sleeveD(1), sleeveD(-1)] : [],
        band: hasBand ? yokeD : null,
        legs: hasLegs ? [garmentLegD(1), garmentLegD(-1)] : [],
        drape: wearsBottom && pattern.legs === 'drape'
          ? bodyPieceD(bottomTopY, hemY, false) : null,
      },
      metrics: {
        id: layer.id,
        name: layer.name,
        type: layer.garmentType,
        fit: layer.fitProfile,
        covers: [...pattern.regions],
        /*
         * THE DRAWN EXTENTS, and they are drawn ones: `withFloor` is in them,
         * and so is the clearance over any layer below. `2 * gHalfAtY(y)` is
         * the same number by construction in the front view, which is what
         * makes this a report of the path rather than a second computation
         * beside it.
         */
        chestW: withFloor('chestW', g.chestW, f.chestW),
        waistW: withFloor('waistW', g.waistW, f.waistW),
        hipW: withFloor('hipW', g.hipW, f.hipW),
        neckBaseW: withFloor('neckBaseW', g.neckBaseW, f.neckBaseW),
        shoulderW: withFloor('shoulderW', g.shoulderW, f.shoulderW),
        thighW: withFloor('thighW', g.thighW, f.thighW),
        kneeW: withFloor('kneeW', g.kneeW, f.kneeW),
        ankleW: withFloor('ankleW', g.ankleW, f.ankleW),
        chestD: withFloor('chestD', g.chestD, f.chestD),
        waistD: withFloor('waistD', g.waistD, f.waistD),
        hipD: withFloor('hipD', g.hipD, f.hipD),
        hemY, legHemY: HEM_Y[pattern.legHem], sleeveEndY, wristY: g.wristY,
        bandTopY,
        wearsTop, wearsBottom, hasLegs, hasBand,
        sleeve: pattern.sleeve, legs: pattern.legs, neckline: pattern.neckline,
      },
    };
  };


  /**
   * EVERY VISIBLE GARMENT, BUILT INNERMOST FIRST.
   *
   * Sequential rather than mapped, and that is the point: each layer is handed
   * the one below it so it can stay outside it. `reduce` would hide that
   * dependency; the loop says it.
   *
   * The BODY is built once, above, and every layer reads it. Three garments do
   * not mean three croquis — that is the requirement this phase turns on, and
   * it is a property of `f` being outside this loop rather than something
   * anybody has to remember.
   */
  const drawn: GarmentLayer[] = [];
  for (const layer of layers) drawn.push(makeLayer(layer, drawn[drawn.length - 1] ?? null));
  /** The garment the panel is inspecting — reported as `garment` in
   * `data-metrics`, so a costume of one reads exactly as it did before there
   * could be more. Falls back to the outermost when the active garment is
   * hidden, so the blob is never empty while something is on screen. */
  const active = drawn.find((l) => l.id === activeLayerId) ?? drawn[drawn.length - 1] ?? null;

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
        // The waistband's half-width and the BODY's at the same height. The
        // band is a garment now, so it is allowed — required — to sit outside
        // the body; what it must never do is drift off the shape, which is
        // what a band cut at one height and drawn at another did.
        // The waistband's half-width and the BODY's at the same height, for
        // the ACTIVE garment. The band is a garment, so it is allowed —
        // required — to sit outside the body; what it must never do is drift
        // off the shape, which is what a band cut at one height and drawn at
        // another did. Front view only: the profile yoke is asymmetric and
        // comparing it here would compare two different quantities.
        yokeBandHalf: active === null ? 0 : active.halfAt(active.metrics['bandTopY'] as number),
        torsoHalfAtBand: body.halfAtY(
          active === null ? f.waistY : active.metrics['bandTopY'] as number,
        ),
        /**
         * ── THE GARMENT, AS GEOMETRY ──
         *
         * The ACTIVE garment's drawn shape, beside the body's. Reported beside
         * rather than instead, because every claim worth testing is about the
         * PAIR: the garment is outside the body, the difference is the
         * allowance, and the difference survives the body changing. One number
         * on its own says none of that.
         *
         * Singular, and it stays singular. A costume of one garment reports
         * exactly what it reported before there could be more than one, so no
         * test of the single-garment case had to learn a new shape. `garments`
         * below is the whole stack, for the claims that are about the stack.
         */
        garment: active === null ? null : active.metrics,
        /**
         * EVERY VISIBLE LAYER, INNERMOST FIRST — the claims that are about more
         * than one garment: that a jacket is outside the shirt under it, that
         * three pieces move independently, that hiding one removes a layer and
         * nothing else.
         */
        garments: drawn.map((l) => l.metrics),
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
          {/* NOT A DESIGN TOKEN, and checked: #20160c is in neither
              lib/tokens.ts nor globals.css. A shadow is an optical effect at
              28% opacity, not a colour anything is painted in, and the two
              stops above it DO use var(--surface) — so the file is not
              reaching for a literal where a token exists. */}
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
        {/*
          ── THE COSTUME, INNERMOST FIRST ──

          SVG paints in document order, so the array order IS the layer order: a
          jacket listed after a shirt is painted over it. No z-index, no sorting
          at paint time, nothing to get out of step with the list the user
          reordered — the sequence they see in the garment panel is the sequence
          these fragments are in.

          Keyed on the GARMENT's id, never on its position. A costume whose
          garments are reordered or one of which is hidden is exactly the list
          whose indices shift under React, and keying on `i` there is how a
          jacket's path ends up reconciled against a shirt's.

          Within one garment: body piece, sleeves, waistband, legs, drape — the
          same order a single garment was drawn in before there could be
          several, so a costume of one is pixel-identical to what it was.
        */}
        {drawn.map((l) => (
          <g
            key={l.id}
            className={`bodysim__layer${l.id === activeLayerId ? ' is-active' : ''}`}
            data-testid={`bodysim-layer-${l.id}`}
            data-garment={l.id}
            data-garment-name={l.name}
            data-active={l.id === activeLayerId ? 'true' : 'false'}
          >
            {l.paths.top !== null
              ? <path d={l.paths.top} className="bodysim__fitted-top" /> : null}
            {(profile ? l.paths.sleeves.slice(0, 1) : l.paths.sleeves).map((d, i) => (
              <path key={`sleeve${i === 0 ? 'r' : 'l'}`} d={d} className="bodysim__fitted-top" />
            ))}
            {/* Waistband first, then one leg per side — in profile the far leg
                is behind the near one, so only one is drawn there, exactly as
                the body itself does. A skirt and a dress have neither: they are
                one piece past the waist, and the band is what says "two
                garments". */}
            {l.paths.band !== null ? <path d={l.paths.band} className="bodysim__leggings" /> : null}
            {(profile ? l.paths.legs.slice(0, 1) : l.paths.legs).map((d, i) => (
              <path key={`wrap${i === 0 ? 'r' : 'l'}`} d={d} className="bodysim__leggings" />
            ))}
            {l.paths.drape !== null
              ? <path d={l.paths.drape} className="bodysim__leggings" /> : null}
          </g>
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
 * A fit row names a BodyRegion — any region a garment pattern lists — while
 * this file's labels cover only the regions it draws. The two agree for
 * everything drawn EXCEPT that this file says "Sleeve" where the shared table
 * says "Sleeve / Arm", so the panel's own words are kept for the eleven, and
 * the shared table is consulted only for a region the panel does not draw.
 * No pattern lists one of those today, so that branch is unreachable in
 * practice; it exists so the type is honest rather than cast around.
 */
function fitRegionLabel(region: BodyRegion): string {
  return NOT_DRAWN.has(region) ? REGION_LABELS[region] : REGION_LABEL[region as SimulationRegion];
}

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

/**
 * ONE REGION'S ALLOWANCE, EDITABLE — and an override that says it is one.
 *
 * `Auto` and `Override` are two states of one field rather than two fields.
 * Clearing sends `null`, which DELETES the stored row and returns the region
 * to the profile's own answer — deliberately different from typing `0`, which
 * stores a real "no allowance here". Both are legal and they must not look the
 * same, which is why the profile's value is still shown beside an override
 * rather than replaced by it.
 *
 * Local state while typing, committed on blur or Enter. The panel's own value
 * is the source of truth and re-syncs whenever it changes underneath — the
 * same shape every other numeric field in this editor uses.
 */
/**
 * WHY A MEASUREMENT HAS NO GARMENT FIGURE, in the words a costume person would
 * use. One sentence per `FitStatus`, spelled once and read by both the panel's
 * summary and the measurement table's cell titles — the four reasons are
 * genuinely different and rendering them all as a bare dash would be the
 * single-marker mistake this repository has already paid for.
 */
const FIT_STATUS_NOTE: Record<FitStatus, string> = {
  applied: 'Covered by this costume.',
  uncovered: 'This costume does not cover this region, so it carries no allowance.',
  unregioned: 'No body region set, so there is no allowance to look up.',
  axis: 'This allowance is a girth, and this measurement is not — or the other way round.',
  no_body: 'No measurement recorded.',
};

/**
 * A garment's NAME, edited in place.
 *
 * Committed on BLUR rather than per keystroke, for the same reason the POM name
 * field is: a debounced save would write a row for every paused-mid-word state
 * ("Leathe", then "Leather"), and unlike a numeric field there is no sense in
 * which a partial name is a valid value.
 *
 * The draft is local until it commits, so a save landing from anywhere else
 * cannot overwrite what is being typed — and the key on the surrounding list
 * item is the garment's ID, never its name, so a keystroke does not remount the
 * row and take the caret with it. That is the palette-editor defect this
 * repository has already paid for once.
 */
function GarmentName({
  id, name, active, readOnly, onSelect, onRename,
}: {
  id: string;
  name: string;
  active: boolean;
  readOnly: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? name;

  const commit = (): void => {
    setDraft(null);
    if (draft === null) return;
    const trimmed = draft.trim();
    // An emptied field is a slip, not an instruction: a garment with no name
    // cannot be stored and could not be referred to if it could.
    if (trimmed === '' || trimmed === name) return;
    onRename(trimmed);
  };

  if (readOnly) {
    return <span className={`bodysim__costume-name${active ? ' is-active' : ''}`}>{name}</span>;
  }
  return (
    <input
      type="text"
      className={`bodysim__costume-name-input${active ? ' is-active' : ''}`}
      data-testid={`bodysim-garment-name-${id}`}
      aria-label={`Name of ${name}`}
      value={shown}
      onFocus={onSelect}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

/**
 * WHERE A GARMENT COMES FROM WHEN SOMEBODY ADDS ONE.
 *
 * Three answers, and they are genuinely three different acts:
 *
 *   USE ONE THE PRODUCTION ALREADY OWNS — the leather jacket from scene 12,
 *     worn again. Nothing is created but this scene's fitting, so there is
 *     still ONE jacket and the sheets for all three scenes name it identically.
 *   ADD A NEW ONE TO THE WARDROBE — a piece that will recur, named now so the
 *     next scene can reach for it.
 *   ONLY THIS SCENE — a garment nobody expects to see again. Phase 8's
 *     behaviour, unchanged, and still the right answer for most of them.
 *
 * The first is listed FIRST and needs no typing, because minting a second
 * "Leather Jacket" is the mistake this whole phase exists to stop and the
 * cheapest path has to be the correct one.
 */
export type AddGarmentRequest =
  | { identityId: string }
  | { name: string; garmentType: GarmentType | null; reusable: boolean };

function usageLabel(identity: GarmentIdentity): string {
  const n = identity.usage.length;
  if (n === 0) return 'Not used yet';
  /* A specification need not have a scene, so "used in 3 scenes" is only true
     when all three are scene-linked. Where one is not, the honest noun is the
     costume — this product never renders a claim it cannot support, and a
     costume supervisor reading "3 scenes" would go looking for a third. */
  const allScenes = identity.usage.every((u) => u.sceneId !== null);
  const noun = allScenes ? (n === 1 ? 'scene' : 'scenes') : (n === 1 ? 'costume' : 'costumes');
  return `Used in ${n} ${noun}`;
}

/** How to name one place a garment is worn. The scene's PRINTED number when
 * the script has one, then its slug, then the costume's own name — and never a
 * position, because a spec script has no scene numbers and `#3` on a costume
 * sheet is a number the production has never used. */
function usageName(usage: GarmentIdentityUsage): string {
  if (usage.sceneDisplayNumber !== null && usage.sceneSlug !== null) {
    return `Scene ${usage.sceneDisplayNumber} — ${usage.sceneSlug}`;
  }
  if (usage.sceneDisplayNumber !== null) return `Scene ${usage.sceneDisplayNumber}`;
  if (usage.sceneSlug !== null) return usage.sceneSlug;
  return usage.specificationName;
}

function AddGarment({
  identities, onAdd, onClose,
}: {
  identities: readonly GarmentIdentity[];
  onAdd: (request: AddGarmentRequest) => void;
  onClose: () => void;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<GarmentType | ''>('');

  const needle = query.trim().toLowerCase();
  const matches = identities.filter((identity) => {
    if (needle === '') return true;
    const typeLabel = identity.garmentType === null ? '' : GARMENT_PATTERNS[identity.garmentType].label;
    return identity.name.toLowerCase().includes(needle) || typeLabel.toLowerCase().includes(needle);
  });

  const create = (reusable: boolean): void => {
    const trimmed = name.trim();
    if (trimmed === '') return;
    onAdd({ name: trimmed, garmentType: type === '' ? null : type, reusable });
    onClose();
  };

  return (
    <div className="bodysim__add" data-testid="bodysim-add-panel">
      <div className="bodysim__add-section">
        <span className="bodysim__add-title">Garments in this production</span>
        {identities.length === 0 ? (
          <p className="bodysim__add-empty" data-testid="bodysim-wardrobe-empty">
            No saved garments yet.
          </p>
        ) : (
          <>
            <input
              type="search"
              className="bodysim__add-search"
              data-testid="bodysim-garment-search"
              placeholder="Search by name or type"
              aria-label="Search garments in this production"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="bodysim__add-list">
              {matches.map((identity) => (
                <li key={identity.id}>
                  <button
                    type="button"
                    className="bodysim__add-existing"
                    data-testid={`bodysim-use-garment-${identity.id}`}
                    onClick={() => { onAdd({ identityId: identity.id }); onClose(); }}
                  >
                    <span className="bodysim__add-existing-name">{identity.name}</span>
                    <span className="bodysim__add-existing-meta">
                      {identity.garmentType === null
                        ? 'No type' : GARMENT_PATTERNS[identity.garmentType].label}
                      {' · '}
                      {usageLabel(identity)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="bodysim__add-section">
        <span className="bodysim__add-title">Something new</span>
        <input
          type="text"
          className="bodysim__add-name"
          data-testid="bodysim-new-garment-name"
          /* Not an example of a real garment name: the list directly above may
             contain a garment called exactly that, and a placeholder matching
             one of its rows reads as a filled field. */
          placeholder="Name this garment"
          aria-label="Name of the new garment"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          className="bodysim__add-type"
          data-testid="bodysim-new-garment-type"
          aria-label="Type of the new garment"
          value={type}
          onChange={(e) => setType(e.target.value === '' ? '' : e.target.value as GarmentType)}
        >
          <option value="">Not set</option>
          {GARMENT_TYPES.map((t) => (
            <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
          ))}
        </select>
        <div className="bodysim__add-actions">
          <button
            type="button"
            className="bodysim__add-go"
            data-testid="bodysim-add-reusable"
            disabled={name.trim() === ''}
            onClick={() => create(true)}
          >
            Add to the production
          </button>
          <button
            type="button"
            className="bodysim__add-go bodysim__add-go--quiet"
            data-testid="bodysim-add-once"
            disabled={name.trim() === ''}
            onClick={() => create(false)}
          >
            Only this scene
          </button>
        </div>
      </div>
      <button
        type="button"
        className="bodysim__add-cancel"
        data-testid="bodysim-add-cancel"
        onClick={onClose}
      >
        Cancel
      </button>
    </div>
  );
}

/**
 * THE PIECE ITSELF — what is true of it wherever it goes, and everywhere it
 * goes.
 *
 * Deliberately separate from the fit controls above it, because everything in
 * here changes EVERY SCENE that uses this garment and everything up there
 * changes only this one. A single panel mixing the two would make "which scenes
 * did I just alter" a question somebody has to reason about rather than read.
 */
function GarmentPiece({
  identity, currentSpecificationId, readOnly, onSave, onUnlink,
}: {
  identity: GarmentIdentity;
  currentSpecificationId: string | null;
  readOnly: boolean;
  onSave: (patch: {
    name?: string; garmentType?: GarmentType | null;
    defaultFitProfile?: FitProfile; notes?: string | null;
  }) => void;
  onUnlink: (() => void) | undefined;
}): React.ReactElement {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  return (
    <div className="bodysim__piece" data-testid="bodysim-piece" data-identity={identity.id}>
      <div className="bodysim__piece-head">
        <span className="bodysim__piece-title">This garment</span>
        <span className="bodysim__piece-usage-count" data-testid="bodysim-piece-usage-count">
          {usageLabel(identity)}
        </span>
      </div>

      <div className="bodysim__fit-row">
        <label className="bodysim__fit-label" htmlFor={`piece-name-${identity.id}`}>Name</label>
        <input
          id={`piece-name-${identity.id}`}
          type="text"
          className="bodysim__piece-name"
          data-testid="bodysim-piece-name"
          value={nameDraft ?? identity.name}
          disabled={readOnly}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => {
            const draft = nameDraft;
            setNameDraft(null);
            if (draft === null) return;
            const trimmed = draft.trim();
            if (trimmed === '' || trimmed === identity.name) return;
            /* One row holds this name, so there is nothing to propagate: every
               scene using the piece reads the new one on its next load. */
            onSave({ name: trimmed });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
            if (e.key === 'Escape') setNameDraft(null);
          }}
        />
      </div>

      <div className="bodysim__fit-row">
        <label className="bodysim__fit-label" htmlFor={`piece-type-${identity.id}`}>Type</label>
        <select
          id={`piece-type-${identity.id}`}
          className="bodysim__fit-select"
          data-testid="bodysim-piece-type"
          value={identity.garmentType ?? ''}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.value === '' ? null : e.target.value as GarmentType;
            /*
             * Type decides WHICH REGIONS CARRY AN ALLOWANCE — a jacket has
             * chest ease and a skirt does not — so this changes what every
             * scene using the piece covers. Confirmed rather than refused: a
             * piece genuinely misclassified has to be correctable, and the
             * count is what makes the size of the change legible before it
             * happens rather than after.
             */
            if (identity.usage.length > 1
              && !window.confirm(
                `${identity.name} is used in ${identity.usage.length} costumes. `
                + 'Changing its type changes what it covers in all of them.',
              )) {
              return;
            }
            onSave({ garmentType: next });
          }}
        >
          <option value="">Not set</option>
          {GARMENT_TYPES.map((t) => (
            <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
          ))}
        </select>
      </div>

      <div className="bodysim__fit-row">
        <span className="bodysim__fit-label" id={`piece-fit-${identity.id}`}>Default fit</span>
        <div className="bodysim__fit-seg" role="group" aria-labelledby={`piece-fit-${identity.id}`}>
          {FIT_PROFILES.map((profile) => (
            <button
              key={profile}
              type="button"
              className={`bodysim__fit-step${identity.defaultFitProfile === profile ? ' is-active' : ''}`}
              aria-pressed={identity.defaultFitProfile === profile}
              disabled={readOnly}
              data-testid={`bodysim-piece-fit-${profile}`}
              onClick={() => onSave({ defaultFitProfile: profile })}
            >
              {FIT_LABELS[profile]}
            </button>
          ))}
        </div>
      </div>

      <label className="bodysim__piece-notes-label" htmlFor={`piece-notes-${identity.id}`}>
        Notes about the garment
      </label>
      <textarea
        id={`piece-notes-${identity.id}`}
        className="bodysim__piece-notes"
        data-testid="bodysim-piece-notes"
        rows={2}
        placeholder="True of this garment in every scene"
        value={notesDraft ?? identity.notes ?? ''}
        disabled={readOnly}
        onChange={(e) => setNotesDraft(e.target.value)}
        onBlur={() => {
          const draft = notesDraft;
          setNotesDraft(null);
          if (draft === null) return;
          const trimmed = draft.trim();
          if (trimmed === (identity.notes ?? '')) return;
          onSave({ notes: trimmed === '' ? null : trimmed });
        }}
      />

      <span className="bodysim__piece-title">Used in</span>
      {identity.usage.length === 0 ? (
        <p className="bodysim__add-empty" data-testid="bodysim-piece-usage-empty">
          No costume uses this garment yet.
        </p>
      ) : (
        <ul className="bodysim__piece-usage" data-testid="bodysim-piece-usage">
          {identity.usage.map((usage) => (
            <li
              key={usage.specificationId}
              data-testid={`bodysim-piece-usage-${usage.specificationId}`}
              className={usage.specificationId === currentSpecificationId ? 'is-current' : ''}
            >
              {usageName(usage)}
              {usage.specificationId === currentSpecificationId ? (
                <span className="bodysim__piece-here"> — this costume</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {onUnlink !== undefined && !readOnly ? (
        <button
          type="button"
          className="bodysim__piece-unlink"
          data-testid="bodysim-unlink-garment"
          title="Keep this costume's garment, but stop it being the same piece as the others"
          onClick={onUnlink}
        >
          Make this a garment of this scene only
        </button>
      ) : null}
    </div>
  );
}

function EaseField({
  region, row, unit, onSetEase,
}: {
  region: SimulationRegion;
  row: RegionEase;
  unit: MeasurementUnit;
  onSetEase: (region: BodyRegion, cm: number | null) => void;
}): React.ReactElement {
  const committed = toDisplay(row.cm, unit, 'length');
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(committed);

  const commit = (): void => {
    setDraft(null);
    if (draft === null) return;
    const trimmed = draft.trim();
    // An emptied field is "let the profile decide", not "zero". A user who
    // wants zero types zero, and gets a stored zero.
    if (trimmed === '') { onSetEase(region, null); return; }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const cm = unit === 'in' ? parsed * 2.54 : parsed;
    if (Math.abs(cm - row.cm) < 1e-6) return;
    onSetEase(region, cm);
  };

  return (
    <span className="bodysim__ease-field">
      <input
        type="text"
        inputMode="decimal"
        className={`bodysim__ease-input${row.source === 'override' ? ' is-override' : ''}`}
        data-testid={`ease-input-${region}`}
        aria-label={`${REGION_LABEL[region]} ease in ${unit}`}
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Escape') setDraft(null);
        }}
      />
      <span className="bodysim__ease-unit">{unit}</span>
      {row.source === 'override' ? (
        <button
          type="button"
          className="bodysim__ease-reset"
          data-testid={`ease-reset-${region}`}
          title={`Override — without it this is ${toDisplay(row.inheritedCm, unit, 'length')}${unit}. Reset.`}
          onClick={() => { setDraft(null); onSetEase(region, null); }}
        >
          set
        </button>
      ) : null}
    </span>
  );
}

export function BodySimulationPanel({
  bodyKind, onSelectBodyKind, poms, baseSizeLabel, sizeLabels, unit, selectedPomId, onSelectPom, section,
  view, garments, activeGarmentId, onSelectGarment, onAddGarment, onRemoveGarment,
  onSetGarmentType, onSetFitProfile, onSetVisible, onRenameGarment, onSetEase,
  identities, specificationId, onSaveIdentity, onSetIdentityEase, onLinkGarment,
  readOnly,
}: {
  bodyKind: SimulationBodyKind | null;
  onSelectBodyKind: (kind: SimulationBodyKind) => void;
  /**
   * ── THE COSTUME: EVERY GARMENT, IN LAYER ORDER ──
   *
   * Resolved by `resolveGarments` one level up, so this panel never learns
   * whether a garment came from a row or from the specification's own columns.
   * That is the point of resolving at all — a `legacy ? … : …` in here would be
   * the first of a dozen scattered through the drawing, the table, the print
   * route and their tests.
   *
   * All of it belongs to the SPECIFICATION, which is what makes fit
   * scene-specific for free: one character in two scenes is two
   * specifications, and neither can see the other's garments or allowances.
   * There is no per-character fit state anywhere for them to share (§41).
   *
   * Never empty. A specification nobody has classified resolves to one garment
   * with a null type — "nobody has said", not "no clothes" — and the figure
   * draws the same neutral base layer it drew before any of this existed.
   */
  garments: GarmentConfig[];
  /** Which garment the table, the summary and the metrics are ABOUT. UI state,
   * owned above; it never reaches a stored measurement. */
  activeGarmentId: string;
  onSelectGarment?: (id: string) => void;
  onAddGarment?: (request: AddGarmentRequest) => void;
  onRemoveGarment?: (id: string) => void;
  onSetGarmentType?: (id: string, type: GarmentType | null) => void;
  /** `null` returns this scene to the recurring garment's own default fit,
   * which is a different state from choosing the same value by hand: one
   * follows a later change to the garment and the other does not. */
  onSetFitProfile?: (id: string, fit: FitProfile | null) => void;
  onSetVisible?: (id: string, visible: boolean) => void;
  onRenameGarment?: (id: string, name: string) => void;
  /**
   * ── THE PRODUCTION'S WARDROBE (0063) ──
   *
   * Every recurring costume piece this production owns, for the picker. It is
   * NOT what gets drawn: only the garments of THIS costume are rendered, and a
   * piece nobody has added to this scene has no layer, no allowance and no
   * effect on any number here. A wardrobe is a place to choose from.
   */
  identities?: readonly GarmentIdentity[];
  /** Which costume is open, so the usage list can mark one entry "this
   * costume" rather than listing the current scene as though it were
   * elsewhere. */
  specificationId?: string | null;
  onSaveIdentity?: (identityId: string, patch: {
    name?: string; garmentType?: GarmentType | null;
    defaultFitProfile?: FitProfile; notes?: string | null;
  }) => void;
  onSetIdentityEase?: (identityId: string, region: BodyRegion, cm: number | null) => void;
  /** Link this costume's garment to a recurring piece, or `null` to cut it
   * loose and keep it as a garment of this scene only. */
  onLinkGarment?: (garmentId: string, identityId: string | null) => void;
  /** `null` clears one region's override back to the profile's own answer,
   * which is why this is not a plain number. Scoped to a garment: a shirt's
   * chest allowance and a jacket's are two numbers about one chest. */
  onSetEase?: (id: string, region: BodyRegion, cm: number | null) => void;
  /** A finalized specification is read-only everywhere else; the fit controls
   * follow the same lock rather than being the one editable thing left. */
  readOnly?: boolean;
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
  const fitId = useId();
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
  const { scales, driven, actualCm, firstPomId, clamped, effectiveCm, regionCounts } = useMemo(
    () => computeScales(poms, activeSize, baseline),
    [poms, activeSize, baseline],
  );

  /**
   * ── BODY → EASE → GARMENT, COMPUTED ONCE AND READ EVERYWHERE ──
   *
   * The drawing, the ease table below it and the printed sheet all read these
   * same three values. That is the point: a garment number a user sees on the
   * table and a garment outline they see on the figure must not be two
   * calculations that agree by coincidence.
   */
  /**
   * EVERY GARMENT'S ALLOWANCES, AND THE SHAPE THEY PRODUCE.
   *
   * One `garmentFit` per garment, each pairing a configuration with the ease it
   * gives — so the shirt's allowances travel with the shirt and cannot be
   * handed to the jacket by a caller that reached for the wrong variable.
   *
   * `garmentScalesFor` is the same function it always was, called once per
   * garment against the SAME `effectiveCm`. That single shared body is what
   * makes independence free rather than enforced: three garments read one set
   * of measurements, so a change of fit has nowhere to reach.
   */
  const fits = useMemo(
    () => garments.map((config) => garmentFit(config, REGIONS_TOP_TO_BOTTOM)),
    [garments],
  );
  const active = useMemo(
    () => fits.find((fit) => fit.config.id === activeGarmentId) ?? fits[0],
    [fits, activeGarmentId],
  );
  const pattern = active?.pattern ?? patternFor(null);
  const ease = useMemo(
    () => active?.ease ?? easeFor(null, 'regular', {}, REGIONS_TOP_TO_BOTTOM),
    [active],
  );
  /** Only the VISIBLE garments become layers, innermost first. Hiding one
   * removes a drawing, never a garment: its configuration, its allowances and
   * its place in the order are all untouched, which is what makes the checkbox
   * safe to use while working. */
  const layers = useMemo(
    () => fits.filter((fit) => fit.config.visible).map((fit) => {
      const easeCm: Partial<Record<SimulationRegion, number>> = {};
      for (const region of REGIONS_TOP_TO_BOTTOM) easeCm[region] = fit.ease[region].cm;
      return {
        id: fit.config.id,
        name: fit.config.name,
        scales: garmentScalesFor(baseline, effectiveCm, easeCm),
        pattern: fit.pattern,
        garmentType: fit.config.type,
        fitProfile: fit.config.fit,
      };
    }),
    [fits, baseline, effectiveCm],
  );
  const figure = useMemo(() => buildFigure(scales, ratios, view, kind), [scales, ratios, view, kind]);

  const selectedPom = useMemo(() => {
    if (selectedPomId === null || selectedPomId === undefined) return null;
    return poms.find((p) => p.id === selectedPomId) ?? null;
  }, [poms, selectedPomId]);
  const selectedRegion = selectedPom === null ? null : simulationRegionFor(selectedPom);
  /** The selected measurement's own three numbers — the SAME call the
   * measurement table makes for that row, so the summary under the figure and
   * the row above it cannot be two answers. */
  const selectedFit = useMemo(
    () => (selectedPom === null || active === undefined
      ? null : fitForPom(selectedPom, activeSize, active, regionCounts)),
    [selectedPom, activeSize, active, regionCounts],
  );

  const handleSelectRegion = onSelectPom === undefined ? undefined : (region: SimulationRegion): void => {
    const id = firstPomId[region];
    if (id !== undefined) onSelectPom(id);
  };

  /**
   * §67, §68 — WHEN THE LIST IS WORTH SHOWING.
   *
   * A specification nobody has classified resolves to a single garment with no
   * type: a default, not a decision. Listing it would put a row saying "No
   * type · Regular" above an empty costume and make the simplest case look like
   * the most complicated one. Anything else — a chosen costume, or more than
   * one garment — is a real list.
   */
  const showGarmentList = garments.length > 1
    || (garments[0] !== undefined && !(garments[0].fromSpecification && garments[0].type === null));

  /** The add panel, open or not. Local because it is a menu: nothing outside
   * this component has any reason to know whether somebody is mid-choice. */
  const [adding, setAdding] = useState(false);
  /**
   * WHOSE ALLOWANCES THE TABLE BELOW IS EDITING — this scene's, or the
   * recurring garment's.
   *
   * One table with an explicit subject rather than two tables, because two
   * would be two places computing `body + ease` and this repository has paid
   * for that once already. The switch appears only for a garment that HAS a
   * piece; there is nothing to choose between otherwise.
   */
  const [easeScope, setEaseScope] = useState<'scene' | 'garment'>('scene');
  const identity = active?.config.identity ?? null;
  /* Cutting the piece loose must not leave the table editing a garment that is
     no longer there. */
  const scope = identity === null ? 'scene' : easeScope;

  /**
   * THE PIECE'S OWN ALLOWANCES, through the SAME function that produces the
   * scene's. Its default fit and its own overrides, with no scene layered on
   * top — which is exactly what "the garment's default" means.
   */
  const pieceEase = useMemo(
    () => (identity === null
      ? null
      : easeFor(active?.config.type ?? null, identity.defaultFitProfile,
        identity.easeDefaults, REGIONS_TOP_TO_BOTTOM)),
    [identity, active],
  );
  const shownEase = scope === 'garment' && pieceEase !== null ? pieceEase : ease;
  /** The regions the garment encloses, head to toe — the only rows the
   * allowance table shows, because an allowance on a region a garment does not
   * cover is a number about nothing. */
  const shownEaseRows = useMemo(
    () => REGIONS_TOP_TO_BOTTOM.filter((r) => shownEase[r].source !== 'none'),
    [shownEase],
  );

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

      {/*
        ── GARMENT FIT (§17) ──

        Two discrete controls and a table, in the order a costume person asks
        the questions in: what is it, how much room does it have, and then —
        region by region — where did each of those numbers come from.

        The table is the answer to §16: nothing here is a bare figure. Every
        row shows the body it started from, the allowance added, and the
        garment measurement that produces, so a user can check the arithmetic
        rather than trust it.
      */}
      <div className="bodysim__fit" data-testid="bodysim-fit">
        {/*
          ── THE COSTUME: ONE ACTOR, SEVERAL PIECES ──

          The list is the layer order, top of the list nearest the skin. A
          costume of one garment shows one row and reads almost exactly as it
          did before there could be more — which is the requirement: nobody
          measuring a single shirt should have to think about layers.

          `showList` hides the whole block for the one case where it would be
          noise: a specification nobody has classified, which resolves to a
          single unnamed base layer. The Add control still shows, because that
          is how the first garment gets made.
        */}
        <div className="bodysim__costume" data-testid="bodysim-costume">
          <div className="bodysim__costume-head">
            <span className="bodysim__costume-title">Costume</span>
            {onAddGarment !== undefined && readOnly !== true ? (
              <button
                type="button"
                className="bodysim__costume-add"
                data-testid="bodysim-add-garment"
                aria-expanded={adding}
                onClick={() => setAdding((open) => !open)}
              >
                + Add garment
              </button>
            ) : null}
          </div>
          {adding && onAddGarment !== undefined && readOnly !== true ? (
            <AddGarment
              identities={identities ?? []}
              onAdd={onAddGarment}
              onClose={() => setAdding(false)}
            />
          ) : null}
          {showGarmentList ? (
            <ul className="bodysim__costume-list">
              {garments.map((garment, index) => (
                /* Keyed on the garment, never on its position — a list the user
                   can reorder and hide rows in is exactly the list whose
                   indices move under React. */
                <li
                  key={garment.id}
                  className={`bodysim__costume-item${garment.id === activeGarmentId ? ' is-active' : ''}`}
                  data-testid={`bodysim-garment-${garment.id}`}
                  data-garment-name={garment.name}
                  data-identity={garment.identity?.id ?? ''}
                  data-visible={garment.visible ? 'true' : 'false'}
                  data-order={String(index)}
                >
                  <input
                    type="checkbox"
                    className="bodysim__costume-eye"
                    data-testid={`bodysim-garment-visible-${garment.id}`}
                    aria-label={`Show ${garment.name}`}
                    checked={garment.visible}
                    disabled={readOnly === true || onSetVisible === undefined}
                    onChange={(e) => onSetVisible?.(garment.id, e.target.checked)}
                  />
                  {/* A garment that IS a recurring piece is named by the
                      piece, in the one panel that edits the piece — so the name
                      has one spelling and a rename cannot reach three scenes
                      and miss a fourth. A garment of this scene only is named
                      right here, as it always was. */}
                  <GarmentName
                    id={garment.id}
                    name={garment.name}
                    active={garment.id === activeGarmentId}
                    readOnly={readOnly === true || onRenameGarment === undefined
                      || garment.identity !== null}
                    onSelect={() => onSelectGarment?.(garment.id)}
                    onRename={(next) => onRenameGarment?.(garment.id, next)}
                  />
                  <button
                    type="button"
                    className="bodysim__costume-pick"
                    data-testid={`bodysim-garment-select-${garment.id}`}
                    aria-pressed={garment.id === activeGarmentId}
                    onClick={() => onSelectGarment?.(garment.id)}
                  >
                    {/* Selecting and RENAMING are two acts, so they are two
                        controls. A name is what gets said in a fitting room —
                        "the leather one" — and a garment nobody can name is a
                        row in a database editor. */}
                    <span className="bodysim__costume-meta">
                      {garment.type === null ? 'No type' : GARMENT_PATTERNS[garment.type].label}
                      {' · '}
                      {FIT_LABELS[garment.fit]}
                      {/* A recurring piece says so on its own row, because
                          "which of these is the jacket from scene 12" is the
                          question the list exists to answer. */}
                      {garment.identity !== null ? (
                        <>
                          {' · '}
                          <span data-testid={`bodysim-garment-usage-${garment.id}`}>
                            {usageLabel(garment.identity)}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </button>
                  {onRemoveGarment !== undefined && readOnly !== true && !garment.fromSpecification ? (
                    <button
                      type="button"
                      className="bodysim__costume-remove"
                      data-testid={`bodysim-garment-remove-${garment.id}`}
                      aria-label={`Remove ${garment.name}`}
                      title={`Remove ${garment.name} — its allowances go with it, the measurements stay`}
                      onClick={() => onRemoveGarment(garment.id)}
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="bodysim__costume-empty" data-testid="bodysim-costume-empty">
              No garments yet — the figure is wearing a neutral base layer.
            </p>
          )}
        </div>

        {/* Everything below is about the ACTIVE garment, and says so, because
            "Fit: Relaxed" with three garments on screen is a sentence with no
            subject. */}
        <p
          className="bodysim__fit-subject"
          data-testid="bodysim-active-garment"
          data-garment={activeGarmentId}
          data-identity={identity?.id ?? ''}
          data-fit-source={active?.config.fitSource ?? 'own'}
        >
          Editing <strong>{active?.config.name ?? 'the costume'}</strong>
          {identity !== null ? (
            <span className="bodysim__fit-subject-note">
              {' — in this costume. '}
              {usageLabel(identity)}
              {'.'}
            </span>
          ) : null}
        </p>
        <div className="bodysim__fit-row">
          <label className="bodysim__fit-label" htmlFor={`${fitId}-garment`}>Type</label>
          {/* A jacket is a jacket in every scene it appears in, so a garment
              with a recurring piece takes its type from the piece and this
              control shows it without being able to change it. The piece's own
              panel below is where that decision is made, next to the count of
              scenes it would move. */}
          <select
            id={`${fitId}-garment`}
            className="bodysim__fit-select"
            data-testid="bodysim-garment-type"
            title={identity === null ? undefined
              : `${identity.name} is a ${identity.garmentType === null ? 'garment with no type set' : GARMENT_PATTERNS[identity.garmentType].label} in every scene. Change it under This garment.`}
            value={active?.config.type ?? ''}
            disabled={readOnly === true || onSetGarmentType === undefined || active === undefined
              || identity !== null}
            onChange={(e) => {
              if (active === undefined) return;
              onSetGarmentType?.(active.config.id, e.target.value === '' ? null : e.target.value as GarmentType);
            }}
          >
            {/* "Not set" is a real state and the FIRST one: it is what every
                specification written before there was a garment type holds,
                and it draws the neutral base layer rather than nothing. */}
            <option value="">Not set</option>
            {GARMENT_TYPES.map((t) => (
              <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
            ))}
          </select>
        </div>
        <div className="bodysim__fit-row">
          <span className="bodysim__fit-label" id={`${fitId}-fit`}>Fit</span>
          <div className="bodysim__fit-seg" role="group" aria-labelledby={`${fitId}-fit`}>
            {FIT_PROFILES.map((p) => (
              <button
                key={p}
                type="button"
                className={`bodysim__fit-step${active?.config.fit === p ? ' is-active' : ''}`}
                aria-pressed={active?.config.fit === p}
                disabled={readOnly === true || onSetFitProfile === undefined || active === undefined}
                data-testid={`bodysim-fit-${p}`}
                onClick={() => { if (active !== undefined) onSetFitProfile?.(active.config.id, p); }}
              >
                {FIT_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
        {/*
          ── WHERE THIS SCENE'S FIT CAME FROM, AND HOW TO GIVE IT BACK ──

          Following the garment and happening to have chosen the same value are
          NOT the same state, and the difference is invisible until somebody
          changes the garment's default: one scene moves and the other does not.
          So the source is stated, and returning to it is a control rather than
          a matter of picking the right button and hoping.
        */}
        {identity !== null && active !== undefined ? (
          <p className="bodysim__fit-source" data-testid="bodysim-fit-source">
            {active.config.fitSource === 'garment' ? (
              <>Following <strong>{identity.name}</strong> — its default is {FIT_LABELS[identity.defaultFitProfile]}.</>
            ) : (
              <>
                <strong>This scene only.</strong>
                {` ${identity.name}`}&rsquo;s default is {FIT_LABELS[identity.defaultFitProfile]}.
                {' '}
                <button
                  type="button"
                  className="bodysim__fit-inherit"
                  data-testid="bodysim-fit-inherit"
                  disabled={readOnly === true || onSetFitProfile === undefined}
                  onClick={() => onSetFitProfile?.(active.config.id, null)}
                >
                  Follow the garment
                </button>
              </>
            )}
          </p>
        ) : null}
        <p className="bodysim__fit-note" data-testid="bodysim-fit-note">{pattern.note}</p>

        {identity !== null && active !== undefined ? (
          <GarmentPiece
            identity={identity}
            currentSpecificationId={specificationId ?? null}
            readOnly={readOnly === true || onSaveIdentity === undefined}
            onSave={(patch) => onSaveIdentity?.(identity.id, patch)}
            onUnlink={onLinkGarment === undefined
              ? undefined
              : () => onLinkGarment(active.config.id, null)}
          />
        ) : null}

        {/*
          ── THE COMPACT SUMMARY (§19), AND WHY THE COLUMNS BELOW IT SHRANK ──

          This table used to carry Body and Garment columns of its own, per
          REGION. The measurement table now carries them per MEASUREMENT, which
          is where a costume person actually reads a number — and two tables
          computing `body + ease` was two chances to disagree about one fact.

          So the detail moved and this became what it always was underneath: the
          place a costume's ALLOWANCES are set. The three numbers still appear
          here for the ONE measurement currently selected, which is the row a
          reader is looking at anyway.
        */}
        {selectedFit !== null && selectedFit.region !== null ? (
          <p className="bodysim__fit-summary" data-testid="bodysim-fit-summary"
            data-region={selectedFit.region}
            data-body-cm={selectedFit.bodyCm === null ? '' : selectedFit.bodyCm.toFixed(2)}
            data-ease-cm={selectedFit.easeCm === null ? '' : selectedFit.easeCm.toFixed(2)}
            data-garment-cm={selectedFit.garmentCm === null ? '' : selectedFit.garmentCm.toFixed(2)}
            data-fit-status={selectedFit.status}
          >
            <strong>{fitRegionLabel(selectedFit.region)}</strong>
            {selectedFit.status === 'applied' && selectedFit.bodyCm !== null && selectedFit.garmentCm !== null ? (
              <>
                {' '}{toDisplay(selectedFit.bodyCm, unit, 'length')}{unit} body
                {' + '}{toDisplay(selectedFit.easeCm ?? 0, unit, 'length')}{unit} ease
                {' = '}<strong>{toDisplay(selectedFit.garmentCm, unit, 'length')}{unit}</strong> garment
              </>
            ) : (
              <> — {FIT_STATUS_NOTE[selectedFit.status]}</>
            )}
          </p>
        ) : null}

        {identity !== null ? (
          <div
            className="bodysim__ease-scope"
            role="group"
            aria-label="Whose allowances to edit"
            data-testid="bodysim-ease-scope"
            data-scope={scope}
          >
            <button
              type="button"
              className={`bodysim__fit-step${scope === 'scene' ? ' is-active' : ''}`}
              aria-pressed={scope === 'scene'}
              data-testid="bodysim-ease-scope-scene"
              onClick={() => setEaseScope('scene')}
            >
              This costume
            </button>
            <button
              type="button"
              className={`bodysim__fit-step${scope === 'garment' ? ' is-active' : ''}`}
              aria-pressed={scope === 'garment'}
              data-testid="bodysim-ease-scope-garment"
              onClick={() => setEaseScope('garment')}
            >
              {identity.name} everywhere
            </button>
          </div>
        ) : null}

        <table className="bodysim__ease" data-testid="bodysim-ease-table" data-ease-scope={scope}>
          <caption className="bodysim__ease-caption">
            {/* Said on the face of the feature, not only in a source comment.
                These are product defaults a department is expected to adjust,
                and calling them anything else would be a claim this project
                has no source for. */}
            Allowances for this garment and fit — configured defaults, and every
            one of them overridable. Each measurement&rsquo;s own body, ease and
            garment figures are in the measurement table.
          </caption>
          <thead>
            <tr>
              <th scope="col">Region</th>
              <th scope="col">Ease</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {shownEaseRows.map((region) => {
              const row = shownEase[region];
              return (
                <tr
                  key={region}
                  data-testid={`ease-row-${region}`}
                  data-ease-source={row.source}
                  /* The allowance in centimetres, whatever the display unit is.
                     The cell holds an <input>, so its value is not in the row's
                     text and a reader — a test, or anything else — needs it
                     stated rather than parsed back out of a rendered string. */
                  data-ease-cm={row.cm.toFixed(2)}
                  data-profile-cm={row.profileCm.toFixed(2)}
                  data-inherited-cm={row.inheritedCm.toFixed(2)}
                >
                  <th scope="row">{REGION_LABEL[region]}</th>
                  <td data-testid={`ease-value-${region}`}>
                    {readOnly === true || onSetEase === undefined ? (
                      <span>{toDisplay(row.cm, unit, 'length')}{unit}</span>
                    ) : (
                      <EaseField
                        /* Keyed on the SCOPE as well as the region: the field
                           holds a local draft, and switching subject has to
                           reset it rather than carry one garment's half-typed
                           number onto another's row. */
                        key={`${scope}-${region}`}
                        region={region}
                        row={row}
                        unit={unit}
                        onSetEase={(r, cm) => {
                          if (active === undefined) return;
                          /* THE ONLY BRANCH: which of the two subjects this
                             writes to. Everything above computes identically
                             for both, through one `easeFor`. */
                          if (scope === 'garment' && identity !== null) {
                            onSetIdentityEase?.(identity.id, r, cm);
                            return;
                          }
                          onSetEase(active.config.id, r, cm);
                        }}
                      />
                    )}
                  </td>
                  {/*
                    ── FOUR SOURCES, FOUR SENTENCES ──

                    "Inherited" and "overridden" is not enough once a value can
                    be inherited from two places: changing the garment moves one
                    of them and not the other, and somebody deciding whether to
                    edit this scene or the garment has to be able to tell which
                    they are looking at. So the piece's default says the piece's
                    name, and the product default says it is a default.
                  */}
                  <td className="bodysim__ease-source" data-testid={`ease-source-${region}`}>
                    {scope === 'garment'
                      ? (row.source === 'override'
                        ? `Set on this garment (configured default ${toDisplay(row.profileCm, unit, 'length')}${unit})`
                        : 'Configured default')
                      : (row.source === 'override'
                        ? `This costume only (otherwise ${toDisplay(row.inheritedCm, unit, 'length')}${unit})`
                        : row.source === 'garment'
                          ? `From ${identity?.name ?? 'the garment'}`
                          : 'Configured default')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
            view={view} scales={scales} layers={layers} activeLayerId={activeGarmentId}
            ratios={ratios} driven={driven}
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
      {/* WHICH BODY THE "DEFAULT" ROWS ARE (§8.5 of the 2026-10-07 handover):
          the croquis's average build for the chosen kind, not anybody's
          measurements, and not the measurement engine's standard body — so a
          reader comparing this screen with the table knows why an unmeasured
          figure can differ between them. */}
      <p className="bodysim__disclaimer" data-testid="bodysim-default-source">
        Default rows are an average {BODY_KIND_READING[kind]} build from ordinary sizing charts — no
        one&rsquo;s measurements, and not the measurement table&rsquo;s standard body.
      </p>

      <ul className="bodysim__legend" data-testid="bodysim-legend">
        {REGIONS_TOP_TO_BOTTOM.map((region) => {
          /* An unmeasured row prints the figure the DRAWING used, which is the
             build's own figure except for a knee or ankle following a measured
             thigh (`LEG_FALLOFF`). That row says what it follows: "Default"
             there would put the build's name on a number that is not the
             build's. */
          const follows = followedFrom(region, driven);
          const drawn = `${toDisplay(effectiveCm[region], unit, 'length')}${unit}`;
          return (
            <li
              key={region}
              className={`${driven.has(region) ? 'is-driven' : 'is-default'}${isRegionDimmed(region) ? ' is-dimmed' : ''}${selectedRegion === region ? ' is-selected' : ''}`}
              data-region={region}
              data-selected={selectedRegion === region ? 'true' : 'false'}
              data-drawn-cm={String(effectiveCm[region])}
            >
              <span className="bodysim__legend-dot" aria-hidden="true" />
              <span className="bodysim__legend-label">{REGION_LABEL[region]}</span>
              <span className="bodysim__legend-value">
                {driven.has(region) && actualCm[region] !== undefined
                  ? `${toDisplay(actualCm[region], unit, 'length')}${unit}`
                  : follows !== null
                    ? `Follows ${REGION_LABEL[follows].toLowerCase()} · ${drawn}`
                    : `Default · ${drawn}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
