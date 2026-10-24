/**
 * ══ CUSTOM BODY POINTS — PHASE 6 ══
 *
 * A point a person adds to the body — "Pocket opening", "Collar drop", "Dart
 * apex". It is a BODY POINT, not a note pinned to a picture: a stable id, a
 * name, a place in the model's own coordinates, an optional measurement with
 * the same six semantics the predefined measurements carry, and a symmetry
 * setting that behaves the way a predefined pair does.
 *
 * ── ONE POINT MODEL, TWO ORIGINS — AND WHY CUSTOM ONES HANG FROM THE SKELETON ──
 *
 * `AnatomicalPoint.origin` has carried `'custom'` since Phase 1 for exactly
 * this. A custom point is not added to `BODY_POINTS`, though, and that is a
 * decision rather than a shortcut. The predefined catalogue is a closed union,
 * and the Phase 2 influence tables and the Phase 5 engine are built over it. A
 * point that a person can add, rename and delete cannot belong to a closed
 * union, and putting one there would make every edit a change to the
 * deformation maths — which this phase is required not to touch. So a custom
 * point hangs FROM the skeleton: measurements move the landmarks, and a custom
 * point follows the landmarks it is attached to.
 *
 * ── WHAT IS STORED IS AN ATTACHMENT, NOT A BARE POSITION ──
 *
 * The obvious representation is a normalised (x, y), and it fails the one
 * requirement that matters most. A point placed on the side of the waist must
 * FOLLOW the waist when the waist measurement changes, and follow the hip when
 * somebody re-places the hip landmark on a photograph. A bare (x, y) does
 * neither: it stays where it was and the body moves out from under it.
 *
 * So a custom point stores WHERE ON THE BODY it is, in normalised,
 * body-relative terms:
 *
 *   body  between two consecutive levels of the torso-and-leg column (the same
 *         knots the outline is drawn through), a fraction `t` of the way from
 *         the upper to the lower, and a fraction `v` of the body's half-width at
 *         that height: -1 the left edge, 0 the centre line, +1 the right edge.
 *         Below the hips only the centre line is on "the body"; everything else
 *         there is on a leg.
 *   limb  on one segment of an arm or a leg, a fraction `u` along it and a
 *         fraction `v` of the limb's radius across it.
 *   head  a rigid offset from the base of the neck. The engine carries the head
 *         rigidly on the neck, so a point on it does exactly the same.
 *
 * The normalised (x, y) is DERIVED by resolving the attachment on a body: on
 * the placed body for where the point sits, and on the measurement-deformed
 * body for where it is drawn. One function, two bodies. The point and the
 * outline cannot disagree about where the body is, and there is no second warp
 * for a custom point to drift under.
 *
 * ── THE ATTACHMENT IS THE SAME ON EVERY BODY, SO A DRAG NEEDS NO INVERSE ──
 *
 * The pointer is over the DEFORMED body. Attaching to that body yields
 * coordinates that mean the same thing on any body, so they are stored as they
 * are, and resolving them on the deformed body puts the marker exactly back
 * under the pointer. Phase 5 needed `undeform` for landmarks because a
 * landmark's truth is a placed position. A custom point's truth is relative to
 * the body to begin with.
 *
 * ── SYMMETRY BY CONSTRUCTION ──
 *
 * A symmetric custom point stores ONE attachment, its left marker's. The right
 * marker is the mirror of it: the same level on the other side of the axis
 * (`v -> -v`), or the same fraction along the partner limb. Nothing corrects a
 * right marker back into place, because there is no stored right marker to
 * correct. Left and right are the PICTURE's, the convention `body-points.ts`
 * commits to.
 */
import type { SketchView } from './api';
import {
  LEG_CHAIN, TORSO_CHAIN, limbRadius, referenceHalfWidths, type DeformedBody,
} from './body-deform';
import {
  BODY_POINTS, BODY_POINT_IDS, bodyPoint, centreLineX, type BodyPointId,
  type BodyPointPositions, type Vec2,
} from './body-points';
import {
  KIND_LABEL, readMeasurement, type MeasurementKind, type Validity,
} from './body-measurements';
import type { MeasurementUnit } from './units';

/* ── The model ─────────────────────────────────────────────────────────── */

/**
 * STABLE FOR THE LIFE OF THE POINT, and minted, never derived from anything a
 * person can edit. A label-derived id would change on rename, which is the
 * mistake CLAUDE.md records a palette editor making: one keystroke, a new key,
 * and the row the person was typing into unmounted under them.
 */
export type CustomPointId = `custom-${string}`;

export type CustomSymmetry = 'symmetric' | 'left' | 'right' | 'centre';

