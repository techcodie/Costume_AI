/**
 * ══ A PHOTOGRAPH, PROJECTED TO A DIFFERENT SET OF MEASUREMENTS ══
 *
 * ── WHAT THIS IS, AND WHAT IT IS CAREFUL NOT TO CLAIM ──
 *
 * `ActorReferenceWorkspace` states a rule this module deliberately does NOT
 * break: the PHOTOGRAPH is never reshaped. A photograph is evidence of one body
 * on one day, and stretching it would produce a picture of nobody carrying the
 * authority of a picture of someone.
 *
 * So this is not a photograph. It is a PROJECTION: the same image, redrawn
 * under a stated horizontal displacement, shown only on a surface labelled
 * Simulation and always offered beside the untouched original. The distinction
 * is the whole reason the comparison control exists, and it is why the ratio is
 * measured against a REFERENCE the user can see and reset to, rather than
 * against some absolute idea of what a body "should" be.
 *
 * ── WHY A RATIO AND NOT A WIDTH ──
 *
 * Nothing here can know how wide a person is in centimetres from a photograph.
 * What it can honestly do is show the SAME person at a different measurement:
 * if the chest goes from 90cm to 105cm, the chest band is drawn wider by what
 * the girth model (`body-girth.ts`) says the FRONT of a chest section widens
 * by — less than 1.167×, because part of a girth change is depth. One model,
 * shared with the engine and the croquis, so the three renderings of one body
 * agree; this used to scale the band by the circumference ratio itself, which
 * assumed the section keeps its shape, and disagreed with the croquis.
 *
 * ── THE DISPLACEMENT IS HORIZONTAL, LOCAL, AND MONOTONIC ──
 *
 * Horizontal: a measurement change moves girth, not height, so `v` is never
 * touched. Local: each region owns a vertical band with a raised-cosine
 * falloff, so the head above the topmost band and the floor below the lowest
 * are exactly unmoved. Monotonic: outside the body the displacement is held at
 * its edge value and faded, rather than continuing to grow — which is what
 * keeps the mapping from folding the background over itself.
 */
import type { BodyRegion } from './api';
import { girthFactors, type GirthKey } from './body-girth';

/** The regions this projection can move. A deliberate subset of `BodyRegion`:
 * these are the ones with a girth that reads as a width from the front. */
export const WARP_REGIONS = ['shoulder', 'chest', 'waist', 'hip', 'thigh'] as const;
export type WarpRegion = (typeof WARP_REGIONS)[number];

/** The girth model's section for each warp region that IS a girth. */
const GIRTH_OF: Partial<Record<WarpRegion, GirthKey>> = { chest: 'chest', waist: 'waist', hip: 'hip', thigh: 'thigh' };

export function isWarpRegion(region: BodyRegion): region is WarpRegion {
  return (WARP_REGIONS as readonly string[]).includes(region);
}

/**
 * Where each region sits on an ordinary full-length front-on frame, as a
 * fraction of the image, and how wide the body is there.
 *
 * USED ONLY WHERE THE USER HAS NOT PLACED THE POINT. A marked-up photograph
 * supplies its own geometry from the anchors, which is the entire reason the
 * anchors exist; these are what makes the surface demonstrable before anybody
 * has marked anything, and they are labelled a default everywhere they surface.
 */
export const DEFAULT_BANDS: Record<WarpRegion, { y: number; halfWidth: number }> = {
  shoulder: { y: 0.205, halfWidth: 0.120 },
  chest: { y: 0.285, halfWidth: 0.108 },
  waist: { y: 0.395, halfWidth: 0.090 },
  hip: { y: 0.495, halfWidth: 0.110 },
  /* Measured from the CENTRE LINE to the outer edge of the thighs, not the
     radius of one thigh. A standing figure has its legs together, so the body
     is nearly as wide here as at the hip — 0.074 put the band inside the leg
     it was meant to move, and the leg was left sitting in the falloff. */
  thigh: { y: 0.620, halfWidth: 0.105 },
};

/** How far each band's influence reaches, up and down, as a fraction of the
 * image. Wider than half the gap to its neighbour, so two adjacent regions
 * blend into each other instead of meeting at a visible step. */
const REACH = 0.085;

