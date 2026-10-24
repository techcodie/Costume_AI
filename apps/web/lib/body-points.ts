/**
 * ══ ANATOMICAL POINTS — THE LAYER UNDER THE PICTURE ══
 *
 * ── WHAT THIS IS, AND WHY IT IS NOT ANOTHER WARP ──
 *
 * `lib/body-warp.ts` answers "where does this pixel go when the chest grows".
 * It is a projection, and it starts from bands — a y and a half-width per
 * region — because that is all a photograph can honestly give it.
 *
 * This module answers a question that comes BEFORE that one: WHERE IS THE BODY.
 * A named, dragged, stable set of landmarks, in normalised coordinates, with an
 * explicit centre axis and an explicit symmetry relation between the paired
 * ones. Nothing here deforms anything. It is the state a deformation would read
 * from, and the order matters:
 *
 *     measurement -> body parameters -> POINTS -> relationships
 *                 -> deformation -> proportion -> scale -> body -> clothing
 *
 * Phase 1 builds the third and fourth boxes and stops. `movePoint` moves a
 * landmark and keeps the symmetry; it does not move a pixel, and no caller here
 * pretends otherwise.
 *
 * ── IT IS NOT A SECOND GEOMETRY, DELIBERATELY ──
 *
 * Every landmark that coincides with something the projection already knows is
 * DERIVED from `DEFAULT_BANDS` rather than re-typed beside it. A shoulder is at
 * the shoulder band's y and its half-width; a bust is the chest band; a waist is
 * the waist band; a hip is the hip band. Two tables of body geometry that must
 * agree, edited in two files, is the drift this repository keeps re-finding in
 * other clothes.
 *
 * Four values have no existing source and are stated as new, below: the arm's
 * outward offsets and the knee and ankle heights. `DEFAULT_BANDS` has no arm
 * band and stops at the thigh, so there was nothing to derive them from.
 *
 * ── LEFT AND RIGHT MEAN IMAGE LEFT AND IMAGE RIGHT ──
 *
 * Said here because it is exactly the kind of thing that gets assumed and is
 * then wrong on every figure: `left` is the LOWER x, the side of the picture a
 * viewer's left hand is nearest. On a front-facing reference that is the
 * SUBJECT'S RIGHT side. The two conventions are both defensible and this file
 * commits to the first, because a coordinate convention is what the code has to
 * be consistent about; the surface says so on its own face so nobody has to
 * infer it from a drawing.
 */
import type { BodyRegion } from './api';
import { DEFAULT_BANDS } from './body-warp';

export type BodySide = 'left' | 'right' | 'centre';

/**
 * Where a point sits on the body, as a GROUPING — which limb or section it
 * belongs to.
 *
 * This is NOT `BodyRegion` from `lib/api.ts`, and the two are kept apart on
 * purpose. `BodyRegion` is the vocabulary of WHERE A TAPE GOES, and it is a
 * stored, CHECK-constrained column shared with the API. This is a property of
 * a landmark on a drawing. Collapsing them would make a change to one a silent
 * change to the other.
 */
export type BodyPointRegion = 'torso' | 'arm' | 'leg' | 'axis';

/** Predefined ships with the product; custom is Phase 3 and nothing here
 * creates one. The field exists so the model does not have to change shape
 * when it does. */
export type BodyPointOrigin = 'predefined' | 'custom';

/**
 * Which pair a point belongs to. Null for a point on the centre line, which
 * has no counterpart — and that is a fact worth representing rather than
 * modelling a centre point as its own partner.
 */
export type SymmetryGroup =
  | 'shoulder' | 'upper-arm' | 'elbow' | 'wrist'
  | 'hip' | 'thigh' | 'knee' | 'ankle';

export type BodyPointId =
  | 'neck' | 'upper-bust' | 'bust' | 'under-bust' | 'waist' | 'body-centre'
  | 'left-shoulder' | 'right-shoulder'
  | 'left-upper-arm' | 'right-upper-arm'
  | 'left-elbow' | 'right-elbow'
  | 'left-wrist' | 'right-wrist'
  | 'left-hip' | 'right-hip'
  | 'left-thigh' | 'right-thigh'
  | 'left-knee' | 'right-knee'
  | 'left-ankle' | 'right-ankle';

export interface Vec2 { x: number; y: number }

/**
 * Which way the body is seen. Phase 8: the same body from in front and from
 * behind — one set of landmarks, one set of measurements, two views of them.
 */
