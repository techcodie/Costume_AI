/**
 * The body simulation panel — a SCHEMATIC croquis, not a mannequin asset.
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
 * Each schematic region (chest, waist, hip, shoulder, sleeve, inseam, neck,
 * thigh, garment length) has a BASELINE centimetre value per body kind
 * (`BASELINES` below — ordinary sizing-chart figures, not measured from
 * anyone real). A POM drives a region when either `pom.pomBodyRegion` says
 * so, or, absent a tag, its NAME contains that region's word. The region's
 * CURRENT value divided by its baseline is the scale factor; the figure
 * below computes real coordinates from those factors on every render.
 *
 * `BASELINES`, `REGION_WORDS`, `regionFor`, `regionRatio`, `MIN_SCALE`,
 * `MAX_SCALE`, and the scale-averaging arithmetic in `computeScales` are
 * BYTE-IDENTICAL to the previous version of this file — this redesign only
 * touches how the numbers get DRAWN, never how they get CALCULATED. See
 * `regionRatio`'s own comment for why a driven region's geometry stays
 * kind-independent (a real 48cm chest draws the same width under Men,
 * Women, or Kids) — confirmed as the intended behaviour, not changed here.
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
 * narrower. `DEPTH_RATIO` (below) turns each region's WIDTH into an
 * approximate front-to-back DEPTH via fixed constants, clearly labelled as
 * a schematic approximation in this comment and in the panel's own
 * disclaimer text — this codebase has no measured depth data, and nothing
 * here claims otherwise.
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

import { useId, useMemo, useState } from 'react';

import type { BodyRegion, SimulationBodyKind, SpecificationPom, SpecificationSection } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

const BODY_KINDS: readonly SimulationBodyKind[] = ['man', 'woman', 'kid'];

/** Ordinary sizing-chart figures for an "average" adult/child build, in
 * centimetres — NOT measured from any real person or asset. */
