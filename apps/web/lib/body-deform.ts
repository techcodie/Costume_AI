/**
 * ══ ANATOMICAL DEFORMATION — RELATIONSHIPS, NOT DISPLACEMENTS ══
 *
 * ── THE THING THIS REFUSES TO BE ──
 *
 * "Drag a point twenty pixels, stretch the image twenty pixels." That is a
 * picture editor with anatomical labels on it: it has no idea that a waist is
 * between a bust and a hip, so it cannot know what else should move, and the
 * body comes apart at the first edit.
 *
 * The chain here is
 *
 *     body point -> anatomical region -> nearby point influence -> deformation
 *
 * and every step is a real object below. A region names the landmarks it is
 * anchored at; influence falls off along the SKELETON rather than through the
 * air; and what deforms is the body's WIDTH at each anatomical level, which is
 * what a girth change actually is.
 *
 * ── WHY WIDTH AND NOT POSITION, WHICH IS THE WHOLE DESIGN ──
 *
 * Half the Phase 1 landmarks are ON the centre line — the sternum, the navel,
 * the base of the throat. A chest measurement growing does not move the
 * sternum; it moves the body's EDGE, on both sides, at the sternum's height.
 * So a model that only moved landmarks could not express a chest change at all:
 * the chest region's landmarks are exactly the ones that must not move.
 *
 * Every landmark therefore carries a HALF-WIDTH — how far the body's edge is
 * from the axis at that landmark's height — and deformation scales that.
 *
 *   a PAIRED landmark   its half-width IS its own offset from the axis, so
 *                       scaling the half-width moves the landmark. A shoulder
 *                       point travels outward when the shoulders broaden.
 *   a CENTRE landmark   its half-width is the TORSO's at that height. The
 *                       landmark stays on the axis, where it anatomically
 *                       belongs, and the silhouette around it moves.
 *
 * Both are the same arithmetic on the same field, which is why the body stays
 * one object.
 *
 * ── AND WHY HEIGHTS ARE NEVER TOUCHED ──
 *
 * `body-warp.ts` states the rule for the photograph and it is the same rule
 * here: a measurement change moves girth, not stature. Every `y` below is read
 * and never written. A waist that grew by 4cm and also slid down the body would
 * be a different person, not a bigger one.
 */
import {
  BODY_POINTS, BODY_POINT_IDS, DEFAULT_POSITIONS, POINT_CONNECTIONS, bodyPoint,
  centreLineX, partnerOf, type BodyPointId, type BodyPointPositions,
} from './body-points';
import { DEFAULT_BANDS, WARP_REGIONS, type WarpRegion } from './body-warp';

/**
 * The regions a body can be deformed BY — the same five the photograph
 * projection already moves, spelled once in `body-warp.ts` and imported here.
 *
 * A second list would be a second vocabulary for one idea, and the day somebody
 * adds a sixth region the two would disagree about which surfaces know it.
 */
export type DeformRegion = WarpRegion;
export const DEFORM_REGIONS = WARP_REGIONS;

/**
 * WHERE EACH REGION IS ANCHORED — the landmarks whose influence is total.
 *
 * A paired region has two anchors, one per side, which is what makes a thigh
 * change symmetric without any code saying the word "symmetry": the left knee
 * is near the left anchor and the right knee is exactly as near the right one.
 */
export const REGION_ANCHORS: Record<DeformRegion, readonly BodyPointId[]> = {
  shoulder: ['left-shoulder', 'right-shoulder'],
  chest: ['bust'],
  waist: ['waist'],
  hip: ['left-hip', 'right-hip'],
  thigh: ['left-thigh', 'right-thigh'],
};