export type BodyView = 'front' | 'back';

const BOTH_VIEWS: readonly BodyView[] = ['front', 'back'];

export interface AnatomicalPoint {
  /**
   * STABLE FOR THE LIFE OF THE POINT, and derived from nothing the user can
   * change.
   *
   * The rule this obeys is written down in CLAUDE.md and was paid for once
   * already: a palette editor keyed its rows on the word being typed, so one
   * keystroke unmounted the row and the input lost focus. A landmark's only
   * mutable property is its position, which makes a position-derived id the
   * same mistake in a shape where every gesture would trip it.
   */
  id: BodyPointId;
  /** The machine-facing name — kebab, stable, safe in a test id. */
  name: string;
  /** What a person reads. */
  displayName: string;
  region: BodyPointRegion;
  side: BodySide;
  origin: BodyPointOrigin;
  /** Whether a drag may move it. Every predefined point is movable in Phase 1;
   * the field exists because a derived point in a later phase will not be. */
  movable: boolean;
  symmetryGroup: SymmetryGroup | null;
  /** The point this one hangs from in the skeleton. Null for a root. */
  parent: BodyPointId | null;
  /**
   * The views the point is part of. Every predefined landmark is both: a
   * waist is the same waist from behind, taken at the same height, and a
   * second landmark for it would be a second body to keep in step. What
   * changes between views is its ROLE — see `lib/body-views.ts`.
   */
  views: readonly BodyView[];
  /**
   * THE BRIDGE TO THE MEASUREMENT SYSTEM, and the reason this is not a second
   * product bolted alongside the first.
   *
   * The region a measurement taken AT this landmark would carry — the same
   * vocabulary `SpecificationPom.bodyRegion` stores and `regionForPom`
   * resolves. Null on the axis marker, which is a reference rather than a place
   * a tape is laid.
   */
  measurementRegion: BodyRegion | null;
}

/**
 * WHERE THE AXIS STARTS. The middle of the frame, and the x every centre point
 * opens on.
 *
 * It is a STARTING value, not a constant of the model: the axis is wherever
 * `body-centre` currently is, which is what `centreLineX` reads. A photograph
 * of somebody standing off-centre is the ordinary case, not the exception.
 */
export const DEFAULT_CENTRE_X = 0.5;

/* ── The four values with no existing source ───────────────────────────────
 *
 * `DEFAULT_BANDS` carries shoulder, chest, waist, hip and thigh. It has no arm
 * band and nothing below the thigh, so these are new numbers rather than
 * derived ones, and are marked as such so the next reader does not go looking
 * for the table they came out of. They describe an ordinary standing
 * front-on figure with the arms down and slightly clear of the body.
 */

/** How far the arm hangs OUTSIDE the shoulder band, at each joint down the
 * arm. It grows because the arm is not vertical: the hand rests clear of the
 * hip rather than against it. */
const ARM_CLEARANCE = { upperArm: 0.014, elbow: 0.026, wrist: 0.036 } as const;
/** Knee and ankle heights on a full-length frame with the feet near 0.95. */
const KNEE_Y = 0.725;
const ANKLE_Y = 0.900;
/** How much the legs close toward each other below the thigh. Ankles sit
 * nearer the centre line than thighs do on a standing figure. */
const KNEE_CLOSE = 0.952;
const ANKLE_CLOSE = 0.876;

/* ── Derived from the projection's own bands ───────────────────────────── */

const SHOULDER_Y = DEFAULT_BANDS.shoulder.y;
const BUST_Y = DEFAULT_BANDS.chest.y;
const WAIST_Y = DEFAULT_BANDS.waist.y;
const HIP_Y = DEFAULT_BANDS.hip.y;
const THIGH_Y = DEFAULT_BANDS.thigh.y;

/** Halfway between the shoulder and the fullest part of the bust. */
const UPPER_BUST_Y = (SHOULDER_Y + BUST_Y) / 2;
/** Below the bust, but nearer it than the waist — the ribcage ends well above
 * the natural waist. */
const UNDER_BUST_Y = BUST_Y + (WAIST_Y - BUST_Y) * 0.4;
/** The neck sits above the shoulder by as much as the upper bust sits below
 * it, which keeps the head clear on every frame the shoulder band suits. */
const NECK_Y = SHOULDER_Y - (UPPER_BUST_Y - SHOULDER_Y);