/**
 * How far out from the centre line the picture is scaled PROPORTIONALLY, as a
 * multiple of the body's half-width at that height.
 *
 * The half-width is the model's — the landmarks' — and a real person is not the
 * model. Measured on the demo photographs, front and back: the leggings at the
 * waist were 1.25–1.28× the outline's half-width from the centre, at the hip
 * 1.29–1.31×. With the proportional zone ending at 1× those edges sat where the
 * displacement is capped, so a +10% waist moved the outline's edge 4.0px and
 * widened the photographed waist by 6.9% instead of 10%.
 *
 * Inside this zone a point moves `offset × (scale − 1)`, so at the outline's
 * own half-width it still moves exactly as the outline does; beyond it the
 * displacement is held and faded, which is what leaves the background still.
 */
const CORE = 1.35;

/**
 * How far past the proportional zone the displacement takes to die away, as a
 * multiple of the body's half-width — never less than twice the displacement
 * being faded.
 *
 * Fading a displacement `d` over a distance shorter than `d` makes the mapping
 * non-monotonic: the image folds over itself and paints a seam that looks like a
 * tear. A raised cosine's steepest slope is π/2 over its length, so twice `d`
 * keeps every point strictly to the right of its neighbour at any ratio.
 * Without that floor the old fixed length folded from a ratio of 1.75 — a bust
 * typed from 92cm to 161cm — which no slider reaches and a keyboard does.
 */
const OUTER = 1.15;

export interface WarpBand {
  region: WarpRegion;
  /** Normalised y on the image: 0 is the top edge, 1 the bottom. */
  y: number;
  /** The body's half-width here, normalised against the image WIDTH. */
  halfWidth: number;
  /** `current ÷ reference`. Exactly 1 means this band is untouched. */
  ratio: number;
}

/**
 * One level of a body OUTLINE: where it is, how wide the body is there, and how
 * much wider it has become. Unlike a band it is not a region with a falloff of
 * its own — it is a vertex, and the rows between two vertices are between them.
 */
export interface WarpProfilePoint {
  y: number;
  halfWidth: number;
  ratio: number;
}

export interface WarpModel {
  /** The body's centre line, normalised. Everything is displaced about it. */
  cx: number;
  bands: WarpBand[];
  /**
   * The outline the photograph must follow, top to bottom, when there is one.
   *
   * A band model only knows a region's own row: its raised cosine is a guess at
   * how far a change reaches. A body drawn by the engine already says how far —
   * every landmark has its own width — so a surface that draws that body over
   * the photograph hands the landmarks over here, and each row is then read
   * BETWEEN the two landmarks around it rather than as a fading average of the
   * nearest anchors. Absent, the bands decide exactly as they always have.
   */
  profile?: readonly WarpProfilePoint[];
}

/** A raised cosine on [0,1], 1 at the centre and 0 at the edge, with zero
 * gradient at both ends — so a band's influence arrives and leaves smoothly
 * rather than starting with a crease. */
function kernel(distance: number): number {
  if (distance >= 1) return 0;
  return 0.5 * (1 + Math.cos(Math.PI * distance));
}

interface RowShape { scale: number; halfWidth: number; weight: number }

/**
 * What one horizontal line of the image is doing: how much wider it is, how
 * wide the body is there, and how much any band is affecting it at all.
 *
 * Separated out because the renderer needs it once per row rather than once per
 * pixel, and because it is the honest place to read "is this row moving" from —
 * `weight` is 0 for the head, and that is a fact about the model rather than
 * something the drawing has to be trusted to get right.
 */
export function rowShape(model: WarpModel, v: number): RowShape {
  if (model.profile !== undefined && model.profile.length >= 2) return profileShape(model.profile, v);
  let gain = 0;
  let widthSum = 0;
  let weightSum = 0;
  for (const band of model.bands) {
    const w = kernel(Math.abs(v - band.y) / REACH);
    if (w === 0) continue;
    gain += (band.ratio - 1) * w;
    widthSum += band.halfWidth * w;
    weightSum += w;
  }
  if (weightSum === 0) return { scale: 1, halfWidth: 0.1, weight: 0 };
  /* A weighted MEAN of the ratios, then faded by how much band influence this
     row has at all. Summing instead would make two overlapping bands widen a
     row by the sum of their changes, which is a body that grows because two
     tapes happen to have been laid near each other. */
  const cover = Math.min(1, weightSum);
  return {
    scale: 1 + (gain / weightSum) * cover,
    halfWidth: widthSum / weightSum,
    weight: weightSum,
  };
}

