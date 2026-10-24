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
 * if the chest goes from 90cm to 105cm, that is 1.167×, and the chest band is
 * drawn 16.7% wider. A circumference is not a width, and treating one as the
 * other assumes the cross-section keeps its shape — an approximation, stated
 * here rather than hidden, and the reason this is a demonstration surface and
 * not a pattern-drafting tool.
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

/** The regions this projection can move. A deliberate subset of `BodyRegion`:
 * these are the ones with a girth that reads as a width from the front. */
export const WARP_REGIONS = ['shoulder', 'chest', 'waist', 'hip', 'thigh'] as const;
export type WarpRegion = (typeof WARP_REGIONS)[number];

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
 * How far past the body edge the displacement takes to die away, as a multiple
 * of the body's half-width at that height.
 *
 * It is what keeps the background still. It also has to stay at or above 1: the
 * displacement at the edge is `halfWidth × (scale − 1)`, and fading it over a
 * shorter distance than that would make the mapping non-monotonic — the image
 * would fold over itself and paint a seam that looks like a tear.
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

export interface WarpModel {
  /** The body's centre line, normalised. Everything is displaced about it. */
  cx: number;
  bands: WarpBand[];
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
 * WHERE A POINT OF THE IMAGE ENDS UP — the whole model, in one function.
 *
 * Inside the body the displacement is linear in `u`, which is what makes the
 * torso simply wider rather than distorted. Outside it is held at the edge
 * value and faded to nothing over `OUTER`, which is what leaves the background
 * where it was.
 */
export function warpU(model: WarpModel, u: number, v: number): number {
  const { scale, halfWidth } = rowShape(model, v);
  if (scale === 1 || halfWidth <= 0) return u;
  const offset = u - model.cx;
  const t = Math.abs(offset) / halfWidth;
  const sign = offset < 0 ? -1 : 1;
  const edge = halfWidth * (scale - 1);
  if (t <= 1) return u + offset * (scale - 1);
  const fade = kernel(Math.min(1, (t - 1) / OUTER));
  return u + sign * edge * fade;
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
    bands.push({ region, y: place.y, halfWidth: place.halfWidth, ratio: current / reference });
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
 * keeps the step at roughly four device pixels whatever the display, and the
 * cost is bounded: a row NO BAND REACHES is one `drawImage` regardless, so the
 * extra work falls only on the rows that are actually moving.
 */
const ROW_PITCH = 4;
const ROWS_MIN = 72;
const ROWS_MAX = 260;
const COLS = 22;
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
    for (let c = 0; c < COLS; c += 1) {
      const u0 = c / COLS;
      const u1 = (c + 1) / COLS;
      const d0 = warpU(model, u0, vc);
      const d1 = warpU(model, u1, vc);
      const dw = (d1 - d0) * w;
      if (dw <= 0) continue;
      ctx.drawImage(source, u0 * sw, sy, sw / COLS, rowH, d0 * w, dy, dw + OVERLAP, dh);
    }
  }
}