/**
 * The thigh BAND's half-width is measured from the centre line to the OUTER
 * edge of both thighs — its own comment in `body-warp.ts` says so, having been
 * fixed once for exactly this misreading. A thigh LANDMARK is on one leg, so
 * it is half of that.
 */
const THIGH_X = DEFAULT_BANDS.thigh.halfWidth / 2;

/**
 * ── THE ARM'S HEIGHTS ARE RELATIONSHIPS, NOT ART ──
 *
 * On a standing figure the elbow falls at the natural waist and the wrist at
 * the hip. Those are the two relationships figure drawing is taught by, and
 * taking them from the bands rather than typing them means an arm cannot drift
 * away from the torso it hangs on when a band moves.
 */
const ELBOW_Y = WAIST_Y;
const WRIST_Y = HIP_Y;
const UPPER_ARM_Y = (SHOULDER_Y + ELBOW_Y) / 2;

interface PairSpec {
  group: SymmetryGroup;
  displayName: string;
  region: BodyPointRegion;
  measurementRegion: BodyRegion;
  /** Distance from the centre line. Mirrored to produce the two points. */
  offsetX: number;
  y: number;
  /** What each side hangs from: a point on the axis, or the same side's own
   * previous joint. */
  parent: { kind: 'centre'; id: BodyPointId } | { kind: 'same-side'; group: SymmetryGroup };
}

/**
 * ── ONE ROW PER PAIR, NEVER ONE ROW PER POINT ──
 *
 * A left landmark and a right landmark written out separately are two places a
 * y can be typed differently, and a pair whose halves sit at different heights
 * is a body that cannot be symmetric however good the symmetry code is. There
 * is one row, and both points are generated from it.
 */
const PAIRS: readonly PairSpec[] = [
  {
    group: 'shoulder', displayName: 'Shoulder', region: 'torso', measurementRegion: 'shoulder',
    offsetX: DEFAULT_BANDS.shoulder.halfWidth, y: SHOULDER_Y,
    parent: { kind: 'centre', id: 'neck' },
  },
  {
    group: 'upper-arm', displayName: 'Upper arm', region: 'arm', measurementRegion: 'sleeve',
    offsetX: DEFAULT_BANDS.shoulder.halfWidth + ARM_CLEARANCE.upperArm, y: UPPER_ARM_Y,
    parent: { kind: 'same-side', group: 'shoulder' },
  },
  {
    group: 'elbow', displayName: 'Elbow', region: 'arm', measurementRegion: 'sleeve',
    offsetX: DEFAULT_BANDS.shoulder.halfWidth + ARM_CLEARANCE.elbow, y: ELBOW_Y,
    parent: { kind: 'same-side', group: 'upper-arm' },
  },
  {
    group: 'wrist', displayName: 'Wrist', region: 'arm', measurementRegion: 'sleeve',
    offsetX: DEFAULT_BANDS.shoulder.halfWidth + ARM_CLEARANCE.wrist, y: WRIST_Y,
    parent: { kind: 'same-side', group: 'elbow' },
  },
  {
    group: 'hip', displayName: 'Hip', region: 'torso', measurementRegion: 'hip',
    offsetX: DEFAULT_BANDS.hip.halfWidth, y: HIP_Y,
    parent: { kind: 'centre', id: 'waist' },
  },
  {
    group: 'thigh', displayName: 'Thigh', region: 'leg', measurementRegion: 'thigh',
    offsetX: THIGH_X, y: THIGH_Y,
    parent: { kind: 'same-side', group: 'hip' },
  },
  {
    group: 'knee', displayName: 'Knee', region: 'leg', measurementRegion: 'knee',
    offsetX: THIGH_X * KNEE_CLOSE, y: KNEE_Y,
    parent: { kind: 'same-side', group: 'thigh' },
  },
  {
    group: 'ankle', displayName: 'Ankle', region: 'leg', measurementRegion: 'ankle',
    offsetX: THIGH_X * ANKLE_CLOSE, y: ANKLE_Y,
    parent: { kind: 'same-side', group: 'knee' },
  },
];

interface CentreSpec {
  id: BodyPointId;
  displayName: string;
  region: BodyPointRegion;
  measurementRegion: BodyRegion | null;
  y: number;
  parent: BodyPointId | null;
}