const BASELINES: Record<SimulationBodyKind, Record<BodyRegion, number>> = {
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

const REGION_WORDS: Record<BodyRegion, readonly string[]> = {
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

/** Which region a POM drives: its own tag first, then a name-word fallback. */
function regionFor(pom: SpecificationPom): BodyRegion | null {
  if (pom.pomBodyRegion !== null) return pom.pomBodyRegion;
  const name = (pom.pomName ?? '').toLowerCase();
  if (name === '') return null;
  for (const [region, words] of Object.entries(REGION_WORDS) as [BodyRegion, readonly string[]][]) {
    if (words.some((w) => name.includes(w))) return region;
  }
  return null;
}

/** Every region's ratio to MAN'S OWN baseline for that same region — see
 * this file's header comment for the full reasoning; unchanged. */
function regionRatio(baseline: Record<BodyRegion, number>, region: BodyRegion): number {
  return baseline[region] / BASELINES.man[region];
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;

interface ScaleResult {
  scales: Record<BodyRegion, number>;
  driven: Set<BodyRegion>;
  actualCm: Partial<Record<BodyRegion, number>>;
  /** Which POM to select if the user clicks this region's callout — the
   * FIRST pom driving it, when several average into one region. Purely
   * additive over the previous return shape; the arithmetic above it is
   * untouched. */
  firstPomId: Partial<Record<BodyRegion, string>>;
  /** Regions whose real value sits outside [MIN_SCALE, MAX_SCALE] — shown
   * so the user knows a callout's LINE reflects a clamped drawing, never
   * hidden silently. The legend's and callout's NUMBER is never clamped. */
  clamped: Set<BodyRegion>;
}

function computeScales(
  poms: SpecificationPom[], baseSizeLabel: string, baseline: Record<BodyRegion, number>,
): ScaleResult {
  const sums: Partial<Record<BodyRegion, { total: number; count: number; firstPomId: string }>> = {};
  for (const pom of poms) {
    const region = regionFor(pom);
    if (region === null) continue;
    const valueCm = pom.values[baseSizeLabel]?.valueCm ?? pom.baseValueCm;
    const entry = sums[region] ?? { total: 0, count: 0, firstPomId: pom.id };
    entry.total += valueCm;
    entry.count += 1;
    sums[region] = entry;
  }
  const scales = {} as Record<BodyRegion, number>;
  const actualCm: Partial<Record<BodyRegion, number>> = {};
  const driven = new Set<BodyRegion>();
  const firstPomId: Partial<Record<BodyRegion, string>> = {};
  const clamped = new Set<BodyRegion>();
  for (const region of Object.keys(baseline) as BodyRegion[]) {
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
    const clampedScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
    if (clampedScale !== raw) clamped.add(region);
    scales[region] = clampedScale;
  }
  return { scales, driven, actualCm, firstPomId, clamped };
}

/* ── geometry: one shared layout consumed by both the silhouette and the
   on-figure callouts, so a label can never point at a stale coordinate ── */

const REGIONS_TOP_TO_BOTTOM: readonly BodyRegion[] = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'inseam', 'thigh', 'length',
];
/** Which side of the figure each region's callout column lives in — chosen
 * so every region on one side already sits at a different body height,
 * never so two callouts fight for the same row. */
const CALLOUT_SIDE: Record<BodyRegion, 'left' | 'right'> = {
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
const UPPER_REGIONS: ReadonlySet<BodyRegion> = new Set(['neck', 'shoulder', 'chest', 'waist', 'sleeve']);
const BOTTOM_REGIONS: ReadonlySet<BodyRegion> = new Set(['hip', 'inseam', 'thigh']);

/** Front-view WIDTH → approximate front-to-back DEPTH, fixed constants —
 * a schematic approximation for the side silhouette, never measured data.
 * Shoulders are far shallower front-to-back than side-to-side; a bust/chest
 * is relatively deep; thighs are closer to round. */
const DEPTH_RATIO: Record<BodyRegion, number> = {
  neck: 0.8, shoulder: 0.42, chest: 0.58, waist: 0.62, hip: 0.58,
  sleeve: 1, inseam: 1, thigh: 0.82, length: 1,
};

interface Figure {
  cx: number;
  headCy: number; headRX: number; headRY: number;
  neckTop: number; neckH: number; neckTopW: number; neckBaseW: number;
  shoulderY: number; shoulderW: number;
  chestY: number; chestW: number;
  waistY: number; waistW: number;
  hipY: number; hipW: number;
  legTopY: number; kneeY: number; ankleY: number; footY: number;
  thighW: number; calfW: number;
  /** Forward extent and thickness of the foot. Deliberately driven by the
   * body KIND alone and never by a measured value — see their assignment. */
  footLen: number; footW: number;
  elbowY: number; wristY: number;
  upperArmW: number; forearmW: number;
  /** Per-region anchor points on the RIGHT half of the figure — mirrored
   * for the left, used both to draw the silhouette and to aim a callout
   * leader line at the true edge of the body. */
  anchor: Record<BodyRegion, { x: number; y: number }>;
}

/**
 * One layout function for BOTH views. `depth` toggles whether a region's
 * horizontal half-extent is its front-view WIDTH/2 (view: 'front') or its
 * approximated DEPTH/2 (view: 'side') — every Y-coordinate (which region
 * sits at which height) is identical between views, because height comes
 * from `length`/`inseam`, never from which way the figure is facing.
 */
function buildFigure(scales: Record<BodyRegion, number>, ratios: Record<BodyRegion, number>, view: 'front' | 'side'): Figure {
  const cx = 100;
  const half = (region: BodyRegion, artConstant: number): number => {
    const full = artConstant * ratios[region] * scales[region];
    return view === 'front' ? full / 2 : (full * DEPTH_RATIO[region]) / 2;
  };

  const headBuild = (ratios.neck + ratios.shoulder + ratios.chest) / 3;
  const headRX = 15 * Math.sqrt(headBuild);
  const headRY = headRX * 1.15;
  const headCy = 30;

  const neckTop = headCy + headRY * 0.75;
  const neckH = 11;
  const neckTopW = half('neck', 9) * 1.4;
  const neckBaseW = half('neck', 13) * 1.4;

  const shoulderY = neckTop + neckH;
  const shoulderW = half('shoulder', 52) * 2;
  const chestY = shoulderY + 14;
  const chestW = half('chest', 47) * 2;
  const torsoH = 62 * ratios.length * scales.length;
  const waistY = shoulderY + torsoH * 0.56;
  const waistW = half('waist', 36) * 2;
  const hipY = shoulderY + torsoH;
  const hipW = half('hip', 48) * 2;

  const legTopY = hipY + 4;
  const legH = 86 * ratios.inseam * scales.inseam;
  const kneeY = legTopY + legH * 0.52;
  const ankleY = legTopY + legH;
  const footY = ankleY + 7;
  const thighW = half('thigh', 19) * 2;
  // A calf follows its thigh — that coupling is deliberate anatomy, and the
  // only measured value allowed to reach below the knee.
  const calfW = thighW * 0.62;
  /**
   * FEET ARE NOT SIZED BY ANY MEASUREMENT. They used to be derived from
   * `thighW`, so widening a thigh silently grew the shoes — the one place a
   * region reached outside its own anatomy, and precisely what "changing one
   * measurement must not alter another" rules out. Nothing in a garment spec
   * measures a foot, so these scale with the body KIND (via `ratios`, which
   * no POM can touch) and hold still while every measurement changes around
   * them. The constants reproduce the proportions the old expressions
   * happened to produce at Man's defaults, so the drawing is unchanged.
   */
  const footLen = (view === 'front' ? 14 : 32) * ratios.inseam;
  const footW = (view === 'front' ? 14 : 7.3) * ratios.inseam;

  // 60, not a longer figure — a hanging arm's wrist reaches roughly to the
  // upper thigh, clearly above where the legs themselves begin (~66 units
  // down at Man's default proportions), not down at hip/crotch level.
  const sleeveLen = 60 * ratios.sleeve * scales.sleeve;
  const elbowY = shoulderY + sleeveLen * 0.52;
  const wristY = shoulderY + sleeveLen;
  const upperArmW = shoulderW * 0.24;
  const forearmW = shoulderW * 0.18;

  const anchor: Record<BodyRegion, { x: number; y: number }> = {
    neck: { x: cx + neckBaseW / 2, y: neckTop + neckH * 0.6 },
    shoulder: { x: cx + shoulderW / 2, y: shoulderY },
    chest: { x: cx + chestW / 2, y: chestY },
    waist: { x: cx + waistW / 2, y: waistY },
    hip: { x: cx + hipW / 2, y: hipY },
    sleeve: { x: cx + shoulderW / 2 + 6, y: elbowY },
    thigh: { x: cx + hipW / 4 + thighW / 2, y: legTopY + legH * 0.22 },
    inseam: { x: cx + hipW / 4, y: ankleY },
    length: { x: cx + hipW / 2, y: (shoulderY + hipY) / 2 },
  };

  return {
    cx, headCy, headRX, headRY, neckTop, neckH, neckTopW, neckBaseW,
    shoulderY, shoulderW, chestY, chestW, waistY, waistW, hipY, hipW,
    legTopY, kneeY, ankleY, footY, thighW, calfW, footLen, footW,
    elbowY, wristY, upperArmW, forearmW, anchor,
  };
}

/** One rounded capsule between two joints, rotated to the real angle
 * between them — the building block both arms and legs use for a segment
 * that actually tapers and bends at a joint, instead of one stroked line. */
function Capsule({
  x1, y1, x2, y2, width, className, fill,
}: {
  x1: number; y1: number; x2: number; y2: number; width: number; className: string; fill: string;
}): React.ReactElement {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  return (
    <rect
      x={midX - length / 2 - width / 2} y={midY - width / 2}
      width={length + width} height={width} rx={width / 2}
      transform={`rotate(${angleDeg} ${midX} ${midY})`}
      className={className} style={{ fill }}
    />
  );
}

/**
 * THE SELECTED REGION, DRAWN AS THE MEASUREMENT IT IS.
 *
 * Chest, waist, hip and shoulder all share ONE torso path, so stroking that
 * path says "the torso" and not which of the four is meant — it was doing
 * exactly that for chest. A girth is a span across the body at a height, and
 * a length is a span down it, so that is what this draws: an accent rule
 * with end ticks, at the selected region's own coordinates, spanning its own
 * extent. It is the convention a tailoring diagram already uses, it reads
 * unambiguously for all nine regions, and it never touches a shared shape.
 */
function MeasurementBand({ region, f }: { region: BodyRegion; f: Figure }): React.ReactElement | null {
  const { cx } = f;
  const legCx = cx + f.hipW / 4;

  /** Girths: a horizontal span at one height, given as half-width. */
  const across: Partial<Record<BodyRegion, { y: number; half: number; centre: number }>> = {
    neck: { y: f.neckTop + f.neckH * 0.6, half: f.neckBaseW / 2, centre: cx },
    shoulder: { y: f.shoulderY, half: f.shoulderW / 2, centre: cx },
    chest: { y: f.chestY, half: f.chestW / 2, centre: cx },
    waist: { y: f.waistY, half: f.waistW / 2, centre: cx },
    hip: { y: f.hipY, half: f.hipW / 2, centre: cx },
    thigh: { y: f.anchor.thigh.y, half: f.thighW / 2, centre: legCx },
  };
  /** Lengths: a vertical span down one line. */
  const along: Partial<Record<BodyRegion, { x: number; y1: number; y2: number }>> = {
    sleeve: { x: cx + f.shoulderW / 2 + 6, y1: f.shoulderY, y2: f.wristY },
    inseam: { x: legCx, y1: f.legTopY, y2: f.ankleY },
    length: { x: cx + f.hipW / 2 + 5, y1: f.shoulderY, y2: f.hipY },
  };

  const girth = across[region];
  if (girth !== undefined) {
    const x1 = girth.centre - girth.half;
    const x2 = girth.centre + girth.half;
    return (
      <g className="bodysim__band" data-testid={`bodysim-band-${region}`} data-band="across">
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

function Silhouette({
  view, scales, ratios, selectedRegion, kind,
}: {
  view: 'front' | 'side'; scales: Record<BodyRegion, number>; ratios: Record<BodyRegion, number>;
  selectedRegion: BodyRegion | null;
  kind: SimulationBodyKind;
}): React.ReactElement {
  const gradientId = useId();
  const shadowId = useId();
  const f = buildFigure(scales, ratios, view);
  const { cx } = f;

  /**
   * A cubic-bezier bulge between two width anchors — the torso's real
   * curve-drawing primitive. `bulge` is a horizontal offset applied at the
   * 1/3 and 2/3 points along the segment, in the direction `side` faces
   * (+1 = right half of the body, -1 = left): positive bulges OUTWARD
   * (a chest or hip curving out), negative pulls INWARD (a waist taper).
   * This is what makes the silhouette read as a body instead of a polygon.
   */
  function bulgeCurve(x1: number, y1: number, x2: number, y2: number, bulge: number, side: 1 | -1): string {
    const cp1x = x1 + side * bulge;
    const cp1y = y1 + (y2 - y1) * 0.33;
    const cp2x = x2 + side * bulge;
    const cp2y = y1 + (y2 - y1) * 0.67;
    return `C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${x2} ${y2}`;
  }

  const shoulderRX = cx + f.shoulderW / 2;
  const shoulderLX = cx - f.shoulderW / 2;
  const chestRX = cx + f.chestW / 2;
  const chestLX = cx - f.chestW / 2;
  const waistRX = cx + f.waistW / 2;
  const waistLX = cx - f.waistW / 2;
  const hipRX = cx + f.hipW / 2;
  const hipLX = cx - f.hipW / 2;
  // Curve INTENSITY (never width — width stays purely `scales`-driven) varies
  // by kind, matching the brief's own language: Women read with a clearly
  // deeper waist indentation, Men read straighter through the torso, Kids
  // stay closer to a soft tube (no adult waist shaping yet). This is a pure
  // art constant on the bezier control points, same category as
  // bulgeChest/Waist/Hip already were — it never touches BASELINES, ratios,
  // or scales, so a measured value still drives width exactly as before.
  const curveKind = kind === 'woman' ? 1.4 : kind === 'kid' ? 0.55 : 0.85;
  const bulgeChest = 5 * curveKind;
  const bulgeWaist = -6 * curveKind;
  const bulgeHip = 7 * curveKind;

  const torsoD = [
    `M ${shoulderRX} ${f.shoulderY}`,
    bulgeCurve(shoulderRX, f.shoulderY, chestRX, f.chestY, bulgeChest, 1),
    bulgeCurve(chestRX, f.chestY, waistRX, f.waistY, bulgeWaist, 1),
    bulgeCurve(waistRX, f.waistY, hipRX, f.hipY, bulgeHip, 1),
    `L ${hipLX} ${f.hipY}`,
    bulgeCurve(hipLX, f.hipY, waistLX, f.waistY, bulgeHip, -1),
    bulgeCurve(waistLX, f.waistY, chestLX, f.chestY, bulgeWaist, -1),
    bulgeCurve(chestLX, f.chestY, shoulderLX, f.shoulderY, bulgeChest, -1),
    'Z',
  ].join(' ');

  const neckD = `M ${cx - f.neckTopW / 2} ${f.neckTop}
    L ${cx + f.neckTopW / 2} ${f.neckTop}
    L ${cx + f.neckBaseW / 2} ${f.neckTop + f.neckH + 3}
    L ${cx - f.neckBaseW / 2} ${f.neckTop + f.neckH + 3} Z`;

  const legTopWidth = view === 'side' ? f.thighW * 1.15 : f.thighW;
  const footForward = f.footLen;
  const fillUrl = `url(#${gradientId})`;

  const leg = (side: 1 | -1): React.ReactElement => {
    const hipAnchorX = cx + side * (f.hipW / 4);
    const kneeX = hipAnchorX + (view === 'side' ? f.footLen * 0.15 : 0);
    const ankleX = hipAnchorX + (view === 'side' ? f.footLen * 0.1 : 0);
    // The foot is deliberately NOT another rotated capsule continuing the
    // leg's own angle — a shoe silhouette is close to horizontal and WIDER
    // than the ankle, which a leg-angled capsule can't read as. It gets its
    // own near-flat rect instead.
    const footWidth = f.footW;
    return (
      <g key={side}>
        <Capsule x1={hipAnchorX} y1={f.legTopY - 6} x2={kneeX} y2={f.kneeY} width={legTopWidth} className="bodysim__thigh" fill={fillUrl} />
        <Capsule x1={kneeX} y1={f.kneeY} x2={ankleX} y2={f.ankleY} width={f.calfW} className="bodysim__calf" fill={fillUrl} />
        <Capsule
          x1={ankleX} y1={f.ankleY} x2={ankleX + side * footForward} y2={f.ankleY + (view === 'side' ? 4 : 2)}
          width={footWidth} className="bodysim__foot" fill={fillUrl}
        />
      </g>
    );
  };

  const arm = (side: 1 | -1): React.ReactElement => {
    const shoulderX = cx + side * (f.shoulderW / 2 - 9);
    const elbowX = shoulderX + side * 15;
    const wristX = elbowX - side * 3;
    return (
      <g key={side}>
        <Capsule x1={shoulderX} y1={f.shoulderY} x2={elbowX} y2={f.elbowY} width={f.upperArmW} className="bodysim__upper-arm" fill={fillUrl} />
        <Capsule x1={elbowX} y1={f.elbowY} x2={wristX} y2={f.wristY} width={f.forearmW} className="bodysim__forearm" fill={fillUrl} />
        <circle cx={wristX} cy={f.wristY + 2} r={f.forearmW * 0.6} className="bodysim__hand" />
      </g>
    );
  };

  const fillStyle = { fill: fillUrl };
  const shineCx = cx - f.chestW / 7;
  const shineCy = f.chestY + (f.hipY - f.shoulderY) * 0.18;

  return (
    <svg
      viewBox="0 0 200 250" className="bodysim__figure" role="img"
      aria-label={`Schematic ${view}-view body silhouette`}
      data-testid="bodysim-figure"
      // The exact numbers this figure was drawn from — real computed
      // geometry, not a test fixture. Reading this beats parsing a Bezier
      // `d` string or a rotated capsule's axis-aligned bounding box, both of
      // which are implementation detail a future redraw could reasonably
      // change without the underlying measurement mapping changing at all.
      data-metrics={JSON.stringify({
        shoulderW: f.shoulderW, chestW: f.chestW, waistW: f.waistW, hipW: f.hipW,
        neckBaseW: f.neckBaseW, headRX: f.headRX, thighW: f.thighW,
        calfW: f.calfW, footLen: f.footLen, footW: f.footW,
        shoulderY: f.shoulderY, elbowY: f.elbowY, wristY: f.wristY,
        legTopY: f.legTopY, kneeY: f.kneeY, ankleY: f.ankleY,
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
          <stop offset="65%" stopColor="var(--ink-muted)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--ink-muted)" stopOpacity=".3" />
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
        cx={cx} cy={f.footY + 6} rx={30 * ((ratios.hip + ratios.shoulder) / 2)} ry={4}
        className="bodysim__ground"
      />

      <g filter={`url(#${shadowId})`}>
        {arm(-1)}
        {arm(1)}
        {leg(-1)}
        {leg(1)}
        {/* Chest, waist, hip and shoulder all share this ONE torso path, so
            it is never stroked for a selection — outlining the whole shape
            says "the torso", not which of the four is meant. It used to do
            that for chest. `MeasurementBand` below draws the selected region
            at its own coordinates instead. */}
        <path d={torsoD} style={fillStyle} className="bodysim__torso" />
        {/* A soft directional shade down one flank — a restrained cue for
            cylindrical volume, not a lighting simulation. */}
        <path d={torsoD} fill={`url(#${gradientId}-side-shade)`} className="bodysim__torso-shade" />
        <ellipse
          cx={shineCx} cy={shineCy} rx={f.chestW * 0.22} ry={(f.hipY - f.shoulderY) * 0.16}
          className="bodysim__torso-shine" fill={`url(#${gradientId}-shine)`}
        />
        {/* The neck path is NOT shared — nothing else maps to it — so
            stroking it for a neck selection names exactly one region. */}
        <path d={neckD} style={fillStyle} className={`bodysim__neck${selectedRegion === 'neck' ? ' is-selected' : ''}`} />
        <ellipse
          cx={cx} cy={f.headCy} rx={f.headRX} ry={f.headRY} style={fillStyle} className="bodysim__head"
        />
        <ellipse
          cx={cx - f.headRX * 0.3} cy={f.headCy - f.headRY * 0.35} rx={f.headRX * 0.38} ry={f.headRY * 0.32}
          className="bodysim__head-shine" fill={`url(#${gradientId}-shine)`}
        />
      </g>
      {selectedRegion !== null ? <MeasurementBand region={selectedRegion} f={f} /> : null}
    </svg>
  );
}

const REGION_LABEL: Record<BodyRegion, string> = {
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
  view, scales, ratios, driven, actualCm, clamped, unit, selectedRegion, onSelectRegion, section,
}: {
  view: 'front' | 'side';
  scales: Record<BodyRegion, number>;
  ratios: Record<BodyRegion, number>;
  driven: Set<BodyRegion>;
  actualCm: Partial<Record<BodyRegion, number>>;
  clamped: Set<BodyRegion>;
  unit: MeasurementUnit;
  selectedRegion: BodyRegion | null;
  onSelectRegion: ((region: BodyRegion) => void) | undefined;
  /** Which optional section is active, if any — only ever DIMS the other
   * group's callouts, never hides or disables a measurement that exists. */
  section: SpecificationSection | null;
}): React.ReactElement {
  const f = buildFigure(scales, ratios, view);
  const rowH = 24;
  const leftLabelX = 6;
  const rightLabelX = 194;
  const leftLeaderStartX = 40;
  const rightLeaderStartX = 160;

  const leftRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'left' && driven.has(r));
  const rightRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'right' && driven.has(r));

  const callout = (region: BodyRegion, rowIndex: number, side: 'left' | 'right'): React.ReactElement => {
    const value = actualCm[region];
    const labelY = 30 + rowIndex * rowH;
    const labelX = side === 'left' ? leftLabelX : rightLabelX;
    const leaderStartX = side === 'left' ? leftLeaderStartX : rightLeaderStartX;
    const anchorPoint = f.anchor[region];
    const mirroredAnchorX = side === 'left' ? f.cx - (anchorPoint.x - f.cx) : anchorPoint.x;
    const isSelected = selectedRegion === region;
    const textAnchor = side === 'left' ? 'start' : 'end';
    // A region is dimmed only when a section IS active and this region
    // belongs to neither its group nor is section-neutral (`length`) — every
    // measurement stays fully visible and selectable either way, this is a
    // visual emphasis cue only, never a disable.
    const isDimmed = section === 'upper' ? !UPPER_REGIONS.has(region)
      : section === 'bottom' ? !BOTTOM_REGIONS.has(region) : false;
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
        <path
          d={`M ${leaderStartX} ${labelY - 3} L ${(leaderStartX + mirroredAnchorX) / 2} ${(labelY - 3 + anchorPoint.y) / 2} L ${mirroredAnchorX} ${anchorPoint.y}`}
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
      {leftRegions.map((r, i) => callout(r, i, 'left'))}
      {rightRegions.map((r, i) => callout(r, i, 'right'))}
    </svg>
  );
}

/** Display text only — `data-testid="bodysim-kind-${k}"` and the value sent
 * to the API both stay the raw `SimulationBodyKind` ('man'/'woman'/'kid'). */
const KIND_LABEL: Record<SimulationBodyKind, string> = { man: 'Men', woman: 'Women', kid: 'Kids' };

export function BodySimulationPanel({
  bodyKind, onSelectBodyKind, poms, baseSizeLabel, sizeLabels, unit, selectedPomId, onSelectPom, section,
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
  /** The spec's own optional Upper Body / Bottom toggle — reused as-is, no
   * new field. Purely a visual emphasis cue (see `RegionAnnotations`'s doc
   * comment): every measurement stays visible whether or not this is set. */
  section?: SpecificationSection | null;
}): React.ReactElement {
  const [view, setView] = useState<'front' | 'side'>('front');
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
    const result = {} as Record<BodyRegion, number>;
    for (const region of Object.keys(baseline) as BodyRegion[]) result[region] = regionRatio(baseline, region);
    return result;
  }, [baseline]);
  const { scales, driven, actualCm, firstPomId, clamped } = useMemo(
    () => computeScales(poms, activeSize, baseline),
    [poms, activeSize, baseline],
  );

  const selectedRegion = useMemo(() => {
    if (selectedPomId === null || selectedPomId === undefined) return null;
    const pom = poms.find((p) => p.id === selectedPomId);
    return pom === undefined ? null : regionFor(pom);
  }, [poms, selectedPomId]);

  const handleSelectRegion = onSelectPom === undefined ? undefined : (region: BodyRegion): void => {
    const id = firstPomId[region];
    if (id !== undefined) onSelectPom(id);
  };

  const drivenCount = driven.size;
  const totalRegions = REGIONS_TOP_TO_BOTTOM.length;
  const hasClamped = clamped.size > 0;
  const activeSection = section ?? null;
  const isRegionDimmed = (region: BodyRegion): boolean => (
    activeSection === 'upper' ? !UPPER_REGIONS.has(region)
      : activeSection === 'bottom' ? !BOTTOM_REGIONS.has(region) : false
  );

  const measuredCount = drivenCount;
  const defaultCount = totalRegions - drivenCount;

  return (
    <div className="bodysim" data-testid="body-simulation-panel">
      <div className="bodysim__head">
        <h3 className="bodysim__title">Body Simulation</h3>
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
        <div className="bodysim__view-row" role="group" aria-label="View">
          {(['front', 'side'] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`bodysim__view${view === v ? ' is-active' : ''}`}
              aria-pressed={view === v}
              data-testid={`bodysim-view-${v}`}
              onClick={() => setView(v)}
            >
              {v === 'front' ? 'Front' : 'Side'}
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

      <div className="bodysim__stage">
        <Silhouette view={view} scales={scales} ratios={ratios} selectedRegion={selectedRegion} kind={kind} />
        <RegionAnnotations
          view={view} scales={scales} ratios={ratios} driven={driven} actualCm={actualCm} clamped={clamped}
          unit={unit} selectedRegion={selectedRegion} onSelectRegion={handleSelectRegion} section={activeSection}
        />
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
        Schematic placeholder, redrawn from this spec&rsquo;s own measurements — not an approved body asset.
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
