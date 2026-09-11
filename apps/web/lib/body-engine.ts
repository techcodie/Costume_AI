/**
 * ══ THE BODY ENGINE — MEASUREMENTS IN, A DEFORMED BODY OUT ══
 *
 *     change measurement -> body parameters -> anatomical points
 *                        -> deformation -> proportion + symmetry
 *
 * Every arrow above is a named value below. A measurement in centimetres
 * becomes a PARAMETER (a width ratio, a vertical span, an arm length); a
 * parameter moves LANDMARKS; the landmarks and their half-widths ARE the body
 * the outline draws. Nothing scales the image and nothing moves a label on its
 * own — a bust taken from 36in to 38in widens the body at the bust, less at the
 * levels either side of it, and not at all at the knee.
 *
 * ── NOT ONE TEMPLATE ──
 *
 * Every parameter is independent. Two bodies of the same height can differ in
 * shoulder width, three bust levels, waist, hip, thigh, arm length and the split
 * between torso and legs, because each of those is its own input with its own
 * anchor. A proportional template would derive the others from one of them;
 * here an unmeasured parameter simply stays at the reference body.
 *
 * ── WHAT THE REFERENCE BODY IS ──
 *
 * The stand-in figure, taken to have the STANDARD measurements declared in
 * `body-measurements.ts`: a 91.5cm bust, a 74cm waist, a 168cm stature and so
 * on. A measurement moves the body by its ratio against that standard. That is
 * an assumption about a drawing, stated once here and once on the surface — it
 * is what "this actor's bust is 5cm more than the figure's" can honestly mean
 * when the figure is not a photograph of anyone.
 */
import {
  REGION_ANCHORS, REGION_REACH, deformWithScales, scalesFromDrivers,
  type DeformAmounts, type DeformRegion, type DeformedBody, type WidthDriver,
} from './body-deform';
import {
  BODY_POINTS, centreLineX, partnerOf, type BodyPointId, type BodyPointPositions, type Vec2,
} from './body-points';
import {
  measurementDef, type BodyMeasurementId, type BodyMeasurements,
} from './body-measurements';

/* ── The projection: a circumference, seen from the front ─────────────────
 *
 * A front view shows a WIDTH. A circumference is a loop, and most of it is
 * round the back. So the relationship between them needs a model of the
 * cross-section, and this is it, stated rather than implied:
 *
 *     the section at each level is an ELLIPSE, half-width a and half-depth
 *     b = k·a, where k is fixed per level.
 *
 * Its perimeter is a·F(k), F from Ramanujan's second approximation, so
 *
 *     front width = 2a = 2·C / F(k)
 *
 * — an explicit function from the measurement to the width a front view can
 * show, and never the claim that the width IS the circumference. Holding k
 * fixed means the section keeps its shape as it grows, so the front width
 * scales by exactly the circumference's ratio. That is the SAME assumption
 * `body-warp.ts` makes for the photograph, which is the point: the model and
 * the photo must agree on how much wider 38in is than 36in, or the two
 * renderings of one body disagree.
 *
 * The croquis makes a different, depth-weighted choice (`GIRTH_SPLIT`, in
 * BodySimulationPanel), sending most of a waist change into the belly. That
 * disagreement between surfaces pre-dates this file and is reported rather
 * than silently resolved here.
 */