/**
 * The points ON the axis.
 *
 * `body-centre` is last and is deliberately NOT part of the torso chain. It is
 * the axis marker — the thing `centreLineX` reads and the handle that moves the
 * whole figure sideways. Giving it a parent would put a bone between a joint
 * and a reference, which is the "arbitrary lines called relationships" the
 * skeleton below is careful not to be.
 *
 * ── WHERE A FUTURE POINT GOES ──
 *
 * A new centre landmark is one row here and one arm of `BodyPointId`; a new
 * pair is one row in `PAIRS` and two arms. Back width and the neck's own girth
 * points are the named Phase 3 candidates and neither needs anything below
 * this line to change.
 */
const CENTRES: readonly CentreSpec[] = [
  { id: 'neck', displayName: 'Neck', region: 'torso', measurementRegion: 'neck', y: NECK_Y, parent: null },
  { id: 'upper-bust', displayName: 'Upper bust', region: 'torso', measurementRegion: 'chest', y: UPPER_BUST_Y, parent: 'neck' },
  { id: 'bust', displayName: 'Bust', region: 'torso', measurementRegion: 'chest', y: BUST_Y, parent: 'upper-bust' },
  { id: 'under-bust', displayName: 'Under bust', region: 'torso', measurementRegion: 'chest', y: UNDER_BUST_Y, parent: 'bust' },
  { id: 'waist', displayName: 'Waist', region: 'torso', measurementRegion: 'waist', y: WAIST_Y, parent: 'under-bust' },
  { id: 'body-centre', displayName: 'Body centre', region: 'axis', measurementRegion: null, y: 0.5, parent: null },
];

function sidedId(side: 'left' | 'right', group: SymmetryGroup): BodyPointId {
  return `${side}-${group}` as BodyPointId;
}

function buildCatalogue(): readonly AnatomicalPoint[] {
  const out: AnatomicalPoint[] = [];
  for (const c of CENTRES) {
    out.push({
      id: c.id, name: c.id, displayName: c.displayName, region: c.region,
      side: 'centre', origin: 'predefined', movable: true, symmetryGroup: null,
      parent: c.parent, measurementRegion: c.measurementRegion, views: BOTH_VIEWS,
    });
  }
  for (const pair of PAIRS) {
    for (const side of ['left', 'right'] as const) {
      out.push({
        id: sidedId(side, pair.group),
        name: sidedId(side, pair.group),
        displayName: `${side === 'left' ? 'Left' : 'Right'} ${pair.displayName.toLowerCase()}`,
        region: pair.region,
        side,
        origin: 'predefined',
        movable: true,
        symmetryGroup: pair.group,
        parent: pair.parent.kind === 'centre' ? pair.parent.id : sidedId(side, pair.parent.group),
        measurementRegion: pair.measurementRegion,
        views: BOTH_VIEWS,
      });
    }
  }
  return out;
}

export const BODY_POINTS: readonly AnatomicalPoint[] = buildCatalogue();

export const BODY_POINT_IDS: readonly BodyPointId[] = BODY_POINTS.map((p) => p.id);

const BY_ID = new Map<BodyPointId, AnatomicalPoint>(BODY_POINTS.map((p) => [p.id, p]));

export function bodyPoint(id: BodyPointId): AnatomicalPoint {
  const found = BY_ID.get(id);
  /*
   * THROW, because continuing produces a confident falsehood.
   *
   * `BodyPointId` is a closed union and the catalogue is built from it, so an
   * unknown id means the two have come apart. Returning a placeholder would
   * put a landmark at (0,0) — a point on a body, drawn in the corner of the
   * frame, indistinguishable from one somebody dragged there.
   */
  if (found === undefined) throw new Error(`unknown body point: ${String(id)}`);
  return found;
}

export type BodyPointPositions = Readonly<Record<BodyPointId, Vec2>>;

/**
 * ── THE SKELETON, DERIVED FROM THE PARENTS AND FROM NOTHING ELSE ──
 *
 * One edge per point that has a parent. Written this way rather than as a list
 * of pairs so a connection CANNOT exist between two points that are not related
 * in the model — a hand-kept list of line segments beside a hand-kept list of
 * parents is two spellings of one fact, and the drawing is the copy that would
 * silently win.
 */
export interface PointConnection { from: BodyPointId; to: BodyPointId }

export const POINT_CONNECTIONS: readonly PointConnection[] = BODY_POINTS
  .filter((p): p is AnatomicalPoint & { parent: BodyPointId } => p.parent !== null)
  .map((p) => ({ from: p.parent, to: p.id }));

export function childrenOf(id: BodyPointId): readonly BodyPointId[] {
  return BODY_POINTS.filter((p) => p.parent === id).map((p) => p.id);
}

