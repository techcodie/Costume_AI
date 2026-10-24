/**
 * ══ ONE GIRTH MODEL — where a circumference change goes on a body ══
 *
 * ── THE QUESTION ──
 *
 * A tape reads a LOOP. A front view shows a WIDTH, a profile shows a DEPTH,
 * and a change in the loop has to be divided between the two. Until this file
 * the product divided it two ways: `body-engine.ts` held the section's shape
 * fixed, so a +5.6% waist was a +5.6% front width (and the photo projection,
 * built on the engine's widths, agreed with it); the croquis in
 * `BodySimulationPanel` sent 70% of a waist change into depth, so the same
 * waist widened the front by +3.5%. Two renderings of one body, 0.90 cm apart
 * at the front of a 36 → 38in waist, and 9 percentage points apart at
 * 74 → 88 cm. Both files said so and neither resolved it.
 *
 * ── THE PHYSICS, DECIDED ──
 *
 * The section at each level is an ELLIPSE, half-width a and half-depth b, with
 * Ramanujan II for its perimeter (exact to parts per million at every aspect
 * a body has — `body-engine.spec.ts` checks it against the elliptic integral).
 * The REFERENCE section is the standard body's: a₀ = C₀ / F(k), b₀ = k·a₀, with
 * k from `SECTION_DEPTH` (a ribcage is deep, a thigh nearly round).
 *
 * A change in the loop moves (a, b) along a straight line from (a₀, b₀):
 *
 *     a = a₀ + (1 − φ)·s        b = b₀ + φ·s        P(a, b) = C
 *
 * with s solved EXACTLY (bisection on a monotone function; P rises with s), so
 * the drawn section always has the measured perimeter — the croquis's old
 * "perimeter ∝ a + b" shortcut was 0.26% off at the waist and is gone. φ is
 * the share of the change that lands in depth, and it is anatomy, not maths:
 *
 *   waist 0.70   Abdominal girth is overwhelmingly a sagittal (front-to-back)
 *                change: a waist that gains reads as a belly in profile and
 *                barely widens from the front. This is the consistent finding
 *                of adult anthropometry — the breadth/depth ratio of the waist
 *                falls as the girth rises — and it is why a fitting needs the
 *                side view at all.
 *   chest 0.55   Ribcage and bust change in both axes, depth a little more.
 *   hip   0.42   Pelvic breadth is skeletal and gluteal fat sits laterally;
 *                hips broaden more than they deepen.
 *   thigh 0.50 · neck 0.50 · knee 0.50 · ankle 0.50   near-round, divides evenly.
 *
 * A fixed-shape section is the special case φ = k/(1+k) (bust 0.438, waist
 * 0.419): the engine's old rule was a φ nobody had chosen. These φ are
 * stated constants, chosen for the direction a body actually changes in, and
 * the number a tailor reads is never produced by them — a garment figure is
 * `body + ease` in centimetres (`lib/fit.ts`) before anything is drawn.
 *
 * ── ONE FUNCTION, THREE SURFACES ──
 *
 * `girthSection(region, cm)` is the whole model: an absolute (a, b) in
 * centimetres for a circumference. The engine's front width is 2a; its width
 * driver is a(C)/a(C_standard); the croquis's drawn width is a(C)/a(C_kind),
 * its profile depth b(C)/b(C_kind); the photo projection inherits the
 * engine's widths. Three baselines remain by design — the engine's standard
 * figure, the croquis's man/woman/kid — and they are the SAME function
 * evaluated at different circumferences, which is the transform between the
 * surfaces, named. `body-girth.spec.ts` holds the surfaces to it.
 */
import { ellipsePerimeter, perimeterFactor } from './body-ellipse';

/** The girths a tape can go round, by the name every surface shares. The
 * engine's `bust` measurement is the `chest` region here; the croquis's
 * `chest` region is the same level. One name, so the two cannot drift. */
export type GirthKey =
  | 'neck' | 'upper-bust' | 'chest' | 'under-bust' | 'waist' | 'hip' | 'thigh' | 'knee' | 'ankle';

export const GIRTH_KEYS: readonly GirthKey[] = [
  'neck', 'upper-bust', 'chest', 'under-bust', 'waist', 'hip', 'thigh', 'knee', 'ankle',
];

/**
 * How deep each section is, as a fraction of its width (k = b/a). The torso
 * values are the croquis's own `SECTION_ASPECT` and the engine's own
 * `SECTION_DEPTH`, which already agreed; the two bust bands take the chest's
 * (the under bust a little shallower, on the lower ribs); the knee is round
 * and the ankle very slightly deeper than it is broad.
 */
export const SECTION_DEPTH: Record<GirthKey, number> = {
  neck: 0.86, 'upper-bust': 0.78, chest: 0.78, 'under-bust': 0.75, waist: 0.72, hip: 0.78,
  thigh: 0.9, knee: 1, ankle: 1.05,
};

/** φ — the share of a girth change that lands in DEPTH. See the header. */
export const GIRTH_SPLIT: Record<GirthKey, number> = {
  neck: 0.5, 'upper-bust': 0.55, chest: 0.55, 'under-bust': 0.55, waist: 0.7, hip: 0.42,
  thigh: 0.5, knee: 0.5, ankle: 0.5,
};