/** Ramanujan II. Accurate to parts per million for any aspect a body has. */
export function ellipsePerimeter(a: number, b: number): number {
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** The perimeter of an ellipse of half-width 1 and half-depth k. Between 4
 * (a flat ribbon, k -> 0) and 2π (a circle, k = 1). */
export function perimeterFactor(k: number): number {
  return ellipsePerimeter(1, k);
}

/**
 * How deep each girth's section is, as a fraction of its width.
 *
 * The chest, waist, hip and thigh values are the croquis's own `SECTION_ASPECT`
 * — a ribcage is relatively deep, a thigh nearly round — so a section here is
 * the shape the croquis already draws. The upper and under bust have no entry
 * there: both are ribcage levels and take the chest's, the under bust a little
 * shallower because it sits on the lower ribs above the waist.
 */
export const SECTION_DEPTH: Partial<Record<BodyMeasurementId, number>> = {
  'upper-bust': 0.78, bust: 0.78, 'under-bust': 0.75, waist: 0.72, hip: 0.78, thigh: 0.9,
};

/**
 * THE FRONT WIDTH A CIRCUMFERENCE PROJECTS TO, in cm. Null for anything that
 * is not a circumference — a stature has no front width, and asking for one is
 * the category error this module exists to keep out.
 */
export function projectedFrontWidthCm(id: BodyMeasurementId, circumferenceCm: number): number | null {
  const k = SECTION_DEPTH[id];
  if (k === undefined || measurementDef(id).kind !== 'circumference') return null;
  return (2 * circumferenceCm) / perimeterFactor(k);
}

/* ── Width drivers: which measurement moves which landmarks ──────────────── */

interface WidthSpec {
  anchors: readonly BodyPointId[];
  reach: number;
  /** The Phase 2 shape region these anchors coincide with, so a shape ratio
   * and a measurement at the same place compose into ONE driver rather than two
   * that fight each other over the same landmark. */
  region: DeformRegion | null;
}

/**
 * The anchors and reach of every width-bearing measurement.
 *
 * The five that coincide with a Phase 2 region take that region's anchors and
 * reach, so a measured bust falls off exactly as a shaped chest does. The upper
 * and under bust are NEW: short reaches, because each is a single level of the
 * ribcage and a change to one must not become a change to the whole torso.
 */
const WIDTH: Partial<Record<BodyMeasurementId, WidthSpec>> = {
  'shoulder-width': { anchors: REGION_ANCHORS.shoulder, reach: REGION_REACH.shoulder, region: 'shoulder' },
  'upper-bust': { anchors: ['upper-bust'], reach: 0.10, region: null },
  bust: { anchors: REGION_ANCHORS.chest, reach: REGION_REACH.chest, region: 'chest' },
  'under-bust': { anchors: ['under-bust'], reach: 0.12, region: null },
  waist: { anchors: REGION_ANCHORS.waist, reach: REGION_REACH.waist, region: 'waist' },
  hip: { anchors: REGION_ANCHORS.hip, reach: REGION_REACH.hip, region: 'hip' },
  thigh: { anchors: REGION_ANCHORS.thigh, reach: REGION_REACH.thigh, region: 'thigh' },
};

/** A value that is not a usable length is treated as unmeasured, never as 0. */
function usable(v: number | undefined): v is number {
  return v !== undefined && Number.isFinite(v) && v > 0;
}

/**
 * MEASUREMENTS -> PARAMETERS. One driver per measured width-bearing value,
 * composed with any Phase 2 shape ratio at the same anchors.
 *
 * The ratio is the measurement against the standard. For a circumference that
 * is also, exactly, the ratio of projected front widths — `k` cancels — which is
 * why the projection above can be explicit without its constant needing to be
 * right to the second decimal for the deformation to be.
 */
export function widthDrivers(measurements: BodyMeasurements, shape: DeformAmounts): WidthDriver[] {
  const drivers: WidthDriver[] = [];
  const claimed = new Set<DeformRegion>();
  for (const [key, spec] of Object.entries(WIDTH) as [BodyMeasurementId, WidthSpec][]) {
    const value = measurements[key];
    const shaped = spec.region !== null ? shape[spec.region] : undefined;
    const fromMeasure = usable(value) ? value / measurementDef(key).standardCm : 1;
    const fromShape = usable(shaped) ? shaped : 1;
    if (!usable(value) && !usable(shaped)) continue;
    if (spec.region !== null) claimed.add(spec.region);
    drivers.push({ id: key, anchors: spec.anchors, reach: spec.reach, ratio: fromMeasure * fromShape });
  }
  /* A shape ratio on a region no measurement maps to still counts. All five
     regions map today; this keeps a sixth from being silently dropped. */
  for (const [region, ratio] of Object.entries(shape) as [DeformRegion, number | undefined][]) {
    if (claimed.has(region) || !usable(ratio)) continue;
    drivers.push({ id: `shape:${region}`, anchors: REGION_ANCHORS[region], reach: REGION_REACH[region], ratio });
  }
  return drivers;
}

/* ── The vertical: stature, legs, and the torso between them ──────────────
 *
 * Measured off the stand-in: the crown is the top of its head ellipse and the
 * floor is its ground shadow. Both are held RELATIVE to landmarks — the crown
 * above the neck, the floor below the ankle — so a figure whose landmarks were
 * placed on a photograph gets its crown and floor where that body's are.
 *
 * ── THREE PIECES, AND ONLY TWO OF THEM STRETCH ──
 *
 *   head   crown to neck — a RIGID piece. Longer legs do not shrink a skull,
 *          and a taller person's head is not proportionally bigger either; it
 *          translates with the neck and keeps its size. Scaling it with the
 *          torso was the first version, and it made the head the part that paid
 *          for a change to the legs, which is the opposite of "head stable".
 *   torso  neck to hip — takes whatever the stature leaves.
 *   legs   hip to floor — the leg length, measured or defaulted.
 *
 * ── ONE SCALE FOR THE WHOLE STATURE ──
 *
 * Centimetres per normalised unit are fixed ONCE, from the reference stature
 * over the reference crown-to-floor span, and every piece is converted with
 * that one number. The first version scaled the legs against their standard
 * and the upper body against its own, and the two standards did not quite
 * agree with the drawing — so trading leg for torso at a fixed height moved the
 * crown by four hundred-thousandths of the frame. A test holding the height
 * fixed caught it. With one scale the crown depends on the stature alone, by
 * construction: floor minus legs minus torso minus head is floor minus height.
 */
export const CROWN_ABOVE_NECK = 0.16500 - 0.04833;
const FLOOR_BELOW_ANKLE = 0.94667 - 0.90000;

export interface Vertical {
  /** Normalised heights the model worked in. */
  crownY: number;
  floorY: number;
  hipY: number;
  /** Stature and leg length actually used, in cm — the measured value, or the
   * default the model had to assume, never blank. */
  heightCm: number;
  legCm: number;
  /** DERIVED: shoulder level to hip level. Not an input — with the stature
   * fixed, the torso is whatever the legs leave — and reported so two bodies of
   * one height can be seen to differ in it. */
  torsoCm: number;
  /** Set when the legs asked for more than the stature allows. */
  constrained: boolean;
}

/** How short the torso may be made, against the reference. Below this it is
 * being asked to fit in less than half its own length, which is a typo rather
 * than a body. */
const MIN_TORSO_SCALE = 0.4;

function verticalFor(base: BodyPointPositions, m: BodyMeasurements): {
  map: (y: number) => number; info: Vertical;
} {
  const neckY = base['neck'].y;
  const ankleY = base['left-ankle'].y;
  const hipY = base['left-hip'].y;
  const shoulderY = base['left-shoulder'].y;
  const crownY = neckY - CROWN_ABOVE_NECK;
  const floorY = ankleY + FLOOR_BELOW_ANKLE;

  const h0 = measurementDef('height').standardCm;
  const cmPerUnit = h0 / (floorY - crownY);
  const head = neckY - crownY;
  const torsoRef = hipY - neckY;
  /* The figure's OWN leg, in cm — what an unmeasured leg is drawn at. Read off
     the geometry rather than from the leg's standard, which is that same
     length rounded for display; using the rounded one is the drift above. */
  const legRef = (floorY - hipY) * cmPerUnit;

  const height = usable(m.height) ? m.height : h0;
  /* An UNMEASURED leg follows the stature proportionally — the default a
     person's height implies, overridden the moment a leg is measured. Holding
     it at the reference instead would make every tall body a tall torso on
     standard legs. */
  const leg = usable(m['leg-length']) ? m['leg-length'] : legRef * (height / h0);

  const legSpan = leg / cmPerUnit;
  let torsoSpan = height / cmPerUnit - legSpan - head;
  const constrained = torsoSpan < torsoRef * MIN_TORSO_SCALE;
  if (constrained) torsoSpan = torsoRef * MIN_TORSO_SCALE;
  const torsoScale = torsoSpan / torsoRef;

  const newHip = floorY - legSpan;
  const newNeck = newHip - torsoSpan;
  const legScale = legSpan / (floorY - hipY);
  /* THE FEET STAY ON THE FLOOR. Legs are measured up from the floor, the torso
     up from the new hip, the head carried rigidly on the new neck. All three
     pieces are linear and meet where they join, so the mapping is continuous
     and monotonic — nothing folds, and it has an exact inverse. */
  const map = (y: number): number => {
    if (y >= hipY) return floorY - (floorY - y) * legScale;
    if (y >= neckY) return newHip - (hipY - y) * torsoScale;
    return newNeck - (neckY - y);
  };

  const torsoCm = (map(hipY) - map(shoulderY)) * cmPerUnit;
  const crown = map(crownY);
  return {
    map,
    info: {
      crownY: crown, floorY, hipY: map(hipY),
      heightCm: constrained ? (floorY - crown) * cmPerUnit : height,
      legCm: leg, torsoCm, constrained,
    },
  };
}

/* ── The arm ───────────────────────────────────────────────────────────── */

const ARM_JOINTS: readonly BodyPointId[] = ['upper-arm', 'elbow', 'wrist']
  .flatMap((j) => [`left-${j}`, `right-${j}`]) as BodyPointId[];

function shoulderOf(id: BodyPointId): BodyPointId {
  return id.startsWith('left-') ? 'left-shoulder' : 'right-shoulder';
}

/* ── The whole engine ──────────────────────────────────────────────────── */

export interface EngineBody extends DeformedBody {
  /** The parameters the measurements became — reported so a test can assert
   * the middle of the chain, not only its ends. */
  drivers: WidthDriver[];
  vertical: Vertical;
  /** Arm length against the standard. 1 is untouched. */
  armScale: number;
}

/**
 * MEASUREMENTS AND SHAPE IN, A BODY OUT.
 *
 * Order matters and is fixed:
 *
 *   1. widths, on the UNMOVED landmarks — a centre landmark's reference width
 *      is the torso's at its own anatomical level, so it must be read before
 *      that level moves;
 *   2. heights — every landmark's y through the stature/leg mapping;
 *   3. the arm — each joint slid along its shoulder-to-wrist line, which moves
 *      it in x as well, so its half-width is re-read from where it ends up.
 *
 * Every step is symmetric by construction, so the result is too: nothing here
 * corrects symmetry back in afterwards.
 */
export function bodyFromMeasurements(
  base: BodyPointPositions, measurements: BodyMeasurements, shape: DeformAmounts,
): EngineBody {
  const drivers = widthDrivers(measurements, shape);
  const widths = deformWithScales(base, scalesFromDrivers(drivers));
  const { map, info } = verticalFor(base, measurements);

  const positions = {} as Record<BodyPointId, Vec2>;
  for (const p of BODY_POINTS) {
    const at = widths.positions[p.id];
    /* The axis handle is a HANDLE: where it sits on the centre line is the
       person's choice, not an anatomical height, so no measurement moves it. */
    positions[p.id] = p.id === 'body-centre' ? at : { x: at.x, y: map(at.y) };
  }

  const armScale = usable(measurements.arm) ? measurements.arm / measurementDef('arm').standardCm : 1;
  const halfWidth = { ...widths.halfWidth };
  const centre = centreLineX(base);
  if (armScale !== 1) {
    for (const id of ARM_JOINTS) {
      const s = positions[shoulderOf(id)];
      const p = positions[id];
      positions[id] = { x: s.x + (p.x - s.x) * armScale, y: s.y + (p.y - s.y) * armScale };
      halfWidth[id] = Math.abs(positions[id].x - centre);
    }
  }
  return { positions, halfWidth, scale: widths.scale, drivers, vertical: info, armScale };
}

/**
 * SCREEN -> BASE, for a landmark drawn on a measured body.
 *
 * The inverse of every step above, in reverse order, so a landmark placed by
 * hand on a deformed body is stored where the deformation will put it back
 * under the pointer. Each step is monotonic, so each has an exact inverse.
 */
export function undeform(
  body: EngineBody, base: BodyPointPositions, measurements: BodyMeasurements,
  id: BodyPointId, at: Vec2,
): Vec2 {
  let p = at;
  if (body.armScale !== 1 && ARM_JOINTS.includes(id)) {
    const s = body.positions[shoulderOf(id)];
    p = { x: s.x + (p.x - s.x) / body.armScale, y: s.y + (p.y - s.y) / body.armScale };
  }
  const { map } = verticalFor(base, measurements);
  /* The height map is monotonic and piecewise linear, so its inverse is found
     by bisection over the frame rather than by solving each piece. */
  let lo = -0.5;
  let hi = 1.5;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) / 2;
    if (map(mid) < p.y) lo = mid; else hi = mid;
  }
  const y = id === 'body-centre' ? p.y : (lo + hi) / 2;
  const centre = centreLineX(base);
  const scale = body.scale[id];
  const x = bodyPointSide(id) === 'centre' || scale === 0 ? p.x : centre + (p.x - centre) / scale;
  return { x, y };
}

function bodyPointSide(id: BodyPointId): 'left' | 'right' | 'centre' {
  return partnerOf(id) === null ? 'centre' : id.startsWith('left-') ? 'left' : 'right';
}