/** The other half of a pair, or null for a point on the axis. */
export function partnerOf(id: BodyPointId): BodyPointId | null {
  const point = bodyPoint(id);
  if (point.symmetryGroup === null || point.side === 'centre') return null;
  return sidedId(point.side === 'left' ? 'right' : 'left', point.symmetryGroup);
}

/** Six decimal places, the same precision the actor workspace stores an anchor
 * at. Enough to address any display exactly; short enough that a coordinate
 * read back out of an attribute is the number that was written. */
function round(n: number): number {
  return Number(n.toFixed(6));
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export const DEFAULT_POSITIONS: BodyPointPositions = (() => {
  const out: Partial<Record<BodyPointId, Vec2>> = {};
  for (const c of CENTRES) out[c.id] = { x: DEFAULT_CENTRE_X, y: round(c.y) };
  for (const pair of PAIRS) {
    out[sidedId('left', pair.group)] = { x: round(DEFAULT_CENTRE_X - pair.offsetX), y: round(pair.y) };
    out[sidedId('right', pair.group)] = { x: round(DEFAULT_CENTRE_X + pair.offsetX), y: round(pair.y) };
  }
  return out as Record<BodyPointId, Vec2>;
})();

/**
 * ── IS THIS LANDMARK WHERE THE MODEL WOULD PUT IT? ──
 *
 * The question the storage layer asks before writing: a landmark at its
 * standard position has NO ROW, so that "nobody moved this" and "somebody
 * deliberately put it back" cannot read the same the day the standard
 * positions are revised. One follows the revision; the other must not.
 *
 * Exact equality is right here and an epsilon would be wrong. Both sides are
 * rounded to six places by `movePoint` and by `DEFAULT_POSITIONS` alike, so a
 * landmark returned to standard is bit-identical — and a tolerance would
 * quietly discard a placement somebody made a thousandth away from default,
 * which is a placement.
 */
export function isDefaultPosition(id: BodyPointId, at: Vec2): boolean {
  const home = DEFAULT_POSITIONS[id];
  return at.x === home.x && at.y === home.y;
}

/**
 * ── THE STORED LANDMARKS, OVER THE STANDARD ONES ──
 *
 * Every landmark the specification has a row for replaces its default; every
 * landmark it does not keeps the default. That is the whole load rule, and it
 * is why an absent row is not a missing value — it is an answer.
 *
 * REFUSES rather than repairs. A coordinate that is not a usable number is
 * dropped back to its standard position rather than clamped to the edge of the
 * frame: a landmark drawn in the corner is indistinguishable from one somebody
 * put there, and the standard position is at least a position the model itself
 * chose.
 */
export function landmarksFrom(
  saved: Record<string, { x: number; y: number }> | undefined,
): BodyPointPositions {
  if (saved === undefined) return DEFAULT_POSITIONS;
  const out: Record<BodyPointId, Vec2> = { ...DEFAULT_POSITIONS };
  let moved = false;
  for (const id of BODY_POINT_IDS) {
    const at = saved[id];
    if (at === undefined) continue;
    if (typeof at.x !== 'number' || typeof at.y !== 'number') continue;
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) continue;
    if (at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1) continue;
    out[id] = { x: round(at.x), y: round(at.y) };
    moved = true;
  }
  /* Nothing stored, or nothing usable: hand back the shared constant rather
     than a copy, so an untouched body is referentially the default. */
  return moved ? out : DEFAULT_POSITIONS;
}

/** WHERE THE AXIS IS RIGHT NOW. Read from `body-centre` rather than held
 * beside it, so there is no second copy to fall out of step. */
export function centreLineX(positions: BodyPointPositions): number {
  return positions['body-centre'].x;
}

/** The mirror of an x about the axis. The whole of the symmetry relation. */
export function reflectX(x: number, centre: number): number {
  return round(2 * centre - x);
}

