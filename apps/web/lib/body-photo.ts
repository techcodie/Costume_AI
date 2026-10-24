/**
 * ══ THE PHOTOGRAPH UNDER THE BODY, FOLLOWING THE SAME BODY ══
 *
 * The Body tab draws the body model OVER the actor's photograph. The model
 * followed every measurement; the photograph under it was a plain `<img>` and
 * followed none. So a chest taken from 92 to 110 widened the outline and left
 * the person inside it exactly as wide as before — the outline stood off the
 * figure it was supposed to describe.
 *
 * ── ONE BODY, READ TWICE ──
 *
 * This module does not decide how much a region grows. `bodyFromMeasurements`
 * already did, for the outline. The projection reads the engine's half-width at
 * each region's anchor twice — once for the body the photograph SHOWS, once for
 * the body the measurements now DESCRIBE — and the ratio of the two is the
 * band. At a measured anchor that ratio is exactly `current ÷ reference`, the
 * same number Live Body draws with, and the photograph's edge lands where the
 * outline's edge is.
 *
 * ── WHICH BODY THE PHOTOGRAPH SHOWS ──
 *
 * Nothing can know that from the picture. What is known is what the body
 * measured when this page opened — the same `reference` Live Body compares
 * against, held by the editor (see MeasurementSpecEditor for exactly when it is
 * taken). A region with no reference is not moved: "we do not know what this
 * photograph measures here" must not become a ratio against the stand-in's
 * standard.
 */
import { NO_DEFORMATION, REGION_ANCHORS, type DeformAmounts } from './body-deform';
import { bodyFromMeasurements } from './body-engine';
import { BODY_MEASUREMENTS, type BodyMeasurementId, type BodyMeasurements } from './body-measurements';
import { centreLineX, type BodyPointPositions } from './body-points';
import {
  WARP_REGIONS, isWarpRegion, type WarpBand, type WarpModel, type WarpRegion,
} from './body-warp';

/** What each region measured on the body the photograph shows, in cm. */
export type WarpReference = Partial<Record<WarpRegion, number>>;

/** A ratio inside this of 1 is a rounding artefact rather than an edit — the
 * same tolerance Live Body uses before it marks a change. */
const UNCHANGED = 0.001;

/** The body-panel measurement each region is read from. Derived from the
 * measurement table rather than listed again, so a region cannot be filed
 * under one measurement here and another there. */
const MEASUREMENT_OF: ReadonlyMap<WarpRegion, BodyMeasurementId> = new Map(
  BODY_MEASUREMENTS.flatMap((d) => (d.region !== null && isWarpRegion(d.region)
    ? [[d.region, d.id] as const] : [])),
);

function usable(v: number | undefined): v is number {
  return v !== undefined && Number.isFinite(v) && v > 0;
}

/**
 * A REGION ALREADY IN THE REFERENCE IS NEVER CHANGED.
 *
 * A reference that followed later values would redefine the before-picture on
 * every save, and the comparison would collapse the moment it became
 * interesting. Returns `current` itself when nothing is new, so a caller can
 * hand this to a state setter on every change without causing a render.
 */
export function mergeReference(current: WarpReference | null, found: WarpReference): WarpReference | null {
  let next = current;
  for (const region of WARP_REGIONS) {
    const value = found[region];
    if (!usable(value) || next?.[region] !== undefined) continue;
    next = { ...next, [region]: value };
  }
  return next;
}

/** The warp regions in a set of body-panel measurements. */
export function referenceFromMeasurements(measured: BodyMeasurements): WarpReference {
  const out: WarpReference = {};
  for (const [region, id] of MEASUREMENT_OF) {
    const value = measured[id];
    if (usable(value)) out[region] = value;
  }
  return out;
}

/**
 * The projection for the photograph under the body model.
 *
 * `shape` counts: a Shape-tool ratio moves the outline, so it moves the
 * photograph with it. It is applied to the current body only — the photograph
 * was never shaped.
 */
export function photoWarp(
  positions: BodyPointPositions,
  measured: BodyMeasurements,
  shape: DeformAmounts,
  reference: WarpReference | null,
): WarpModel {
  const shown: BodyMeasurements = { ...measured };
  for (const [region, id] of MEASUREMENT_OF) {
    const was = reference?.[region];
    /* Only where BOTH are known. A reference with no current value would put
       the photograph's body against the standard figure's. */
    if (usable(was) && usable(measured[id])) shown[id] = was;
  }
  const before = bodyFromMeasurements(positions, shown, NO_DEFORMATION);
  const after = bodyFromMeasurements(positions, measured, shape);
  const bands: WarpBand[] = [];
  for (const region of WARP_REGIONS) {
    const [level] = REGION_ANCHORS[region];
    if (level === undefined) continue;
    const was = before.halfWidth[level];
    const now = after.halfWidth[level];
    if (!(was > 0) || !Number.isFinite(now)) continue;
    bands.push({ region, y: before.positions[level].y, halfWidth: was, ratio: now / was });
  }
  return { cx: centreLineX(positions), bands };
}

/** Whether the model moves anything at all. */
export function isProjected(model: WarpModel): boolean {
  return model.bands.some((b) => Math.abs(b.ratio - 1) > UNCHANGED);
}
