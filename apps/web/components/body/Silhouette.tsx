/**
 * THE CROQUIS'S SILHOUETTE — moved out of `components/BodySimulationPanel.tsx`
 * as it is (Update 5, Prompt 14a). Body-simulation work requested by
 * techcodie (Update 5, Prompt 14).
 *
 * The figure, its garment layers, the circumference guides and the selected
 * region's band, exactly as the croquis drew them: the geometry comes from
 * `lib/body-figure.ts`, which this file reads and never restates. Splitting
 * this component is not part of the move; the golden spec
 * (`tests/body-figure-golden.spec.ts`) holds its output unchanged.
 */
'use client';

import { useId } from 'react';

import type { FitProfile, GarmentType, SimulationBodyKind } from '../../lib/api';
import type { GarmentPattern, Hem } from '../../lib/garment';
import {
  SHAPING, buildFigure, taperedLimb,
  type AxisScale, type Figure, type Joint, type SimulationRegion,
} from '../../lib/body-figure';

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

export interface GarmentLayerInput {
  id: string;
  name: string;
  scales: Record<SimulationRegion, AxisScale>;
  pattern: GarmentPattern;
  garmentType: GarmentType | null;
  fitProfile: FitProfile;
}

export function Silhouette({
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