export const CUSTOM_SYMMETRIES: readonly CustomSymmetry[] = ['symmetric', 'left', 'right', 'centre'];

export const SYMMETRY_LABEL: Record<CustomSymmetry, string> = {
  symmetric: 'Symmetric', left: 'Left only', right: 'Right only', centre: 'Centre',
};

/** Which of a point's markers — one for a sided or centre point, two for a
 * symmetric one. */
export type MarkerSide = 'left' | 'right' | 'centre';

export type CustomSection = 'head' | 'torso' | 'arm' | 'leg';

/** A limb segment is named by the joint at its LOWER end: `elbow` is the upper
 * arm from the upper-arm landmark to the elbow. */
export type LimbJoint = 'upper-arm' | 'elbow' | 'wrist' | 'thigh' | 'knee' | 'ankle';

export type Attachment =
  | { on: 'head'; dx: number; dy: number }
  | { on: 'body'; from: BodyPointId; t: number; v: number }
  | { on: 'limb'; side: 'left' | 'right'; joint: LimbJoint; u: number; v: number };

/**
 * A custom point's measurement: the SAME six kinds the predefined ones carry,
 * never a new unit system. `valueCm` is null for "this is a vertical distance
 * and nobody has taken it yet", which is a different fact from 0.
 *
 * It is RECORDED with the point and does not drive the body. A "pocket
 * opening" is a garment dimension, not a body parameter, and there is no
 * honest rule for what it would do to a waist.
 */
export interface CustomMeasurement {
  kind: MeasurementKind;
  valueCm: number | null;
}

export interface CustomPoint {
  id: CustomPointId;
  origin: 'custom';
  label: string;
  /** The view it was placed on. Only the front model exists today; the field
   * is here so front/back editing can extend this rather than replace it. */
  view: SketchView;
  symmetry: CustomSymmetry;
  /** For a symmetric point, its LEFT marker's attachment. */
  attachment: Attachment;
  measurement: CustomMeasurement | null;
}

/** Everything a new point needs except where it goes. */
export interface CustomPointDraft {
  label: string;
  view: SketchView;
  symmetry: CustomSymmetry;
  measurement: CustomMeasurement | null;
}

export const MEASUREMENT_KINDS = Object.keys(KIND_LABEL) as MeasurementKind[];

/**
 * 16 random bytes. `getRandomValues` rather than `randomUUID`, because the
 * second exists only in a secure context, and a page served over plain http
 * would throw on the first point anybody added.
 */
