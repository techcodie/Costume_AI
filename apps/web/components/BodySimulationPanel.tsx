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
 * thigh, garment length) has a BASELINE centimetre value per body kind
 * (`BASELINES` below — ordinary sizing-chart figures, not measured from
 * anyone real). Which region a POM drives is decided by `regionFor` in strict
 * order of authority — see its own comment — and then NARROWED by
 * `simulationRegionFor` to the nine shapes this drawing has geometry for. A
 * knee or an ankle is a real, stored, reported measurement that moves nothing
 * here, which is what "not built yet" should look like. Length/span
 * measurements drive length/span directly. Circumference measurements do not:
 * a girth is distributed across width and depth, so this panel maps
 * circumference → estimated visible width with a damped power curve before
 * drawing the silhouette. The displayed number remains the real centimetre
 * value; only the drawing approximation is normalized.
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
 * narrower. `DEPTH_RATIO` (below) turns each region's visible width into an
 * approximate front-to-back DEPTH, then the profile path gives chest,
 * abdomen, pelvis, spine, face and foot their own side-view anatomy.
 *
 * ── WHAT'S NEW THIS PASS: OPTIONAL SECTION CONTEXT, STABLE TEST HOOKS ──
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
    neck: 39, shoulder: 46, chest: 100, waist: 86, hip: 100, sleeve: 63, inseam: 82, thigh: 58, length: 72,
  },
  woman: {
    neck: 34, shoulder: 38, chest: 90, waist: 72, hip: 98, sleeve: 58, inseam: 78, thigh: 56, length: 66,
  },
  kid: {
    neck: 28, shoulder: 30, chest: 64, waist: 58, hip: 66, sleeve: 42, inseam: 55, thigh: 38, length: 50,
  },
};

/**
 * THE NINE SHAPES THIS DRAWING CAN RESIZE — a subset of `BodyRegion`, which is
 * the wider vocabulary of places a tape goes (see lib/api.ts and 0060).
 *
 * Written as an `Exclude` rather than as its own nine-word list on purpose.
 * Two independent lists drift, and they drift toward the figure claiming a
 * shape it has no geometry for. This way a region added to `BodyRegion` later
 * lands INSIDE `SimulationRegion`, and every `Record<SimulationRegion, …>`
 * below — baselines, ratios, depth, callout sides, labels — stops compiling
 * until somebody has either drawn it or excluded it here. A build error is the
 * right outcome: it is a decision, made once, in the open.
 */
type SimulationRegion = Exclude<BodyRegion, 'knee' | 'ankle'>;