/**
 * ── MOVING A LANDMARK, WITH THE SYMMETRY KEPT ──
 *
 * Three behaviours, because three kinds of point are being moved:
 *
 *   `body-centre`  the AXIS. Sideways it carries the whole figure, so every
 *                  offset — and therefore every symmetric pair — is preserved
 *                  exactly. Vertically it moves alone: the axis is vertical,
 *                  and its height is only where the handle sits on it.
 *   a centre point x is LOCKED to the axis. A bust that can slide off the
 *                  centre line is not a centre point, and letting one do so
 *                  quietly is how a "symmetrical" body ends up crooked.
 *   a paired point moves freely, and its partner takes the mirrored x and the
 *                  SAME y. Same height is the other half of symmetry and the
 *                  half that is easy to forget.
 *
 * ── WHY THE DRAGGED POINT IS CLAMPED AND THE PARTNER NEVER IS ──
 *
 * Both have to stay inside the workspace. Clamping them INDEPENDENTLY is the
 * obvious way and it breaks the invariant this function exists to hold: the
 * partner stops at the wall, the dragged point keeps going, and the pair is
 * asymmetric while the code that made it is named `movePoint`... with symmetry.
 * So the dragged point is clamped to the range whose MIRROR is also in range,
 * and the partner is placed, never corrected.
 */
export function movePoint(
  positions: BodyPointPositions, id: BodyPointId, to: Vec2,
): BodyPointPositions {
  const point = bodyPoint(id);
  if (!point.movable) return positions;
  const next: Record<BodyPointId, Vec2> = { ...positions };

  if (id === 'body-centre') {
    const current = positions['body-centre'];
    /* How far the figure MAY travel before some point leaves the frame. The
       limit is the whole body's, not this handle's — dragging the axis moves
       twenty-two landmarks and the first one to reach an edge stops all of
       them, which is what keeps every offset intact. */
    let minX = 1;
    let maxX = 0;
    for (const pid of BODY_POINT_IDS) {
      minX = Math.min(minX, positions[pid].x);
      maxX = Math.max(maxX, positions[pid].x);
    }
    const wanted = clamp01(to.x) - current.x;
    const dx = Math.min(1 - maxX, Math.max(-minX, wanted));
    for (const pid of BODY_POINT_IDS) {
      next[pid] = { x: round(positions[pid].x + dx), y: positions[pid].y };
    }
    next['body-centre'] = { x: next['body-centre'].x, y: round(clamp01(to.y)) };
    return next;
  }

  const centre = centreLineX(positions);

  if (point.side === 'centre') {
    next[id] = { x: round(centre), y: round(clamp01(to.y)) };
    return next;
  }

  /* The mirror of `x` is `2c - x`, so `x` is in range exactly when it is in
     [2c - 1, 2c] as well as in [0, 1]. Intersect, then clamp once. */
  const low = Math.max(0, 2 * centre - 1);
  const high = Math.min(1, 2 * centre);
  const x = round(Math.min(high, Math.max(low, to.x)));
  const y = round(clamp01(to.y));
  next[id] = { x, y };
  const partner = partnerOf(id);
  if (partner !== null) next[partner] = { x: reflectX(x, centre), y };
  return next;
}

/**
 * Whether every pair is still a mirror of itself about the current axis.
 *
 * Exported because it is the claim the drag code has to keep, and a claim
 * worth asserting is worth naming: the surface publishes the answer so a test
 * reads the MODEL'S own verdict rather than re-implementing the comparison and
 * asserting its own arithmetic agrees with itself.
 */
/**
 * ── WHY THE TOLERANCE IS 1e-5 AND NOT ZERO ──
 *
 * Positions are rounded to six places on the way out, and dragging the AXIS
 * adds the same offset to twenty-two coordinates that are each rounded
 * independently. Three roundings can therefore separate a pair by a little more
 * than one unit in the sixth place, which is not a broken invariant — it is the
 * invariant holding, measured with a ruler finer than the numbers it is reading.
 *
 * 1e-5 of a frame is a hundredth of a pixel on a 900px reference: far below
 * anything a person or a renderer can resolve, and far above the noise. A
 * tolerance of zero here would fail on correct data, which is the worse of the
 * two errors — a guard that cries wolf gets relaxed by whoever meets it next,
 * and they will not stop at the right place.
 */
export function symmetryHolds(positions: BodyPointPositions, epsilon = 1e-5): boolean {
  const centre = centreLineX(positions);
  for (const point of BODY_POINTS) {
    if (point.side === 'centre') {
      if (Math.abs(positions[point.id].x - centre) > epsilon) return false;
      continue;
    }
    const partner = partnerOf(point.id);
    if (partner === null) return false;
    const here = positions[point.id];
    const there = positions[partner];
    if (Math.abs(there.x - (2 * centre - here.x)) > epsilon) return false;
    if (Math.abs(there.y - here.y) > epsilon) return false;
  }
  return true;
}