/**
 * A row of an OUTLINE-following projection.
 *
 * Between two landmarks the width ratio and the body's half-width are both
 * interpolated linearly, which is how the outline itself runs from vertex to
 * vertex — so at every landmark the photograph's edge is displaced by exactly
 * the outline's displacement, and between landmarks by the value in between.
 *
 * Above the first landmark and below the last the change fades out over
 * `REACH`, as a band's does. The outline starts at the shoulders and ends at
 * the ankles, and the ends carry a ratio of 1 unless their own measurement
 * moved — so the head and the floor are the untouched rows, not a fade.
 */
function profileShape(profile: readonly WarpProfilePoint[], v: number): RowShape {
  const first = profile[0];
  const last = profile[profile.length - 1];
  if (first === undefined || last === undefined) return { scale: 1, halfWidth: 0.1, weight: 0 };
  const beyond = (end: WarpProfilePoint, distance: number): RowShape => {
    const w = kernel(distance / REACH);
    return w === 0 || end.ratio === 1
      ? { scale: 1, halfWidth: end.halfWidth, weight: 0 }
      : { scale: 1 + (end.ratio - 1) * w, halfWidth: end.halfWidth, weight: w };
  };
  if (v <= first.y) return beyond(first, first.y - v);
  if (v >= last.y) return beyond(last, v - last.y);
  for (let i = 1; i < profile.length; i += 1) {
    const hi = profile[i];
    const lo = profile[i - 1];
    if (hi === undefined || lo === undefined || v > hi.y) continue;
    const span = hi.y - lo.y;
    const t = span > 0 ? (v - lo.y) / span : 0;
    return {
      scale: lo.ratio + (hi.ratio - lo.ratio) * t,
      halfWidth: lo.halfWidth + (hi.halfWidth - lo.halfWidth) * t,
      weight: 1,
    };
  }
  return { scale: 1, halfWidth: last.halfWidth, weight: 0 };
}

/**
 * WHERE A POINT OF THE IMAGE ENDS UP — the whole model, in one function.
 *
 * Inside the proportional zone (`CORE` half-widths) the displacement is linear
 * in `u`, which is what makes the torso simply wider rather than distorted.
 * Outside it is held at the zone's edge value and faded to nothing, which is
 * what leaves the background where it was.
 */
export function warpU(model: WarpModel, u: number, v: number): number {
  const { scale, halfWidth } = rowShape(model, v);
  if (scale === 1 || halfWidth <= 0) return u;
  const offset = u - model.cx;
  const { core, length } = zones(halfWidth, scale);
  if (Math.abs(offset) <= core) return u + offset * (scale - 1);
  const sign = offset < 0 ? -1 : 1;
  const edge = core * (scale - 1);
  const fade = kernel(Math.min(1, (Math.abs(offset) - core) / length));
  return u + sign * edge * fade;
}

/** Where a row's proportional zone ends, and how long its fade is — one
 * function, so the mapping and the redraw's column cuts cannot disagree. */
function zones(halfWidth: number, scale: number): { core: number; length: number } {
  const core = halfWidth * CORE;
  return { core, length: Math.max(halfWidth * OUTER, 2 * Math.abs(core * (scale - 1))) };
}

/**
 * The measurements a projection is built from: what the body measures NOW, and
 * what it measured when this comparison was set. Absent regions do not move.
 */
export function buildWarp(
  cx: number,
  geometry: Partial<Record<WarpRegion, { y: number; halfWidth: number }>>,
  referenceCm: Partial<Record<WarpRegion, number>>,
  currentCm: Partial<Record<WarpRegion, number>>,
): WarpModel {
  const bands: WarpBand[] = [];
  for (const region of WARP_REGIONS) {
    const reference = referenceCm[region];
    const current = currentCm[region];
    /* No reference is not a ratio of 1 — it is no band at all. A region nobody
       has measured must not contribute a half-width to its neighbours' rows. */
    if (reference === undefined || current === undefined) continue;
    if (!Number.isFinite(reference) || !Number.isFinite(current) || reference <= 0) continue;
    const place = geometry[region] ?? DEFAULT_BANDS[region];
    /* A girth widens the front by the model's factor; the shoulder is a
       breadth already and scales by its own ratio. */
    const girth = GIRTH_OF[region];
    const ratio = girth === undefined ? current / reference : girthFactors(girth, reference, current).width;
    bands.push({ region, y: place.y, halfWidth: place.halfWidth, ratio });
  }
  return { cx, bands };
}