const REGION_WORDS: Record<SimulationRegion, readonly string[]> = {
  neck: ['neck'],
  shoulder: ['shoulder'],
  chest: ['chest', 'bust'],
  waist: ['waist'],
  hip: ['hip'],
  sleeve: ['sleeve', 'arm'],
  inseam: ['inseam', 'leg'],
  thigh: ['thigh'],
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

/** The nine words above, as a runtime set. Derived from `REGION_WORDS` rather
 * than written out again, because that record is `Record<SimulationRegion, …>`
 * and so the compiler already guarantees it holds exactly these keys — a
 * second hand-written list would be the drift this file just refused. */
const SIMULATION_REGIONS: ReadonlySet<string> = new Set(Object.keys(REGION_WORDS));

function isSimulationRegion(region: BodyRegion): region is SimulationRegion {
  return SIMULATION_REGIONS.has(region);
}

/**
 * The same answer, narrowed to what this figure can actually draw (0060).
 *
 * A knee and an ankle are ordinary places to put a tape and this croquis has
 * geometry for neither, so they resolve to null HERE and nowhere else: the
 * measurement keeps its region, the table prints it, the actor photograph
 * draws it, and the drawing does not pretend to respond.
 *
 * Null therefore means two different things to this function's callers —
 * "nobody has said where this is" and "somewhere this drawing has no shape
 * for" — and neither is a reason to deform anything, which is why one return
 * value is honest for both. What would NOT be honest is falling back to a
 * neighbouring region: a knee silently driving the thigh is a wrong body
 * presented as a measured one.
 */
function simulationRegionFor(pom: SpecificationPom): SimulationRegion | null {
  const region = regionFor(pom);
  return region !== null && isSimulationRegion(region) ? region : null;
}

/** Every region's ratio to MAN'S OWN baseline for that same region — see
 * this file's header comment for the full reasoning; unchanged. */
function regionRatio(baseline: Record<SimulationRegion, number>, region: SimulationRegion): number {
  return baseline[region] / BASELINES.man[region];
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;
const CIRCUMFERENCE_REGIONS: ReadonlySet<SimulationRegion> = new Set(['neck', 'chest', 'waist', 'hip', 'thigh']);

/**
 * Convert a real measurement ratio into a drawing ratio.
 *
 * Circumference is not width. In a body section, extra girth is shared across
 * visible width and front-to-back depth, and soft tissue changes shape before
 * the silhouette edge moves one-for-one. Without measured depth, the least
 * dishonest approximation is a damped power curve: it preserves ordering and
 * keeps big differences visible, but it never treats 120cm chest as literally
 * 20% wider in front view.
 */
function drawingScale(region: SimulationRegion, raw: number): number {
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
  if (!CIRCUMFERENCE_REGIONS.has(region)) return clamped;
  return clamped ** 0.72;
}

interface ScaleResult {
  scales: Record<SimulationRegion, number>;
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
  const scales = {} as Record<SimulationRegion, number>;
  const actualCm: Partial<Record<SimulationRegion, number>> = {};
  const driven = new Set<SimulationRegion>();
  const firstPomId: Partial<Record<SimulationRegion, string>> = {};
  const clamped = new Set<SimulationRegion>();
  for (const region of Object.keys(baseline) as SimulationRegion[]) {
    const entry = sums[region];
    if (entry === undefined || entry.count === 0) {
      scales[region] = 1;
      continue;
    }
    driven.add(region);
    firstPomId[region] = entry.firstPomId;
    const avg = entry.total / entry.count;
    actualCm[region] = avg;
    const raw = avg / baseline[region];
    const clampedRaw = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
    if (clampedRaw !== raw) clamped.add(region);
    scales[region] = drawingScale(region, raw);
  }
  return { scales, driven, actualCm, firstPomId, clamped };
}

/* ── geometry: one shared layout consumed by both the silhouette and the
   on-figure callouts, so a label can never point at a stale coordinate ── */

const REGIONS_TOP_TO_BOTTOM: readonly SimulationRegion[] = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'inseam', 'thigh', 'length',
];
/** Which side of the figure each region's callout column lives in — chosen
 * so every region on one side already sits at a different body height,
 * never so two callouts fight for the same row. */
const CALLOUT_SIDE: Record<SimulationRegion, 'left' | 'right'> = {
  neck: 'right', shoulder: 'right', chest: 'right', waist: 'right', hip: 'right',
  length: 'left', sleeve: 'left', thigh: 'left', inseam: 'left',
};

/** Which regions belong to each optional Upper Body / Bottom section — used
 * only to DIM the other group's callouts and legend rows when a section is
 * active (never to hide or disable them; see the panel's own comment).
 * `length` is deliberately in neither set: a garment's "length" measurement
 * is genuinely ambiguous between a jacket's body length and a trouser's
 * length, and guessing one convention over the other would be exactly the
 * kind of unverified industry-convention guess CLAUDE.md says not to make. */
const UPPER_REGIONS: ReadonlySet<SimulationRegion> = new Set(['neck', 'shoulder', 'chest', 'waist', 'sleeve']);
const BOTTOM_REGIONS: ReadonlySet<SimulationRegion> = new Set(['hip', 'inseam', 'thigh']);

/** Front-view WIDTH → approximate front-to-back DEPTH, fixed constants —
 * a schematic approximation for the side silhouette, never measured data.
 * Shoulders are far shallower front-to-back than side-to-side; a bust/chest
 * is relatively deep; thighs are closer to round. */
const DEPTH_RATIO: Record<SimulationRegion, number> = {
  neck: 0.86, shoulder: 0.46, chest: 0.78, waist: 0.72, hip: 0.78,
  sleeve: 1, inseam: 1, thigh: 0.9, length: 1,
};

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
  /** Where the pelvis closes and the legs begin. Driven by torso length, so
   * a longer body starts its legs lower — never by inseam, which changes how
   * long they are from here down. */
  legTopY: number;
  kneeY: number; ankleY: number; footY: number;
  thighW: number; kneeW: number; calfW: number; ankleW: number;
  /** Forward extent and thickness of the foot. Driven by body KIND alone and
   * never by a measured value — see their assignment. */
  footLen: number; footW: number;
  elbowY: number; wristY: number;
  upperArmW: number; elbowW: number; wristW: number;
  /** Horizontal centre of one leg and one arm, on the RIGHT half. */
  legCx: number; armShoulderX: number; armElbowX: number; armWristX: number;
  /** Per-region anchor points on the RIGHT half of the figure — mirrored
   * for the left, used both to draw the silhouette and to aim a callout
   * leader line at the true edge of the body. */
  anchor: Record<SimulationRegion, { x: number; y: number }>;
}