/**
 * ── HOW FAR EACH REGION REACHES ALONG THE BODY ──
 *
 * In normalised units of the frame, measured ALONG THE SKELETON. Beyond it the
 * influence is exactly zero, not merely small — which is what lets "the legs
 * are unaffected by a chest change" be an equality rather than a threshold
 * somebody has to pick a tolerance for.
 *
 * Each is set from the anatomy it has to cover, and the ladder it produces is
 * written beside it so the next person can check the tuning against the claim
 * rather than against the number:
 *
 *   chest 0.18     bust 1.00, upper bust 0.88, under bust 0.86, waist 0.33,
 *                  neck 0.25, hip 0, thigh 0, knee 0, ankle 0
 *   waist 0.20     waist 1.00, under bust 0.76, bust 0.42, hip 0.15, thigh 0
 *   hip   0.24     hip 1.00, thigh 0.39, waist 0.32, under bust 0.03,
 *                  bust 0, knee 0, ankle 0
 *   thigh 0.20     thigh 1.00, knee 0.46, hip 0.22, ankle 0, torso 0
 *   shoulder 0.34  shoulder 1.00, upper arm 0.82, neck 0.70, elbow 0.40,
 *                  upper bust 0.34, wrist 0.05, hip 0, legs 0
 *
 * Those figures are MEASURED, by printing `reachOf` for each region, not
 * estimated from the reach. A tuning comment nobody has run is a claim about
 * arithmetic somebody did in their head.
 *
 * The shoulder's is much the largest, and deliberately: it is the only region
 * whose change has to travel down a whole LIMB. A reach that stopped at the
 * upper arm would broaden the shoulders and leave the forearms hanging where
 * they were, which is the disconnected-limb failure this phase exists to avoid.
 */
export const REGION_REACH: Record<DeformRegion, number> = {
  shoulder: 0.34,
  chest: 0.18,
  waist: 0.20,
  /* Stops BETWEEN the under bust and the bust, deliberately and by a margin.
     At 0.26 the bust sat 0.2587 away — inside the reach by a hair — so a hip
     change widened the chest by six thousandths of a percent. Invisible, and
     still a body whose chest moved when its hip did, which the requirement
     says it must not. The reach is a claim about what a region relates to, so
     it is set where the relationship actually ends rather than where the
     numbers happened to land. */
  hip: 0.24,
  thigh: 0.20,
};

/**
 * A raised cosine on [0,1] — 1 at the anchor, 0 at the reach, and with ZERO
 * GRADIENT AT BOTH ENDS.
 *
 * The zero gradient is the whole reason it is this curve and not a linear
 * ramp. A linear falloff is continuous but its SLOPE jumps at both ends, and a
 * slope discontinuity in a shape is exactly what an eye reads as a crease. The
 * same function, for the same reason, is what `body-warp.ts` fades its bands
 * with.
 */
function kernel(t: number): number {
  if (t >= 1) return 0;
  if (t <= 0) return 1;
  return 0.5 * (1 + Math.cos(Math.PI * t));
}

/* ── The skeleton as a weighted graph ──────────────────────────────────────
 *
 * Undirected, with each edge weighted by how far apart its two landmarks
 * actually are in the reference pose. Hop COUNT would make a shoulder as close
 * to an elbow as a bust is to an under bust, which is false by a factor of
 * three — the graph carries the anatomy, so the distance has to as well.
 */

type Adjacency = Map<BodyPointId, { to: BodyPointId; w: number }[]>;