/**
 * ── THE REDRAW, SHARED BY EVERY SURFACE THAT PROJECTS A PHOTOGRAPH ──
 *
 * Strips and columns the redraw is built from. Horizontal displacement only,
 * so rows carry the detail and columns only need to be fine enough to follow
 * the falloff — hence many more of the first than the second.
 *
 * Every strip is drawn at ONE scale, and the true displacement varies smoothly
 * down the image, so a near-vertical edge is rebuilt as a staircase with one
 * step per strip. At a ten-centimetre change the steps are under a pixel and
 * invisible. At thirty they are a visible sawtooth down the whole silhouette —
 * found by pushing every slider to the top of its range and looking, which is
 * not a thing any assertion in this repo does.
 *
 * A fixed 72 was therefore a count tuned to the size the canvas happened to be
 * and to the change somebody happened to try. Tying it to the height instead
 * keeps the step at roughly two device pixels whatever the display, and the
 * cost is bounded: a row NO BAND REACHES is one `drawImage` regardless, so the
 * extra work falls only on the rows that are actually moving.
 *
 * Two, not four: where a body tapers fast — the hip into the thigh, taken +20%
 * — the displacement changes by about seven pixels over eighty, and four-pixel
 * strips drew that as a staircase down the edge of the leggings.
 */
const ROW_PITCH = 2;
const ROWS_MIN = 72;
const ROWS_MAX = 720;
const COLS = 22;
/**
 * Extra column cuts through each side's fade, on top of the even ones.
 *
 * A column is stretched uniformly, so it can only reproduce a mapping that is
 * linear across it. The mapping is exactly linear inside the proportional zone
 * and a raised cosine through the fade — and the kink between them moves a
 * little from row to row as the body's width changes. Left inside a column, the
 * kink was approximated differently on every strip, and a hip edge taken +20%
 * came out as a visible staircase one strip tall. So every row is also cut AT
 * the kink and at even steps through the fade.
 */
const FADE_CUTS = 8;
/** Destination rectangles overlap by this much, in device pixels, so the seam
 * between two strips is covered rather than left as a hairline of background. */
const OVERLAP = 0.7;

/**
 * Draw `source` (`sw` × `sh`) into a `w` × `h` context under `model`.
 *
 * Every strip keeps its own vertical place — the model displaces `u` and never
 * `v` — so this is a horizontal remap and nothing in the picture moves up or
 * down. Live Body and the Body tab both call this, so the two projections of
 * one photograph cannot be drawn by two different rules.
 */
export function drawWarped(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  model: WarpModel,
  w: number,
  h: number,
): void {
  const rows = Math.max(ROWS_MIN, Math.min(ROWS_MAX, Math.round(h / ROW_PITCH)));
  for (let r = 0; r < rows; r += 1) {
    const v0 = r / rows;
    const vc = (r + 0.5) / rows;
    const shape = rowShape(model, vc);
    const sy = v0 * sh;
    const rowH = sh / rows;
    const dy = v0 * h;
    const dh = h / rows + OVERLAP;
    /* A row no band reaches is ONE drawImage, unscaled. The head and the
       floor take this path, which is why they are not approximately
       unchanged but the same pixels in the same places. */
    if (shape.weight === 0 || shape.scale === 1) {
      ctx.drawImage(source, 0, sy, sw, rowH, 0, dy, w, dh);
      continue;
    }
    const { core, length } = zones(shape.halfWidth, shape.scale);
    const cuts: number[] = [];
    for (let c = 0; c <= COLS; c += 1) cuts.push(c / COLS);
    for (const side of [-1, 1]) {
      for (let k = 0; k <= FADE_CUTS; k += 1) cuts.push(model.cx + side * (core + (length * k) / FADE_CUTS));
    }
    const us = cuts.filter((u) => u >= 0 && u <= 1).sort((a, b) => a - b);
    for (let i = 1; i < us.length; i += 1) {
      const u0 = us[i - 1] ?? 0;
      const u1 = us[i] ?? 0;
      if (u1 - u0 < 1e-6) continue;
      const d0 = warpU(model, u0, vc);
      const d1 = warpU(model, u1, vc);
      const dw = (d1 - d0) * w;
      if (dw <= 0) continue;
      ctx.drawImage(source, u0 * sw, sy, (u1 - u0) * sw, rowH, d0 * w, dy, dw + OVERLAP, dh);
    }
  }
}