const HEAD_RX: Record<SimulationBodyKind, number> = { man: 13, woman: 12.2, kid: 12.4 };

function buildFigure(
  scales: Record<SimulationRegion, number>, ratios: Record<SimulationRegion, number>,
  view: 'front' | 'side', kind: SimulationBodyKind,
): Figure {
  const cx = 100;
  const half = (region: SimulationRegion, artConstant: number): number => {
    const full = artConstant * ratios[region] * scales[region];
    return view === 'front' ? full / 2 : (full * DEPTH_RATIO[region]) / 2;
  };

  const headRX = HEAD_RX[kind];
  const headRY = headRX * 1.18;
  const headCy = 8 + headRY;

  // The head's own ellipse reaches to headCy + headRY, so a neck that starts
  // level with the chin is entirely hidden behind it. It starts higher and
  // runs longer, so a real length of it shows between jaw and shoulder.
  const neckTop = headCy + headRY * 0.68;
  const neckH = 13 * ratios.length;
  const neckTopW = half('neck', 14) * 2;
  const neckBaseW = half('neck', 19) * 2;

  const shoulderY = neckTop + neckH;
  const shoulderW = half('shoulder', 52) * 2;
  const torsoH = 64 * ratios.length * scales.length;
  const chestY = shoulderY + torsoH * 0.26;
  const chestW = half('chest', 47) * 2;
  const waistY = shoulderY + torsoH * 0.58;
  const waistW = half('waist', 36) * 2;
  const hipY = shoulderY + torsoH;
  const hipW = half('hip', 48) * 2;

  // The pelvis closes below the hip line; that is where a leg starts.
  const legTopY = hipY + 15 * ratios.length;
  const legH = 86 * ratios.inseam * scales.inseam;
  const kneeY = legTopY + legH * 0.5;
  const ankleY = legTopY + legH;
  const footY = ankleY + 6;

  const thighW = half('thigh', 19) * 2;
  // A knee and a calf follow their thigh — deliberate anatomy, and the only
  // measured value allowed below the hip.
  const kneeW = thighW * 0.72;
  const calfW = thighW * 0.62;
  const ankleW = thighW * 0.42;
  /**
   * FEET ARE NOT SIZED BY ANY MEASUREMENT. They were once derived from
   * `thighW`, so widening a thigh silently grew the shoes. Nothing in a
   * garment spec measures a foot, so these scale with the body KIND alone.
   */
  const footLen = (view === 'front' ? 14 : 30) * ratios.inseam;
  const footW = (view === 'front' ? 13 : 7) * ratios.inseam;

  const sleeveLen = 74 * ratios.sleeve * scales.sleeve;
  const elbowY = shoulderY + sleeveLen * 0.46;
  const wristY = shoulderY + sleeveLen;
  const armKindScale = Math.max(0.62, Math.min(1.05, ratios.sleeve));
  const upperArmW = 9.2 * armKindScale;
  const elbowW = 6.9 * armKindScale;
  const wristW = 4.8 * armKindScale;

  // An arm hangs just OUTSIDE the torso edge, not inside it. The old figure
  // seated the shoulder joint at shoulderW/2 - 9, which for a 52-wide
  // shoulder against a 47-wide chest put the whole limb behind the torso.
  const armShoulderX = cx + shoulderW / 2 - upperArmW * 0.45;
  const armElbowX = cx + shoulderW / 2 + 0.5;
  const armWristX = cx + shoulderW / 2 + 2;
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

  const anchor: Record<SimulationRegion, { x: number; y: number }> = {
    neck: { x: cx + neckBaseW / 2, y: neckTop + neckH * 0.55 },
    shoulder: { x: cx + shoulderW / 2, y: shoulderY },
    chest: { x: cx + chestW / 2, y: chestY },
    waist: { x: cx + waistW / 2, y: waistY },
    hip: { x: cx + hipW / 2, y: hipY },
    sleeve: { x: armElbowX + elbowW / 2, y: elbowY },
    thigh: { x: legCx + thighW / 2, y: legTopY + legH * 0.2 },
    inseam: { x: legCx, y: ankleY },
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
    legTopY, kneeY, ankleY, footY, thighW, kneeW, calfW, ankleW, footLen, footW,
    elbowY, wristY, upperArmW, elbowW, wristW,
    legCx, armShoulderX, armElbowX, armWristX, anchor,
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
  };

  return (
    <g className="bodysim__circumference-guides" aria-hidden="true">
      {(['neck', 'chest', 'waist', 'hip', 'thigh'] as const).map((region) => {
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
  view: 'front' | 'side'; scales: Record<SimulationRegion, number>; ratios: Record<SimulationRegion, number>;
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
   * Widths already become depths through DEPTH_RATIO, but a profile also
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
  const shaping = kind === 'woman' ? 1.35 : kind === 'kid' ? 0.5 : 1;
  const waistPull = (f.chestW / 2 - f.waistW / 2) * 0.18 * shaping;
  const hipFlare = (f.hipW / 2 - f.waistW / 2) * 0.12 * shaping;
  const underarmY = f.shoulderY + (f.chestY - f.shoulderY) * 0.62;
  const abdomenY = f.waistY + (f.hipY - f.waistY) * 0.48;
  const abdomenHalfW = (f.waistW * 0.58 + f.hipW * 0.42) / 2;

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
    { x: cx + f.chestW * 0.47, y: underarmY },
    { x: cx + f.chestW / 2, y: f.chestY },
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
    const cp1 = `${nx + (dx - nx) * 0.5} ${f.shoulderY - 5}`;
    const cp2 = `${dx - side * 1.5} ${f.shoulderY - 2}`;
    return back
      ? `C ${cp2}, ${cp1}, ${nx} ${f.shoulderY - 4}`
      : `C ${cp1}, ${cp2}, ${dx} ${f.shoulderY + 3}`;
  };

  const outerX = f.legCx + f.thighW / 2;
  const crotchY = f.legTopY + 5;

  const profileTorsoD = (): string => {
    const back = [
      { x: cx - f.neckBaseW * 0.36, y: f.shoulderY - 4 },
      { x: cx - f.shoulderW * 0.18, y: f.shoulderY + 5 },
      { x: cx - f.chestW * 0.32, y: f.chestY },
      { x: cx - f.waistW * 0.28, y: f.waistY },
      { x: cx - f.hipW * 0.46, y: f.hipY },
      { x: cx - f.thighW * 0.34, y: f.legTopY + 4 },
    ];
    const front = [
      { x: cx + f.neckBaseW * 0.40, y: f.shoulderY - 4 },
      { x: cx + f.chestW * 0.40, y: f.shoulderY + 9 },
      { x: cx + f.chestW * 0.54, y: f.chestY },
      { x: cx + f.waistW * 0.52, y: f.waistY },
      { x: cx + f.hipW * 0.50, y: f.hipY },
      { x: cx + f.thighW * 0.44, y: f.legTopY + 4 },
    ];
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

  const neckD = taperedLimb([
    { x: cx, y: f.neckTop - 2, hw: f.neckTopW / 2 },
    { x: cx, y: f.shoulderY + 2, hw: f.neckBaseW / 2 },
  ], 'flat');

  const fillUrl = `url(#${gradientId})`;

  const fittedTopD = profile ? [
    `M ${cx - f.shoulderW * 0.12} ${f.shoulderY + 4}`,
    `C ${cx - f.chestW * 0.32} ${f.chestY - 2}, ${cx - f.waistW * 0.26} ${f.waistY - 8}, ${cx - f.waistW * 0.24} ${f.waistY + 4}`,
    `C ${cx + f.waistW * 0.42} ${f.waistY + 8}, ${cx + f.chestW * 0.50} ${f.chestY - 2}, ${cx + f.chestW * 0.38} ${f.shoulderY + 8}`,
    `C ${cx + f.chestW * 0.22} ${f.shoulderY + 3}, ${cx + f.shoulderW * 0.05} ${f.shoulderY + 2}, ${cx - f.shoulderW * 0.12} ${f.shoulderY + 4}`,
    'Z',
  ].join(' ') : [
    `M ${cx - f.shoulderW * 0.36} ${f.shoulderY + 6}`,
    `C ${cx - f.chestW * 0.48} ${f.chestY - 1}, ${cx - f.waistW * 0.40} ${f.waistY - 5}, ${cx - f.waistW * 0.46} ${f.waistY + 5}`,
    `C ${cx - f.waistW * 0.18} ${f.waistY + 10}, ${cx + f.waistW * 0.18} ${f.waistY + 10}, ${cx + f.waistW * 0.46} ${f.waistY + 5}`,
    `C ${cx + f.waistW * 0.40} ${f.waistY - 5}, ${cx + f.chestW * 0.48} ${f.chestY - 1}, ${cx + f.shoulderW * 0.36} ${f.shoulderY + 6}`,
    `C ${cx + f.shoulderW * 0.10} ${f.shoulderY + 2}, ${cx - f.shoulderW * 0.10} ${f.shoulderY + 2}, ${cx - f.shoulderW * 0.36} ${f.shoulderY + 6}`,
    'Z',
  ].join(' ');

  const leggingsD = profile ? [
    `M ${cx - f.hipW * 0.36} ${f.hipY - 1}`,
    `C ${cx - f.hipW * 0.34} ${f.legTopY + 8}, ${f.legCx - f.thighW * 0.38} ${f.kneeY - 6}, ${f.legCx - f.kneeW * 0.28} ${f.kneeY}`,
    `C ${f.legCx - f.calfW * 0.24} ${f.kneeY + 12}, ${f.legCx - f.ankleW * 0.22} ${f.ankleY - 2}, ${f.legCx - f.ankleW * 0.22} ${f.ankleY}`,
    `L ${f.legCx + f.ankleW * 0.28} ${f.ankleY}`,
    `C ${f.legCx + f.calfW * 0.30} ${f.kneeY + 12}, ${f.legCx + f.thighW * 0.48} ${f.legTopY + 8}, ${cx + f.hipW * 0.42} ${f.hipY - 1}`,
    'Z',
  ].join(' ') : [
    `M ${cx - f.hipW * 0.46} ${f.hipY - 2}`,
    `C ${cx - f.hipW * 0.46} ${f.legTopY + 3}, ${cx - f.thighW * 0.52} ${f.legTopY + 2}, ${cx - f.thighW * 0.30} ${f.legTopY + 9}`,
    `L ${f.legCx - f.thighW * 0.55} ${f.legTopY + 4}`,
    `C ${f.legCx - f.thighW * 0.48} ${f.kneeY - 6}, ${f.legCx - f.calfW * 0.44} ${f.kneeY + 12}, ${f.legCx - f.ankleW * 0.45} ${f.ankleY}`,
    `L ${f.legCx + f.ankleW * 0.45} ${f.ankleY}`,
    `C ${f.legCx + f.calfW * 0.44} ${f.kneeY + 12}, ${f.legCx + f.thighW * 0.48} ${f.kneeY - 6}, ${f.legCx + f.thighW * 0.55} ${f.legTopY + 4}`,
    `L ${cx + f.thighW * 0.30} ${f.legTopY + 9}`,
    `C ${cx + f.thighW * 0.52} ${f.legTopY + 2}, ${cx + f.hipW * 0.46} ${f.legTopY + 3}, ${cx + f.hipW * 0.46} ${f.hipY - 2}`,
    'Z',
  ].join(' ');

  const leg = (side: 1 | -1): React.ReactElement => {
    const x = cx + side * (f.legCx - cx);
    const toeDir = profile ? 1 : side;
    return (
      <g key={`leg${side}`}>
        <path
          d={taperedLimb([
            { x, y: f.legTopY - 8, hw: f.thighW / 2 },
            { x, y: f.kneeY, hw: f.kneeW / 2 },
            { x, y: f.kneeY + (f.ankleY - f.kneeY) * 0.35, hw: f.calfW / 2 },
            { x, y: f.ankleY, hw: f.ankleW / 2 },
          ], 'flat')}
          style={{ fill: fillUrl }} className="bodysim__leg"
        />
        {/* A foot is close to horizontal and wider than the ankle, so it is
            its own shape rather than the leg's capsule continued — a
            leg-angled capsule cannot read as a shoe. */}
        <path
          d={`M ${x - f.footW / 2} ${f.ankleY}
              L ${x + toeDir * f.footLen} ${f.ankleY + f.footY - f.ankleY - 1}
              Q ${x + toeDir * (f.footLen + 2)} ${f.footY + 1}, ${x + toeDir * (f.footLen - 2)} ${f.footY + 1}
              L ${x - f.footW / 2 - (profile ? 5 : 1)} ${f.footY + 1}
              Q ${x - f.footW / 2 - (profile ? 5 : 1)} ${f.ankleY + 1}, ${x - f.footW / 2} ${f.ankleY} Z`}
          style={{ fill: fillUrl }} className="bodysim__foot"
        />
      </g>
    );
  };

  const arm = (side: 1 | -1): React.ReactElement => {
    const sx = cx + side * (f.armShoulderX - cx);
    const ex = cx + side * (f.armElbowX - cx);
    const wx = cx + side * (f.armWristX - cx);
    return (
      <g key={`arm${side}`}>
        <path
          d={taperedLimb([
            { x: sx, y: f.shoulderY + 1, hw: f.upperArmW / 2 },
            { x: ex, y: f.elbowY, hw: f.elbowW / 2 },
            { x: wx, y: f.wristY, hw: f.wristW / 2 },
          ], 'flat')}
          style={{ fill: fillUrl }} className="bodysim__arm"
        />
        {/* A hand, tapering closed — not a circle stuck on the end. */}
        <path
          d={taperedLimb([
            { x: wx, y: f.wristY - 1, hw: f.wristW / 2 },
            { x: wx, y: f.wristY + f.wristW * 0.7, hw: f.wristW * 0.62 },
            { x: wx, y: f.wristY + f.wristW * 1.9, hw: f.wristW * 0.42 },
          ], 'cap')}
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
    : `M ${cx} ${f.headCy - f.headRY}
       C ${cx - f.headRX * 0.72} ${f.headCy - f.headRY}, ${cx - f.headRX * 0.94} ${f.headCy - f.headRY * 0.42}, ${cx - f.headRX * 0.86} ${f.headCy + f.headRY * 0.12}
       C ${cx - f.headRX * 0.78} ${f.headCy + f.headRY * 0.60}, ${cx - f.headRX * 0.42} ${f.headCy + f.headRY * 0.92}, ${cx} ${f.headCy + f.headRY}
       C ${cx + f.headRX * 0.42} ${f.headCy + f.headRY * 0.92}, ${cx + f.headRX * 0.78} ${f.headCy + f.headRY * 0.60}, ${cx + f.headRX * 0.86} ${f.headCy + f.headRY * 0.12}
       C ${cx + f.headRX * 0.94} ${f.headCy - f.headRY * 0.42}, ${cx + f.headRX * 0.72} ${f.headCy - f.headRY}, ${cx} ${f.headCy - f.headRY} Z`;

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
        {arm(1)}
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
        <path d={leggingsD} className="bodysim__leggings" />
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
            : `M ${cx - f.headRX * 0.72} ${f.headCy - f.headRY * 0.34}
               C ${cx - f.headRX * 0.36} ${f.headCy - f.headRY * 1.05}, ${cx + f.headRX * 0.36} ${f.headCy - f.headRY * 1.05}, ${cx + f.headRX * 0.72} ${f.headCy - f.headRY * 0.34}
               M ${cx - f.headRX * 0.78} ${f.headCy - f.headRY * 0.06}
               C ${cx - f.headRX * 0.50} ${f.headCy + f.headRY * 0.70}, ${cx + f.headRX * 0.50} ${f.headCy + f.headRY * 0.70}, ${cx + f.headRX * 0.78} ${f.headCy - f.headRY * 0.06}`}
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
        </g>
      </g>
      <CircumferenceGuides driven={driven} f={f} />
      {selectedRegion !== null ? <MeasurementBand region={selectedRegion} f={f} /> : null}
    </svg>
  );
}

const REGION_LABEL: Record<SimulationRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', waist: 'Waist', hip: 'Hip',
  sleeve: 'Sleeve', inseam: 'Inseam', thigh: 'Thigh', length: 'Length',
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
  scales: Record<SimulationRegion, number>;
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
