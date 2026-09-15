/**
 * ══ THE REFERENCE'S FACE — A REGION, HELD APART FROM THE BODY — PHASE 9 ══
 *
 * A reference person has a face, and a face is not a body measurement. This
 * module is WHERE the face is on the reference image — an ellipse in that
 * image's own normalised coordinates — and nothing more. It is the one thing a
 * later phase needs in order to mask or replace a face, and it is kept where
 * such a phase can use it without touching anything that draws a body.
 *
 * ── KEPT OUT OF THE BODY BY CONSTRUCTION, NOT BY CARE ──
 *
 *   proportions  `referenceProportions` takes the marks and the image's aspect
 *                and nothing else. There is no parameter a face could arrive
 *                through.
 *   the stature  the top of the head is a MARK the person places, never read
 *                off this ellipse — so moving the face cannot change a height,
 *                and so cannot change a single estimate.
 *   the engine   the body model carries its head rigidly on the neck
 *                (`CROWN_ABOVE_NECK`): no measurement moves or sizes a face,
 *                and nothing here could move the body.
 *
 * A test holds each of those by reading the modules' imports, not by trusting
 * this comment.
 *
 * ── WHAT IS NOT HERE ──
 *
 * No masking, blurring or replacement, and no reading of the image. The region
 * is placed from the marks and moved by hand; the surface says it is excluded
 * and says nothing about hiding or replacing it.
 */
import type { Vec2 } from './body-points';
import { HEAD_ASPECT } from './body-views';

export interface FaceRegion {
  /** Centre, normalised to the reference image. */
  cx: number;
  cy: number;
  /** Half-width as a fraction of the image's WIDTH, half-height of its HEIGHT
   * — so the ellipse is round in the real picture whatever its proportions. */
  rx: number;
  ry: number;
}

function round(n: number): number {
  return Number(n.toFixed(6));
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/**
 * WHERE THE FACE STARTS: the head's span, crown to neck, on the axis.
 *
 * Width from the SAME head proportion the back view draws a head at
 * (`HEAD_ASPECT`), divided by the image's aspect so it is that proportion in
 * the picture rather than in normalised units. A starting place and nothing
 * else — the person moves it onto the face the picture actually has.
 */
export function defaultFaceRegion(crownY: number, neck: Vec2, imageAspect: number): FaceRegion {
  const ry = Math.max(0.005, (neck.y - crownY) / 2);
  const aspect = Number.isFinite(imageAspect) && imageAspect > 0 ? imageAspect : 1;
  return {
    cx: round(clamp01(neck.x)),
    cy: round(clamp01(crownY + ry)),
    rx: round((HEAD_ASPECT * ry) / aspect),
    ry: round(ry),
  };
}

/** Move the region's centre, keeping it on the image. Its size is unchanged:
 * a face moved is the same face somewhere else. */
export function moveFaceRegion(face: FaceRegion, to: Vec2): FaceRegion {
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) return face;
  return { ...face, cx: round(clamp01(to.x)), cy: round(clamp01(to.y)) };
}