export function mintCustomPointId(): CustomPointId {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return `custom-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/* ── The body a point is attached to ───────────────────────────────────── */

/**
 * The column a `body` attachment moves down: the torso's outline knots, then
 * the leg's joints. Every landmark in it is carried by the engine's one
 * vertical map, and the map's breakpoints (neck, hip) are landmarks in it, so
 * interpolating between consecutive levels reproduces the map EXACTLY at any
 * height. Sided knots are read on the left; symmetry makes the right the same.
 */
const LEVELS: readonly BodyPointId[] = [...TORSO_CHAIN, ...LEG_CHAIN];
/** Brackets above this index are torso, where the body has a width. */
const TORSO_BRACKETS = TORSO_CHAIN.length - 1;

const LIMB_JOINTS: readonly LimbJoint[] = ['upper-arm', 'elbow', 'wrist', 'thigh', 'knee', 'ankle'];

type JointName = LimbJoint | 'shoulder' | 'pelvis';

/** The same chains `bodyOutline` draws, as segments. The leg starts at the
 * PELVIS — straight above the thigh, at the hip's height — because that is
 * where the outline starts it, for the reason given there. */
const SEGMENT_FROM: Record<LimbJoint, JointName> = {
  'upper-arm': 'shoulder', elbow: 'upper-arm', wrist: 'elbow',
  thigh: 'pelvis', knee: 'thigh', ankle: 'knee',
};

const LIMB_OF: Record<LimbJoint, 'arm' | 'leg'> = {
  'upper-arm': 'arm', elbow: 'arm', wrist: 'arm', thigh: 'leg', knee: 'leg', ankle: 'leg',
};

const EPS = 1e-9;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function isFiniteVec(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}

function sided(side: 'left' | 'right', name: string): BodyPointId {
  return `${side}-${name}` as BodyPointId;
}

function levelId(i: number): BodyPointId {
  const id = LEVELS[i];
  /* THROW: an index outside the column means an attachment was built against
     a different column than this one, and resolving it anyway would draw the
     point at some other height with full confidence. */
  if (id === undefined) throw new Error(`no body level at ${String(i)}`);
  return id;
}

/**
 * THE BODY A POINT IS PLACED ON, before any measurement or shape touches it.
 * The same form the engine's output has, so one resolver serves both.
 */
export function baseFrame(positions: BodyPointPositions): DeformedBody {
  const scale = {} as Record<BodyPointId, number>;
  for (const id of BODY_POINT_IDS) scale[id] = 1;
  return { positions, halfWidth: referenceHalfWidths(positions), scale };
}

interface Joint { at: Vec2; r: number }

function jointOf(body: DeformedBody, side: 'left' | 'right', name: JointName): Joint {
  if (name === 'pelvis') {
    return {
      at: { x: body.positions[sided(side, 'thigh')].x, y: body.positions[sided(side, 'hip')].y },
      r: limbRadius(body, sided(side, 'thigh')),
    };
  }
  const id = sided(side, name);
  return { at: body.positions[id], r: limbRadius(body, id) };
}

interface Segment { a: Vec2; d: Vec2; len: number; ra: number; rb: number }

function segmentOf(body: DeformedBody, side: 'left' | 'right', joint: LimbJoint): Segment | null {
  const from = jointOf(body, side, SEGMENT_FROM[joint]);
  const to = jointOf(body, side, joint);
  const d = { x: to.at.x - from.at.x, y: to.at.y - from.at.y };
  const len = Math.hypot(d.x, d.y);
  if (len < EPS) return null;
  return { a: from.at, d, len, ra: from.r, rb: to.r };
}

interface Level { index: number; t: number }

/**
 * Which bracket of the column a height falls in, and how far down it.
 *
 * Landmarks are dragged by hand, so the column is not guaranteed to run top to
 * bottom — a bust can be dragged below a waist. A bracket of zero height is
 * skipped rather than divided by, and an inverted one still interpolates
 * correctly, so every answer is finite.
 */
function levelAt(body: DeformedBody, y: number): Level | null {
  let last: number | null = null;
  for (let i = 0; i < LEVELS.length - 1; i += 1) {
    const y0 = body.positions[levelId(i)].y;
    const y1 = body.positions[levelId(i + 1)].y;
    const span = y1 - y0;
    if (Math.abs(span) < EPS) continue;
    last = i;
    const t = (y - y0) / span;
    if (t >= 0 && t <= 1) return { index: i, t };
  }
  /* Below the ankle is the foot, carried on the last leg segment extended —
     which is how the engine carries it too: its vertical map is one straight
     line from the hip down to the floor. */
  if (last !== null) {
    const y0 = body.positions[levelId(last)].y;
    const y1 = body.positions[levelId(last + 1)].y;
    if (y > Math.max(y0, y1)) return { index: last, t: (y - y0) / (y1 - y0) };
  }
  return null;
}

function widthAt(body: DeformedBody, level: Level): number {
  return lerp(
    body.halfWidth[levelId(level.index)], body.halfWidth[levelId(level.index + 1)], level.t,
  );
}

/**
 * WHERE AN ATTACHMENT IS ON A BODY, in normalised frame coordinates.
 *
 * Called with the placed body to get the point's placement, and with the
 * engine's deformed body to get where it is drawn.
 */
export function resolve(body: DeformedBody, a: Attachment): Vec2 {
  const c = centreLineX(body.positions);
  if (a.on === 'head') {
    const neck = body.positions['neck'];
    return { x: c + a.dx, y: neck.y + a.dy };
  }
  if (a.on === 'body') {
    const index = LEVELS.indexOf(a.from);
    if (index < 0 || index >= LEVELS.length - 1) throw new Error(`not a body level: ${a.from}`);
    const lo = body.positions[levelId(index)];
    const hi = body.positions[levelId(index + 1)];
    const w = widthAt(body, { index, t: a.t });
    return { x: c + a.v * w, y: lerp(lo.y, hi.y, a.t) };
  }
  const s = segmentOf(body, a.side, a.joint);
  /* A segment dragged to nothing: the point sits on the joint rather than
     being lost, and moves off it again when the limb is re-placed. */
  if (s === null) return jointOf(body, a.side, a.joint).at;
  const r = lerp(s.ra, s.rb, clamp(a.u, 0, 1));
  const px = -s.d.y / s.len;
  const py = s.d.x / s.len;
  return {
    x: s.a.x + s.d.x * a.u + px * a.v * r,
    y: s.a.y + s.d.y * a.u + py * a.v * r,
  };
}

/**
 * BODY-RELATIVE COORDINATES FOR A POSITION ON A BODY — the inverse of
 * `resolve`, exactly: `resolve(body, attach(body, p, side))` is `p`.
 *
 * Which part of the body takes the point is decided by how deep inside each
 * candidate it sits, as a fraction of that part's own width: the torso by
 * `|v|`, a limb by its distance from the limb's centre line over the limb's
 * radius. A point on the arm where it overlaps the torso's edge goes to the
 * arm; a point in the middle of the waist goes to the torso.
 */
export function attach(body: DeformedBody, at: Vec2, side: MarkerSide): Attachment {
  const c = centreLineX(body.positions);
  const neck = body.positions['neck'];
  const dy = at.y - neck.y;
  const onAxis = side === 'centre';
  if (at.y < neck.y) return { on: 'head', dx: onAxis ? 0 : at.x - c, dy };

  const level = levelAt(body, at.y);
  if (onAxis) {
    return level === null
      ? { on: 'head', dx: 0, dy }
      : { on: 'body', from: levelId(level.index), t: level.t, v: 0 };
  }

  let best: { attachment: Attachment; score: number } | null = null;
  if (level !== null && level.index < TORSO_BRACKETS) {
    const w = widthAt(body, level);
    if (w > EPS) {
      const v = (at.x - c) / w;
      best = { attachment: { on: 'body', from: levelId(level.index), t: level.t, v }, score: Math.abs(v) };
    }
  }
  const limbSide = side === 'right' ? 'right' : 'left';
  for (const joint of LIMB_JOINTS) {
    const s = segmentOf(body, limbSide, joint);
    if (s === null) continue;
    const qx = at.x - s.a.x;
    const qy = at.y - s.a.y;
    const u = (qx * s.d.x + qy * s.d.y) / (s.len * s.len);
    const uc = clamp(u, 0, 1);
    const r = lerp(s.ra, s.rb, uc);
    if (r < EPS) continue;
    const lateral = (qx * -s.d.y + qy * s.d.x) / s.len;
    const score = Math.hypot(qx - s.d.x * uc, qy - s.d.y * uc) / r;
    if (best === null || score < best.score) {
      best = { attachment: { on: 'limb', side: limbSide, joint, u, v: lateral / r }, score };
    }
  }
  /* A body so collapsed that nothing can take the point — every landmark
     dragged onto one spot. Carried rigidly on the neck: finite, exact, and
     still moving with the body rather than lost. */
  return best?.attachment ?? { on: 'head', dx: at.x - c, dy };
}

/* ── Symmetry ──────────────────────────────────────────────────────────── */

const negate = (n: number): number => (n === 0 ? 0 : -n);

/** The other side of the axis. Exact: see the file header. */
export function mirrorAttachment(a: Attachment): Attachment {
  if (a.on === 'head') return { ...a, dx: negate(a.dx) };
  if (a.on === 'body') return { ...a, v: negate(a.v) };
  return { ...a, side: a.side === 'left' ? 'right' : 'left', v: negate(a.v) };
}

export function markerSides(symmetry: CustomSymmetry): readonly MarkerSide[] {
  if (symmetry === 'symmetric') return ['left', 'right'];
  return [symmetry];
}

export function attachmentFor(point: CustomPoint, side: MarkerSide): Attachment {
  return point.symmetry === 'symmetric' && side === 'right'
    ? mirrorAttachment(point.attachment)
    : point.attachment;
}

export function markerKey(id: CustomPointId, side: MarkerSide): string {
  return `${id}-${side}`;
}

export interface CustomMarker { key: string; side: MarkerSide; at: Vec2 }

/** Every marker a point draws, resolved on the given body. */
export function customMarkers(point: CustomPoint, body: DeformedBody): CustomMarker[] {
  return markerSides(point.symmetry).map((side) => ({
    key: markerKey(point.id, side),
    side,
    at: resolve(body, attachmentFor(point, side)),
  }));
}

/**
 * Keep a marker inside the frame and on its own side of the axis.
 *
 * A symmetric marker is limited to the range whose MIRROR is also inside the
 * frame, the rule `movePoint` keeps for a predefined pair, so the partner is
 * placed and never corrected. A sided marker stops at the axis: a left point
 * dragged past the centre line would be a right point with the wrong name.
 * When PLACING, a click on the wrong half is mirrored across instead, because
 * the person chose a height and a distance from the centre, not a side.
 */
function constrain(
  body: DeformedBody, at: Vec2, side: MarkerSide, symmetric: boolean, mirrorAcross: boolean,
): Vec2 {
  const c = centreLineX(body.positions);
  const y = clamp(at.y, 0, 1);
  if (side === 'centre') return { x: c, y };
  let x = at.x;
  if (mirrorAcross && (side === 'left' ? x > c : x < c)) x = 2 * c - x;
  let lo = symmetric ? Math.max(0, 2 * c - 1) : 0;
  let hi = symmetric ? Math.min(1, 2 * c) : 1;
  if (side === 'left') hi = Math.min(hi, c);
  else lo = Math.max(lo, c);
  return { x: clamp(x, lo, hi), y };
}

/** A symmetric point is stored by its left marker, whichever one was moved. */
function canonical(symmetry: CustomSymmetry, side: MarkerSide, a: Attachment): Attachment {
  return symmetry === 'symmetric' && side === 'right' ? mirrorAttachment(a) : a;
}

function placementSide(symmetry: CustomSymmetry, x: number, c: number): MarkerSide {
  if (symmetry === 'symmetric') return x <= c ? 'left' : 'right';
  return symmetry;
}

/**
 * Whether every custom point is where its symmetry says: centre points on the
 * axis, sided markers on their own side, and each symmetric pair a mirror of
 * itself. The model's own verdict, published so a test reads it rather than
 * re-deriving it.
 */
export function customSymmetryHolds(
  points: readonly CustomPoint[], body: DeformedBody, epsilon = 1e-6,
): boolean {
  const c = centreLineX(body.positions);
  for (const point of points) {
    const markers = customMarkers(point, body);
    for (const m of markers) {
      if (!isFiniteVec(m.at)) return false;
      if (m.side === 'centre' && Math.abs(m.at.x - c) > epsilon) return false;
      if (m.side === 'left' && m.at.x > c + epsilon) return false;
      if (m.side === 'right' && m.at.x < c - epsilon) return false;
    }
    const left = markers.find((m) => m.side === 'left');
    const right = markers.find((m) => m.side === 'right');
    if (point.symmetry === 'symmetric') {
      if (left === undefined || right === undefined) return false;
      if (Math.abs(right.at.x - (2 * c - left.at.x)) > epsilon) return false;
      if (Math.abs(right.at.y - left.at.y) > epsilon) return false;
    }
  }
  return true;
}

/* ── Names ─────────────────────────────────────────────────────────────── */

export const LABEL_MAX = 48;

export type LabelProblem = 'empty' | 'too-long' | 'duplicate';

export const LABEL_NOTE: Record<LabelProblem, string> = {
  empty: 'Give the point a name.',
  'too-long': `Keep the name to ${String(LABEL_MAX)} characters.`,
  duplicate: 'A point on this view already has that name.',
};

export function normaliseLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Whether a name can be given to a point on this view.
 *
 * A duplicate is REFUSED, not numbered. Two points both called "Dart apex" on
 * one fitting sheet are two facts nobody can tell apart when the name is read
 * out, and the predefined names count too: a custom "Waist" beside the
 * landmark "Waist" is the same problem. A different view may reuse a name —
 * a front and a back pocket are different points.
 */
export function labelProblem(
  raw: string, points: readonly CustomPoint[], view: SketchView, except: CustomPointId | null,
): LabelProblem | null {
  const label = normaliseLabel(raw);
  if (label === '') return 'empty';
  if (label.length > LABEL_MAX) return 'too-long';
  const key = label.toLowerCase();
  if (BODY_POINTS.some((p) => p.displayName.toLowerCase() === key)) return 'duplicate';
  if (points.some((p) => p.id !== except && p.view === view && p.label.toLowerCase() === key)) {
    return 'duplicate';
  }
  return null;
}

/* ── Measurements ──────────────────────────────────────────────────────── */

/**
 * One set of sanity bounds for every kind. A custom point's quantity is not
 * known in advance — a pocket opening and a circumference are both valid — so
 * the bounds only refuse what no body or garment could be: under half a
 * centimetre, which is a typo, and over three metres, which is a unit mistake.
 */
export const CUSTOM_MEASUREMENT_BOUNDS = { minCm: 0.5, maxCm: 300 } as const;

export function readCustomMeasurement(
  raw: string, unit: MeasurementUnit,
): { value: number | null; validity: Validity } {
  return readMeasurement(raw, unit, CUSTOM_MEASUREMENT_BOUNDS);
}

function measurementProblem(m: CustomMeasurement | null): string | null {
  if (m === null) return null;
  if (!MEASUREMENT_KINDS.includes(m.kind)) return `unknown measurement kind: ${String(m.kind)}`;
  if (m.valueCm === null) return null;
  if (!Number.isFinite(m.valueCm)) return 'measurement is not a number';
  if (m.valueCm < CUSTOM_MEASUREMENT_BOUNDS.minCm || m.valueCm > CUSTOM_MEASUREMENT_BOUNDS.maxCm) {
    return 'measurement is out of range';
  }
  return null;
}

/* ── Operations. Each returns a new list and never mutates the one given. ─ */

/**
 * PLACE A NEW POINT where the pointer is on the drawn body. Null when the
 * point cannot be made — a bad name, a bad measurement, a reused id or a
 * position that is not a number — so a refused point never half-exists.
 */
export function addCustomPoint(
  points: readonly CustomPoint[], body: DeformedBody, id: CustomPointId,
  draft: CustomPointDraft, at: Vec2,
): CustomPoint[] | null {
  if (!isFiniteVec(at)) return null;
  if (points.some((p) => p.id === id)) return null;
  if (labelProblem(draft.label, points, draft.view, null) !== null) return null;
  if (measurementProblem(draft.measurement) !== null) return null;
  const side = placementSide(draft.symmetry, at.x, centreLineX(body.positions));
  const p = constrain(body, at, side, draft.symmetry === 'symmetric', true);
  return [...points, {
    id,
    origin: 'custom',
    label: normaliseLabel(draft.label),
    view: draft.view,
    symmetry: draft.symmetry,
    attachment: canonical(draft.symmetry, side, attach(body, p, side)),
    measurement: draft.measurement,
  }];
}

/** MOVE ONE MARKER. Its partner, if it has one, follows by construction. */
export function moveCustomPoint(
  point: CustomPoint, body: DeformedBody, side: MarkerSide, to: Vec2,
): CustomPoint {
  if (!isFiniteVec(to)) return point;
  if (!markerSides(point.symmetry).includes(side)) return point;
  const p = constrain(body, to, side, point.symmetry === 'symmetric', false);
  return { ...point, attachment: canonical(point.symmetry, side, attach(body, p, side)) };
}

/**
 * CHANGE HOW A POINT IS MIRRORED, keeping it where it is as far as the new
 * setting allows: a centre point keeps its height, a left point made right
 * crosses to the same place on the other side.
 */
export function withSymmetry(
  point: CustomPoint, body: DeformedBody, next: CustomSymmetry,
): CustomPoint {
  if (next === point.symmetry) return point;
  const [from] = markerSides(point.symmetry);
  const at = resolve(body, point.attachment);
  const side: MarkerSide = next === 'symmetric' ? (from === 'right' ? 'right' : 'left') : next;
  const p = constrain(body, at, side, next === 'symmetric', true);
  return { ...point, symmetry: next, attachment: canonical(next, side, attach(body, p, side)) };
}

export function renameCustomPoint(
  points: readonly CustomPoint[], id: CustomPointId, raw: string,
): { points: CustomPoint[]; problem: LabelProblem | null } {
  const target = points.find((p) => p.id === id);
  if (target === undefined) return { points: [...points], problem: null };
  const problem = labelProblem(raw, points, target.view, id);
  if (problem !== null) return { points: [...points], problem };
  return {
    points: points.map((p) => (p.id === id ? { ...p, label: normaliseLabel(raw) } : p)),
    problem: null,
  };
}

/** Set or clear a point's measurement. A measurement that is not valid is
 * refused and the list comes back unchanged. */
export function setCustomMeasurement(
  points: readonly CustomPoint[], id: CustomPointId, measurement: CustomMeasurement | null,
): CustomPoint[] {
  if (measurementProblem(measurement) !== null) return [...points];
  return points.map((p) => (p.id === id ? { ...p, measurement } : p));
}

/** Only ever the one point named. There is no path from here to a predefined
 * landmark: they are not in this list. */
export function deleteCustomPoint(points: readonly CustomPoint[], id: CustomPointId): CustomPoint[] {
  return points.filter((p) => p.id !== id);
}

/* ── What a point is attached to, in words ─────────────────────────────── */

export function sectionOf(a: Attachment): CustomSection {
  if (a.on === 'head') return 'head';
  if (a.on === 'limb') return LIMB_OF[a.joint];
  return LEVELS.indexOf(a.from) < TORSO_BRACKETS ? 'torso' : 'leg';
}

/** The landmarks a point hangs from — its relationship to the skeleton. */
export function attachedTo(a: Attachment): BodyPointId[] {
  if (a.on === 'head') return ['neck'];
  if (a.on === 'body') {
    const index = LEVELS.indexOf(a.from);
    return [a.from, levelId(index + 1)];
  }
  const from = SEGMENT_FROM[a.joint];
  return [sided(a.side, from === 'pelvis' ? 'hip' : from), sided(a.side, a.joint)];
}

export function describeAttachment(a: Attachment): string {
  const [first, second] = attachedTo(a).map((id) => bodyPoint(id).displayName);
  if (second === undefined) return `On the head, carried by the ${(first ?? 'neck').toLowerCase()}`;
  return `Between ${first ?? ''} and ${second.toLowerCase()}`;
}

/* ── Stored form ────────────────────────────────────────────────────────── *
 *
 * WIRED TO STORAGE SINCE 0066, and the shape below is unchanged by it. This
 * used to say there was no column, and that the day one existed the work here
 * would be one call on each side. That is what happened: the specification now
 * owns a row per point, `customPointsFrom` reads those rows, and
 * `parseCustomPoints` — the document reader, kept because a document is still
 * how a point travels in a test or an export — is now a thin wrapper over the
 * same entry reader.
 *
 * WHAT A ROW PER POINT BUYS, AND WHY IT IS NOT THE DOCUMENT. One document is
 * one write for the whole list, and a whole-list write is where an edit to one
 * point erases an edit to another: two markers dragged inside one debounce
 * window, and the second snapshot discards the first. A row addressed by the
 * point's own minted id cannot do that.
 */

export const CUSTOM_POINTS_VERSION = 1;

export function serializeCustomPoints(points: readonly CustomPoint[]): string {
  return JSON.stringify({ version: CUSTOM_POINTS_VERSION, points });
}

export interface ParsedCustomPoints {
  points: CustomPoint[];
  /**
   * What was refused and why. An index of -1 means the document itself was
   * unreadable and NOTHING was loaded, which a caller must not mistake for a
   * body with no custom points: it should keep what it has and say so.
   */
  rejected: { index: number; reason: string }[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, bound: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= bound ? v : null;
}

const VIEWS: readonly SketchView[] = ['front', 'side', 'back'];
const ID_SHAPE = /^custom-[A-Za-z0-9-]{1,64}$/;

function readAttachment(raw: unknown): Attachment | string {
  if (!isRecord(raw)) return 'attachment is missing';
  if (raw['on'] === 'head') {
    const dx = num(raw['dx'], 1);
    const dy = num(raw['dy'], 1);
    if (dx === null || dy === null) return 'head offset is not a usable number';
    return { on: 'head', dx, dy };
  }
  if (raw['on'] === 'body') {
    const from = raw['from'];
    const index = LEVELS.findIndex((id) => id === from);
    if (index < 0 || index >= LEVELS.length - 1) return `not a body level: ${String(from)}`;
    const t = num(raw['t'], 20);
    const v = num(raw['v'], 100);
    if (t === null || v === null) return 'body position is not a usable number';
    if (index >= TORSO_BRACKETS && v !== 0) return 'below the hips a body point must be on the centre line';
    return { on: 'body', from: levelId(index), t, v };
  }
  if (raw['on'] === 'limb') {
    const side = raw['side'];
    const joint = raw['joint'];
    if (side !== 'left' && side !== 'right') return `not a side: ${String(side)}`;
    const found = LIMB_JOINTS.find((j) => j === joint);
    if (found === undefined) return `not a limb joint: ${String(joint)}`;
    const u = num(raw['u'], 20);
    const v = num(raw['v'], 100);
    if (u === null || v === null) return 'limb position is not a usable number';
    return { on: 'limb', side, joint: found, u, v };
  }
  return `unknown attachment: ${String(raw['on'])}`;
}

/** Which side of the axis an attachment puts its point on. */
function sideOf(a: Attachment): MarkerSide {
  if (a.on === 'limb') return a.side;
  const offset = a.on === 'head' ? a.dx : a.v;
  return offset < 0 ? 'left' : offset > 0 ? 'right' : 'centre';
}

function readMeasurementField(raw: unknown): CustomMeasurement | null | string {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) return 'measurement is not an object';
  const kind = MEASUREMENT_KINDS.find((k) => k === raw['kind']);
  if (kind === undefined) return `unknown measurement kind: ${String(raw['kind'])}`;
  const value = raw['valueCm'];
  if (value !== null && typeof value !== 'number') return 'measurement is not a number';
  const m: CustomMeasurement = { kind, valueCm: value };
  return measurementProblem(m) ?? m;
}

function readPoint(raw: unknown, accepted: readonly CustomPoint[]): CustomPoint | string {
  if (!isRecord(raw)) return 'not an object';
  const id = raw['id'];
  if (typeof id !== 'string' || !ID_SHAPE.test(id)) return 'no usable id';
  if (accepted.some((p) => p.id === id)) return `duplicate id ${id}`;
  if (raw['origin'] !== 'custom') return 'not a custom point';
  const view = VIEWS.find((v) => v === raw['view']);
  if (view === undefined) return `unknown view: ${String(raw['view'])}`;
  const symmetry = CUSTOM_SYMMETRIES.find((s) => s === raw['symmetry']);
  if (symmetry === undefined) return `unknown symmetry: ${String(raw['symmetry'])}`;
  const label = raw['label'];
  if (typeof label !== 'string') return 'no label';
  const problem = labelProblem(label, accepted, view, null);
  if (problem !== null) return `label: ${LABEL_NOTE[problem]}`;
  const attachment = readAttachment(raw['attachment']);
  if (typeof attachment === 'string') return attachment;
  /* The stored attachment must agree with the symmetry it claims — a "left
     only" point attached on the right would be drawn somewhere its name says
     it is not. */
  const side = sideOf(attachment);
  const allowed: Record<CustomSymmetry, readonly MarkerSide[]> = {
    symmetric: ['left', 'centre'], left: ['left', 'centre'], right: ['right', 'centre'], centre: ['centre'],
  };
  if (!allowed[symmetry].includes(side)) return `a ${symmetry} point cannot be attached on the ${side}`;
  if (symmetry === 'centre' && attachment.on === 'limb') return 'a centre point cannot be on a limb';
  const measurement = readMeasurementField(raw['measurement']);
  if (typeof measurement === 'string') return measurement;
  return {
    id: id as CustomPointId,
    origin: 'custom',
    label: normaliseLabel(label),
    view,
    symmetry,
    attachment,
    measurement,
  };
}

/**
 * READ A STORED DOCUMENT, refusing what is malformed rather than repairing it.
 *
 * A bad entry is dropped and COUNTED, with the reason — the rest of the
 * document is still true, and throwing it all away over one entry would lose
 * the good points to protect against a bad one. A document that cannot be read
 * at all loads nothing and says so. Nothing here clamps or guesses: a
 * coordinate that is not a number is not moved to 0, because a point drawn in
 * the corner of the frame is indistinguishable from one somebody put there.
 */
export function parseCustomPoints(raw: string): ParsedCustomPoints {
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    return { points: [], rejected: [{ index: -1, reason: 'not JSON' }] };
  }
  if (!isRecord(doc)) return { points: [], rejected: [{ index: -1, reason: 'not an object' }] };
  if (doc['version'] !== CUSTOM_POINTS_VERSION) {
    return { points: [], rejected: [{ index: -1, reason: `unknown version: ${String(doc['version'])}` }] };
  }
  const list = doc['points'];
  if (!Array.isArray(list)) return { points: [], rejected: [{ index: -1, reason: 'no points list' }] };
  return customPointsFrom(list as readonly unknown[]);
}

/**
 * THE SAME READER, over rows rather than a document.
 *
 * What the specification hands back is a list of stored points, and every
 * reason one might not be loadable is the same reason it would not be loadable
 * out of a document — so this is the identical entry reader, not a second one
 * that could drift from it. An entry is REFUSED rather than repaired and the
 * reason is reported, so a point that does not come back is something the
 * surface can say out loud instead of a silent absence.
 */
export function customPointsFrom(rows: readonly unknown[] | undefined): ParsedCustomPoints {
  /* An API that predates 0066 sends no field at all, and for that deployment
     "no points" is simply TRUE — the table it would read did not exist. This
     is not the same as a field that arrived unreadable, which is counted. */
  if (rows === undefined) return { points: [], rejected: [] };
  const points: CustomPoint[] = [];
  const rejected: { index: number; reason: string }[] = [];
  rows.forEach((entry: unknown, index) => {
    const read = readPoint(entry, points);
    if (typeof read === 'string') rejected.push({ index, reason: read });
    else points.push(read);
  });
  return { points, rejected };
}

function sameAttachment(a: Attachment, b: Attachment): boolean {
  if (a.on === 'head') return b.on === 'head' && a.dx === b.dx && a.dy === b.dy;
  if (a.on === 'body') {
    return b.on === 'body' && a.from === b.from && a.t === b.t && a.v === b.v;
  }
  return b.on === 'limb' && a.side === b.side && a.joint === b.joint && a.u === b.u && a.v === b.v;
}

/**
 * WHETHER TWO POINTS ARE THE SAME POINT IN THE SAME STATE — every field, not
 * an identity check.
 *
 * What it is FOR is deciding whether a point needs writing. Spelled out field
 * by field rather than done by stringifying both, because a key-order
 * difference between two objects that mean the same thing would make the
 * surface write on every render, and an added field would be silently excluded
 * from the comparison the day it was added. Here the type makes that a
 * compile error.
 */
export function sameCustomPoint(a: CustomPoint, b: CustomPoint): boolean {
  return a.id === b.id
    && a.label === b.label
    && a.view === b.view
    && a.symmetry === b.symmetry
    && sameAttachment(a.attachment, b.attachment)
    && a.measurement?.kind === b.measurement?.kind
    && (a.measurement?.valueCm ?? null) === (b.measurement?.valueCm ?? null);
}