/**
 * The circumference the line starts from, per region — the point (a₀, b₀)
 * where the section has exactly its reference shape k.
 *
 * The torso and thigh anchors are the standard body of `body-measurements.ts`
 * (91.5 bust, 74 waist, 97 hip, …), restated here rather than imported so this
 * module has no dependency on the measurement vocabulary and the croquis can
 * use it without one. `body-girth.spec.ts` asserts the two agree. The neck,
 * knee and ankle have no engine measurement; their anchors are the croquis's
 * man baseline, which is the only stated figure the product has for them.
 */
export const ANCHOR_CM: Record<GirthKey, number> = {
  neck: 39, 'upper-bust': 86, chest: 91.5, 'under-bust': 76, waist: 74, hip: 97,
  thigh: 56, knee: 38, ankle: 24,
};

export interface GirthSection {
  /** Half-width, cm — what a front view shows, halved. */
  a: number;
  /** Half-depth, cm — what a profile shows, halved. */
  b: number;
  /** The perimeter the section actually has. Equal to the circumference asked
   * for, to the solver's tolerance; reported so a test can assert it. */
  perimeterCm: number;
}

/** The solver's tolerance in centimetres: a hundredth of a millimetre. */
export const SOLVE_TOLERANCE_CM = 1e-6;

function usable(cm: number): boolean {
  return Number.isFinite(cm) && cm > 0;
}

/**
 * THE MODEL. An absolute section for a circumference, in centimetres.
 *
 * Throws only for a circumference that is not a positive length. Below the
 * point where the split would drive the shallower axis through zero — a
 * 20cm chest, which a side photograph calibrated in a test produces and the
 * old engine simply scaled — the section is the thinnest one the line
 * reaches, scaled down proportionally: still a positive section, still the
 * exact perimeter, still monotone in the circumference. It is not a body,
 * and nothing here pretends otherwise; it is a drawing that does not crash
 * the surface that asked for it. (Every measurement the product's own
 * validation accepts sits far above this floor; the spec asserts the floor
 * and the bounds both.)
 */
export function girthSection(region: GirthKey, cm: number): GirthSection {
  if (!usable(cm)) throw new Error(`girthSection: ${region} circumference must be a positive length, got ${String(cm)}`);
  const k = SECTION_DEPTH[region];
  const phi = GIRTH_SPLIT[region];
  const a0 = ANCHOR_CM[region] / perimeterFactor(k);
  const b0 = k * a0;
  /* P(a₀ + (1−φ)s, b₀ + φs) is strictly increasing in s while both axes are
     positive, so the circumference is reached by one bisection. The lower
     bound keeps both axes positive. */
  const sMin = -Math.min(a0 / (1 - phi), b0 / phi) * (1 - 1e-9);
  let lo = sMin;
  let hi = (a0 + b0) * 4;
  const aMin = a0 + (1 - phi) * sMin;
  const bMin = b0 + phi * sMin;
  const pMin = ellipsePerimeter(aMin, bMin);
  if (pMin >= cm) {
    const scale = cm / pMin;
    const a = aMin * scale;
    const b = bMin * scale;
    return { a, b, perimeterCm: ellipsePerimeter(a, b) };
  }
  while (ellipsePerimeter(a0 + (1 - phi) * hi, b0 + phi * hi) < cm) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > SOLVE_TOLERANCE_CM / 8; i += 1) {
    const mid = (lo + hi) / 2;
    if (ellipsePerimeter(a0 + (1 - phi) * mid, b0 + phi * mid) < cm) lo = mid; else hi = mid;
  }
  const s = (lo + hi) / 2;
  const a = a0 + (1 - phi) * s;
  const b = b0 + phi * s;
  return { a, b, perimeterCm: ellipsePerimeter(a, b) };
}

/** The front width a circumference projects to, in centimetres: 2a. */
export function frontWidthCm(region: GirthKey, cm: number): number {
  return 2 * girthSection(region, cm).a;
}

export interface GirthFactors {
  /** Drawn width at `toCm` over drawn width at `fromCm`. 1 is unchanged. */
  width: number;
  /** Drawn depth at `toCm` over drawn depth at `fromCm`. */
  depth: number;
}

/**
 * How much wider and deeper a section becomes between two circumferences —
 * the one number every surface scales its drawing by. Both ratios are of the
 * same function at two points, so `girthFactors(r, x, y).width ·
 * girthFactors(r, y, z).width === girthFactors(r, x, z).width` exactly: a
 * change is the same whether it is drawn in one step or two.
 */
export function girthFactors(region: GirthKey, fromCm: number, toCm: number): GirthFactors {
  const from = girthSection(region, fromCm);
  const to = girthSection(region, toCm);
  return { width: to.a / from.a, depth: to.b / from.b };
}

/** The split a fixed-shape section would have — what the engine used to
 * assume without saying so. Exported for the record and for the spec. */
export function shapePreservingSplit(region: GirthKey): number {
  const k = SECTION_DEPTH[region];
  return k / (1 + k);
}