function buildAdjacency(): Adjacency {
  const adj: Adjacency = new Map(BODY_POINT_IDS.map((id) => [id, []]));
  for (const c of POINT_CONNECTIONS) {
    const a = DEFAULT_POSITIONS[c.from];
    const b = DEFAULT_POSITIONS[c.to];
    const w = Math.hypot(b.x - a.x, b.y - a.y);
    adj.get(c.from)?.push({ to: c.to, w });
    adj.get(c.to)?.push({ to: c.from, w });
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

/**
 * Shortest distance from one landmark to every other, along the skeleton.
 *
 * Dijkstra with a linear scan for the next node. Twenty-two landmarks and
 * twenty-one edges, computed five times and then cached for the life of the
 * module — a heap here would be a data structure chosen for a size this graph
 * will never reach.
 */
function geodesicFrom(source: BodyPointId): Map<BodyPointId, number> {
  const dist = new Map<BodyPointId, number>(BODY_POINT_IDS.map((id) => [id, Infinity]));
  const seen = new Set<BodyPointId>();
  dist.set(source, 0);
  for (;;) {
    let next: BodyPointId | null = null;
    let best = Infinity;
    for (const id of BODY_POINT_IDS) {
      if (seen.has(id)) continue;
      const d = dist.get(id) ?? Infinity;
      if (d < best) { best = d; next = id; }
    }
    if (next === null || best === Infinity) break;
    seen.add(next);
    for (const edge of ADJACENCY.get(next) ?? []) {
      const through = best + edge.w;
      if (through < (dist.get(edge.to) ?? Infinity)) dist.set(edge.to, through);
    }
  }
  return dist;
}

/**
 * How strongly each region moves each landmark, in [0, 1].
 *
 * ── MIN DISTANCE OVER THE ANCHORS, NEVER A SUM ──
 *
 * A landmark between two anchors of the SAME region takes its influence from
 * the nearer one. Adding the two would make a point near both move by more than
 * a point sitting exactly on either — a body that grows because two anchors
 * happen to have been placed near each other. `body-warp.ts` records paying for
 * that mistake with its bands; this is the same mistake one layer up.
 *
 * `body-centre` is excluded from every region. It is the axis, not a place on
 * the body, and deforming it would slide the whole figure sideways whenever
 * somebody changed a measurement.
 */
function buildInfluence(): Record<DeformRegion, Record<BodyPointId, number>> {
  const out = {} as Record<DeformRegion, Record<BodyPointId, number>>;
  for (const region of DEFORM_REGIONS) {
    const nearest = new Map<BodyPointId, number>(BODY_POINT_IDS.map((id) => [id, Infinity]));
    for (const anchor of REGION_ANCHORS[region]) {
      const dist = geodesicFrom(anchor);
      for (const id of BODY_POINT_IDS) {
        nearest.set(id, Math.min(nearest.get(id) ?? Infinity, dist.get(id) ?? Infinity));
      }
    }
    const table = {} as Record<BodyPointId, number>;
    for (const id of BODY_POINT_IDS) {
      table[id] = id === 'body-centre' ? 0 : kernel((nearest.get(id) ?? Infinity) / REGION_REACH[region]);
    }
    out[region] = table;
  }
  return out;
}

const INFLUENCE = buildInfluence();

/** How strongly `region` moves `id`. Exposed so the surface can show the
 * relationship it is acting on, and so a test can assert the ladder directly
 * rather than inferring it from a deformed coordinate. */
export function influenceOf(region: DeformRegion, id: BodyPointId): number {
  return INFLUENCE[region][id];
}

/* ── The reference body's width profile ──────────────────────────────────── */

/**
 * The neck's half-width. A NEW value: `DEFAULT_BANDS` begins at the shoulder,
 * so there was nothing to derive this from, and interpolation off the end would
 * have given the throat a shoulder's breadth.
 */
const NECK_HALF_WIDTH = 0.042;

/** The width profile of the reference torso, top to bottom — the projection's
 * own bands, plus the neck above them. Sorted, because the interpolation below
 * walks it. */
const PROFILE: readonly { y: number; halfWidth: number }[] = [
  { y: DEFAULT_POSITIONS['neck'].y, halfWidth: NECK_HALF_WIDTH },
  { y: DEFAULT_BANDS.shoulder.y, halfWidth: DEFAULT_BANDS.shoulder.halfWidth },
  { y: DEFAULT_BANDS.chest.y, halfWidth: DEFAULT_BANDS.chest.halfWidth },
  { y: DEFAULT_BANDS.waist.y, halfWidth: DEFAULT_BANDS.waist.halfWidth },
  { y: DEFAULT_BANDS.hip.y, halfWidth: DEFAULT_BANDS.hip.halfWidth },
];

/** The torso's half-width at a height, straight-line between the bands either
 * side of it and held flat beyond the ends. */
function torsoHalfWidth(y: number): number {
  const first = PROFILE[0];
  const last = PROFILE[PROFILE.length - 1];
  if (first === undefined || last === undefined) return 0;
  if (y <= first.y) return first.halfWidth;
  if (y >= last.y) return last.halfWidth;
  for (let i = 1; i < PROFILE.length; i += 1) {
    const lo = PROFILE[i - 1];
    const hi = PROFILE[i];
    if (lo === undefined || hi === undefined) continue;
    if (y <= hi.y) {
      const t = (y - lo.y) / (hi.y - lo.y);
      return lo.halfWidth + t * (hi.halfWidth - lo.halfWidth);
    }
  }
  return last.halfWidth;
}

/**
 * HOW WIDE THE BODY IS AT EVERY LANDMARK, before anything is deformed.
 *
 * A paired landmark's own offset from the axis IS the answer, by construction.
 * A centre landmark takes the torso's, because the landmark is on the midline
 * and the body is not.
 */
export function referenceHalfWidths(base: BodyPointPositions): Record<BodyPointId, number> {
  const centre = centreLineX(base);
  const out = {} as Record<BodyPointId, number>;
  for (const point of BODY_POINTS) {
    out[point.id] = point.side === 'centre'
      ? (point.id === 'body-centre' ? 0 : torsoHalfWidth(base[point.id].y))
      : Math.abs(base[point.id].x - centre);
  }
  return out;
}

/** A region's change, as a ratio against the reference. Exactly 1 is untouched
 * — the same convention `WarpBand.ratio` uses, so a caller holding one can pass
 * it to either surface without converting. */
export type DeformAmounts = Partial<Record<DeformRegion, number>>;

export const NO_DEFORMATION: DeformAmounts = {};

export interface DeformedBody {
  /** Landmarks after the change. Heights are identical to the input. */
  positions: BodyPointPositions;
  /** The body's half-width at each landmark, deformed. */
  halfWidth: Record<BodyPointId, number>;
  /** What each landmark's width was multiplied by. 1 means untouched, and
   * exactly 1 for anything outside every active region's reach. */
  scale: Record<BodyPointId, number>;
}

/**
 * ── COMBINING TWO REGIONS AT ONE LANDMARK ──
 *
 * An influence-WEIGHTED MEAN of the changes, faded by how much influence the
 * landmark has on it at all. Summing instead would widen a point that two
 * regions both reach by the sum of their changes — chest +10% and waist +10%
 * making the space between them +20%, which is a body that grows because two
 * tapes were laid near each other rather than because either measurement said
 * so.
 *
 * `Math.min(1, weight)` is what keeps the edge of a region's reach continuous:
 * where only one region reaches weakly, the mean is that region's full change
 * and the fade is what takes it to nothing. Without it a landmark at the very
 * limit of one region's reach would jump to the full change.
 */
function scaleAt(id: BodyPointId, amounts: DeformAmounts): number {
  let gain = 0;
  let weight = 0;
  for (const region of DEFORM_REGIONS) {
    const ratio = amounts[region];
    if (ratio === undefined || !Number.isFinite(ratio) || ratio <= 0) continue;
    const w = INFLUENCE[region][id];
    if (w === 0) continue;
    gain += (ratio - 1) * w;
    weight += w;
  }
  if (weight === 0) return 1;
  return 1 + (gain / weight) * Math.min(1, weight);
}

/**
 * THE WHOLE DEFORMATION, in one pass over the landmarks.
 *
 * Symmetry needs no code here and that is the point: the skeleton is a mirror
 * image of itself, so a left landmark and its partner are the same distance
 * from their respective anchors, take the same influence, and are placed at
 * ±the same half-width about the axis. It cannot come out asymmetric, rather
 * than being corrected back into symmetry afterwards.
 */
export function deformBody(base: BodyPointPositions, amounts: DeformAmounts): DeformedBody {
  const scales = {} as Record<BodyPointId, number>;
  for (const point of BODY_POINTS) scales[point.id] = scaleAt(point.id, amounts);
  return deformWithScales(base, scales);
}

/**
 * THE SAME PLACEMENT, for a caller that has already decided every landmark's
 * width scale. Split out of `deformBody` rather than copied beside it, so the
 * Phase 2 shape tool and the Phase 5 measurement engine place a landmark by one
 * rule and cannot come to disagree about where a scaled body's edge is.
 */
export function deformWithScales(
  base: BodyPointPositions, scales: Readonly<Record<BodyPointId, number>>,
): DeformedBody {
  const centre = centreLineX(base);
  const reference = referenceHalfWidths(base);
  const positions = {} as Record<BodyPointId, { x: number; y: number }>;
  const halfWidth = {} as Record<BodyPointId, number>;
  const scale = {} as Record<BodyPointId, number>;

  for (const point of BODY_POINTS) {
    const s = scales[point.id];
    scale[point.id] = s;
    halfWidth[point.id] = reference[point.id] * s;
    const y = base[point.id].y;
    if (point.side === 'centre') {
      /* Stays on the axis. A sternum does not move sideways because the chest
         grew; the body around it does. */
      positions[point.id] = { x: centre, y };
    } else {
      const sign = point.side === 'left' ? -1 : 1;
      positions[point.id] = { x: centre + sign * halfWidth[point.id], y };
    }
  }
  return { positions, halfWidth, scale };
}

/* ── Drivers: influence from ANY set of anchors ────────────────────────────
 *
 * Phase 2's five regions are fixed. A measurement is not: the upper bust and
 * the under bust are each measured at their own landmark, and neither is one
 * of those five. A driver is the general form — a set of anchors, a reach, and
 * the ratio it asks for — built on the same skeleton distances and the same
 * kernel, so a measurement's falloff and a region's cannot be two different
 * ideas of what "nearby" means.
 */

export interface WidthDriver {
  /** A stable name, for reporting what drove what. */
  id: string;
  anchors: readonly BodyPointId[];
  /** How far along the skeleton it reaches, in normalised units. */
  reach: number;
  /** Width against the reference body. 1 is untouched. */
  ratio: number;
}

const TABLES = new Map<string, Record<BodyPointId, number>>();

/** How strongly a driver anchored at `anchors` reaches every landmark. Cached
 * per anchor set and reach — the geodesics are fixed for the module's life. */
export function influenceTable(
  anchors: readonly BodyPointId[], reach: number,
): Record<BodyPointId, number> {
  const key = `${[...anchors].sort().join('|')}@${String(reach)}`;
  const cached = TABLES.get(key);
  if (cached !== undefined) return cached;
  const nearest = new Map<BodyPointId, number>(BODY_POINT_IDS.map((id) => [id, Infinity]));
  for (const anchor of anchors) {
    const dist = geodesicFrom(anchor);
    for (const id of BODY_POINT_IDS) {
      nearest.set(id, Math.min(nearest.get(id) ?? Infinity, dist.get(id) ?? Infinity));
    }
  }
  const table = {} as Record<BodyPointId, number>;
  for (const id of BODY_POINT_IDS) {
    table[id] = id === 'body-centre' ? 0 : kernel((nearest.get(id) ?? Infinity) / reach);
  }
  TABLES.set(key, table);
  return table;
}

/**
 * ── A MEASURED LEVEL IS EXACT AT ITS OWN LANDMARK ──
 *
 * Every landmark takes the influence-weighted mean of the drivers that reach
 * it, the Phase 2 rule — EXCEPT a landmark that is itself an active driver's
 * anchor, which takes that driver's ratio outright.
 *
 * Without the exception, measuring three levels breaks the one you change. With
 * upper bust, bust and under bust all measured, the bust landmark sits within
 * reach of both neighbours; a bust taken from 36in to 38in would be averaged
 * with two neighbours still at their own values and come out at well under half
 * the change. A tape reading of 38in that draws as 37in is a measurement the
 * model does not honour, and "the actual body must change accordingly" is the
 * requirement it would fail.
 *
 * Between anchors nothing is pinned, so the transitions stay the weighted blend
 * — which is what makes a waist change reach smoothly toward the bust and the
 * hip rather than stopping dead at its own landmark.
 */
export function scalesFromDrivers(drivers: readonly WidthDriver[]): Record<BodyPointId, number> {
  const active = drivers.filter((d) => Number.isFinite(d.ratio) && d.ratio > 0 && d.anchors.length > 0);
  const out = {} as Record<BodyPointId, number>;
  for (const id of BODY_POINT_IDS) {
    if (id === 'body-centre') { out[id] = 1; continue; }
    const pinned = active.filter((d) => d.anchors.includes(id));
    if (pinned.length > 0) {
      out[id] = pinned.reduce((sum, d) => sum + d.ratio, 0) / pinned.length;
      continue;
    }
    let gain = 0;
    let weight = 0;
    for (const d of active) {
      const w = influenceTable(d.anchors, d.reach)[id];
      if (w === 0) continue;
      gain += (d.ratio - 1) * w;
      weight += w;
    }
    out[id] = weight === 0 ? 1 : 1 + (gain / weight) * Math.min(1, weight);
  }
  return out;
}

/** Whether any region is actually asking for a change. An amounts object full
 * of 1s is not a deformation, and must not be reported as one. */
export function isDeformed(amounts: DeformAmounts, epsilon = 1e-4): boolean {
  return DEFORM_REGIONS.some((r) => {
    const v = amounts[r];
    return v !== undefined && Number.isFinite(v) && Math.abs(v - 1) > epsilon;
  });
}

/* ── Drawing the body the deformation produces ──────────────────────────── */

export interface Vec2 { x: number; y: number }

/**
 * A Catmull-Rom spline through the points, emitted as cubic Beziers.
 *
 * The curve PASSES THROUGH every landmark — which matters, because these are
 * measured positions and a curve that merely approaches them would be drawing a
 * body nobody specified. Its tangent at each is the direction between that
 * landmark's neighbours, which is what makes the join smooth instead of a
 * corner; the brief's "no sharp corners" is a property of this function.
 */
export function spline(points: readonly Vec2[]): string {
  const segments = splineSegments(points);
  const head = segments[0]?.p0;
  if (head === undefined) return '';
  return `M ${head.x.toFixed(4)} ${head.y.toFixed(4)}${segments.map(cubicCommand).join('')}`;
}

/** One cubic Bezier piece of a spline: its two ends and two control points. */
export interface CubicSegment { p0: Vec2; c1: Vec2; c2: Vec2; p3: Vec2 }

/** The same spline as `spline`, as pieces rather than as a path — so a caller
 * can bend one piece without redrawing the others differently. */
export function splineSegments(points: readonly Vec2[]): CubicSegment[] {
  if (points.length < 2) return [];
  const at = (i: number): Vec2 => points[Math.min(points.length - 1, Math.max(0, i))] as Vec2;
  const out: CubicSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    out.push({
      p0: p1,
      c1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      c2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p3: p2,
    });
  }
  return out;
}

/** A piece as the ` C ...` command that continues a path from its start. */
export function cubicCommand(s: CubicSegment): string {
  return ` C ${s.c1.x.toFixed(4)} ${s.c1.y.toFixed(4)}, ${s.c2.x.toFixed(4)} ${s.c2.y.toFixed(4)},`
    + ` ${s.p3.x.toFixed(4)} ${s.p3.y.toFixed(4)}`;
}

/** Top to bottom down the torso. The levels a silhouette is built from, and the
 * order they stack in — not the order the catalogue happens to list them. */
export const TORSO_CHAIN: readonly BodyPointId[] = [
  'neck', 'left-shoulder', 'upper-bust', 'bust', 'under-bust', 'waist', 'left-hip',
];
export const ARM_CHAIN: readonly BodyPointId[] = ['left-shoulder', 'left-upper-arm', 'left-elbow', 'left-wrist'];
export const LEG_CHAIN: readonly BodyPointId[] = ['left-thigh', 'left-knee', 'left-ankle'];

/**
 * ── HOW THICK A LIMB IS AT EACH JOINT ──
 *
 * NEW values, stated as new. The first attempt took a limb's radius from its
 * landmark's distance to the axis, which is not a thickness at all — it is how
 * far out the limb hangs. A wrist is the FURTHEST landmark from the centre line
 * and the THINNEST place on the arm, so that reading made the forearm the
 * widest part of the body. It was obvious on the first render and invisible in
 * every number the model published.
 *
 * These are measured off the reference figure instead, as a fraction of the
 * frame's width, and each is scaled by its own landmark's deformation so a
 * thigh that grows gets thicker rather than merely moving.
 */
const LIMB_RADIUS: Partial<Record<BodyPointId, number>> = {
  'left-shoulder': 0.040, 'left-upper-arm': 0.038, 'left-elbow': 0.030, 'left-wrist': 0.024,
  'left-thigh': 0.052, 'left-knee': 0.040, 'left-ankle': 0.030,
};

/**
 * A limb's thickness at one of its joints, AS THE OUTLINE DRAWS IT.
 *
 * Exported so a custom point attached to a limb is measured against the same
 * radius the drawing uses. A second copy of this table would let a point and
 * the outline disagree about where the limb's edge is.
 */
export function limbRadius(body: DeformedBody, id: BodyPointId): number {
  const left = id.startsWith('right-') ? (partnerOf(id) ?? id) : id;
  return (LIMB_RADIUS[left] ?? 0.03) * body.scale[id];
}

export interface BodyOutline {
  /** The torso, as one closed path — both sides and the curve between them. */
  torso: string;
  /** One path per limb, in drawing order. */
  limbs: string[];
}

/**
 * THE BODY THE NUMBERS DESCRIBE, as paths on a 0-100 viewBox.
 *
 * Everything comes from `deformBody`'s output and nothing is measured twice, so
 * the outline and the landmarks cannot disagree about where the body's edge is
 * — the same discipline `BodySimulationPanel` keeps by having its silhouette
 * and its callouts read one `Figure`.
 */
export function bodyOutline(body: DeformedBody, centre: number): BodyOutline {
  const S = 100;
  const edge = (id: BodyPointId, side: -1 | 1): Vec2 => ({
    x: (centre + side * body.halfWidth[id]) * S,
    y: body.positions[id].y * S,
  });

  /* Down the right edge, then back up the left, closed across the hips. */
  const right = TORSO_CHAIN.map((id) => edge(id, 1));
  const left = [...TORSO_CHAIN].reverse().map((id) => edge(id, -1));
  const torso = `${spline(right)} ${spline(left).replace(/^M/, 'L')} Z`;

  const limbs: string[] = [];
  for (const chain of [ARM_CHAIN, LEG_CHAIN]) {
    for (const side of [-1, 1] as const) {
      const mirror = (id: BodyPointId): BodyPointId =>
        (side === -1 ? id : (partnerOf(id) ?? id));
      const ids = chain.map(mirror);
      const axis = ids.map((id) => ({
        x: body.positions[id].x * S,
        y: body.positions[id].y * S,
      }));
      const thick = ids.map((id) => limbRadius(body, id) * S);
      /*
       * A LEG STARTS AT THE PELVIS, NOT AT THE HIP LANDMARK.
       *
       * The hip landmark is on the body's OUTER edge; the leg below it is not.
       * Running the chain from one to the other made both legs splay outward
       * from the hips and cross — a body with its knees on the wrong sides.
       * The leg is extended straight up to the hip's height instead, at the
       * thigh's own x, which is where a leg actually leaves the pelvis.
       */
      if (chain === LEG_CHAIN) {
        const top = axis[0];
        const r = thick[0];
        if (top !== undefined && r !== undefined) {
          axis.unshift({ x: top.x, y: body.positions[mirror('left-hip')].y * S });
          thick.unshift(r);
        }
      }
      const outer = axis.map((p, i) => ({ x: p.x + (thick[i] ?? 0), y: p.y }));
      const inner = [...axis].reverse().map((p, i) => ({
        x: p.x - (thick[thick.length - 1 - i] ?? 0), y: p.y,
      }));
      limbs.push(`${spline(outer)} ${spline(inner).replace(/^M/, 'L')} Z`);
    }
  }
  return { torso, limbs };
}

/** Named for the surface, so a control and a report say the same word. */
export const REGION_TITLE: Record<DeformRegion, string> = {
  shoulder: 'Shoulders', chest: 'Chest', waist: 'Waist', hip: 'Hip', thigh: 'Thigh',
};

/** Which landmarks a region is anchored at, for a surface that wants to show
 * what it is about to move. */
export function anchorsOf(region: DeformRegion): readonly BodyPointId[] {
  return REGION_ANCHORS[region];
}

/** Every landmark a region reaches at all, strongest first — the relationship
 * the brief asks to be visible rather than implied. */
export function reachOf(region: DeformRegion): { id: BodyPointId; weight: number }[] {
  return BODY_POINT_IDS
    .map((id) => ({ id, weight: INFLUENCE[region][id] }))
    .filter((e) => e.weight > 0.005)
    .sort((a, b) => b.weight - a.weight);
}

/** Guard against a landmark the catalogue has and this module forgot. */
export function describes(id: BodyPointId): boolean {
  return bodyPoint(id).id === id;
}
