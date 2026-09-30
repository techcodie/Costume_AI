/**
 * ══ CURVES — THE SHAPE OF AN EDGE BETWEEN TWO LANDMARKS ══
 *
 *     measurements -> landmarks -> half-widths -> OUTLINE -> curves
 *
 * The outline passes through the landmarks, and between two of them it takes
 * whatever shape the spline gives it. Where the landmarks either side happen to
 * line up — the bust, the under bust and the waist of the standard body are
 * exactly collinear — that shape is a straight line, and a straight line under
 * a bust reads as a polygon, not a body.
 *
 * A CURVE CONTROL is one point on that edge, half way between its two
 * landmarks, that can be pushed off the line to bend it:
 *
 *        A
 *         \
 *          ●   the midpoint: pushed out, the edge bows out; pushed in, it bows in
 *         /
 *        B
 *
 * ── IT IS A SHAPE, NEVER A SIZE ──
 *
 * The bend is stored as a FRACTION OF THE SPAN'S OWN LENGTH, measured across
 * it. Never a screen position: the two landmarks are wherever the measurements
 * put them, so a bigger bust carries the span, and the bend rides on it at the
 * same proportion. The measurements stay the source of truth for where the
 * body is and how wide; a curve only says what shape the edge has in between.
 *
 * ── HOW A BEND IS DRAWN, AND WHY IT CANNOT KINK ──
 *
 * The unbent edge is one cubic piece of the outline's spline. It is split in
 * half exactly (de Casteljau at t = 0.5) — two pieces that ARE the original
 * curve — and the middle knot is moved along with its two handles. Both ends
 * keep the tangent they had, so the edge still meets its neighbours smoothly,
 * and the midpoint keeps a single tangent, so the bend itself is smooth. With
 * no bend the two halves are the original curve, point for point.
 *
 * ── SYMMETRY ──
 *
 * One number per curve, shared by both sides — the same rule a landmark pair
 * keeps. Each side computes its own bend outward from its own edge, so the
 * left is the mirror of the right because the body is, not because one was
 * copied from the other.
 */
import {
  ARM_CHAIN, LEG_CHAIN, TORSO_CHAIN, cubicCommand, limbRadius, splineSegments,
  type BodyOutline, type CubicSegment, type DeformedBody,
} from './body-deform';
import { partnerOf, type BodyPointId, type BodyView, type Vec2 } from './body-points';

/**
 * Named for the EDGE or LINE they bend, never for a landmark: `under-bust` is
 * a landmark and `under-bust-line` is the curve beneath the bust, and the two
 * are different things that must never be read as one. An outline curve is a
 * `-side` (or the shoulder's slope); a contour inside the body is a `-line`.
 */
export type CurveId =
  | 'shoulder-slope' | 'bust-side' | 'waist-side' | 'hip-side' | 'thigh-side'
  | 'under-bust-line' | 'blade-line' | 'seat-line';

export type CurveSide = 'left' | 'right';

export interface CurveDef {
  id: CurveId;
  /** What a person reads. The same edge has a different role from behind. */
  name: Readonly<Partial<Record<BodyView, string>>>;
  /** The views it is drawn and edited in. */
  views: readonly BodyView[];
  /**
   * `outline`: the body's own edge — the same silhouette from in front and
   * from behind, so one bend serves both views. `contour`: a line drawn inside
   * the body that only one view shows.
   */
  kind: 'outline' | 'contour';
  /** Stops on the person's bend, as a fraction of the span. Chosen so the
   * furthest a drag can go still draws a body and never folds the edge. */
  min: number;
  max: number;
}

const BOTH: readonly BodyView[] = ['front', 'back'];

/**
 * ONLY WHERE A CURVE CHANGES WHAT THE BODY LOOKS LIKE.
 *
 * Six in front and seven behind, and no more. The neck to the shoulder, the
 * side of the bust, the waist, the hip and the outer thigh are where a body's
 * edge is a curve that differs from person to person; the forearm and the shin
 * are not, and a handle there would be a circle with nothing to say. Each view
 * adds the lines only it shows: under the bust in front, the blades and the
 * seat behind.
 */
export const CURVES: readonly CurveDef[] = [
  { id: 'shoulder-slope', name: { front: 'Shoulder slope', back: 'Upper back' }, views: BOTH, kind: 'outline', min: -0.2, max: 0.2 },
  { id: 'bust-side', name: { front: 'Side of bust', back: 'Side of back' }, views: BOTH, kind: 'outline', min: -0.15, max: 0.15 },
  { id: 'waist-side', name: { front: 'Waist', back: 'Back waist' }, views: BOTH, kind: 'outline', min: -0.2, max: 0.2 },
  { id: 'hip-side', name: { front: 'Hip', back: 'Hip' }, views: BOTH, kind: 'outline', min: -0.2, max: 0.25 },
  { id: 'thigh-side', name: { front: 'Outer thigh', back: 'Outer thigh' }, views: BOTH, kind: 'outline', min: -0.12, max: 0.15 },
  { id: 'under-bust-line', name: { front: 'Under bust' }, views: ['front'], kind: 'contour', min: -0.3, max: 0.3 },
  { id: 'blade-line', name: { back: 'Shoulder blade' }, views: ['back'], kind: 'contour', min: -0.15, max: 0.3 },
  { id: 'seat-line', name: { back: 'Seat' }, views: ['back'], kind: 'contour', min: -0.3, max: 0.3 },
];

export const CURVE_IDS: readonly CurveId[] = CURVES.map((c) => c.id);

const BY_ID = new Map<CurveId, CurveDef>(CURVES.map((c) => [c.id, c]));

export function curveDef(id: CurveId): CurveDef {
  const found = BY_ID.get(id);
  /* THROW: the id union and the catalogue have come apart, and drawing a
     handle for a curve nothing describes would be a handle that bends nothing. */
  if (found === undefined) throw new Error(`unknown curve: ${String(id)}`);
  return found;
}

export function curveName(id: CurveId, view: BodyView): string {
  const def = curveDef(id);
  return def.name[view] ?? def.name.front ?? def.name.back ?? id;
}

export function curvesIn(view: BodyView): readonly CurveDef[] {
  return CURVES.filter((c) => c.views.includes(view));
}

/** The person's bends, one number per curve. Absent is no bend: the curve's
 * natural shape. */
export type CurveBends = Readonly<Partial<Record<CurveId, number>>>;

export const NO_BENDS: CurveBends = {};

/** One arrow-key press, as a fraction of the span. */
export const BEND_STEP = 0.02;

export function clampBend(id: CurveId, bend: number): number {
  const def = curveDef(id);
  if (!Number.isFinite(bend)) return 0;
  return Number(Math.min(def.max, Math.max(def.min, bend)).toFixed(4));
}

/**
 * The saved map, read back as bends.
 *
 * Keys the specification does not carry are simply absent, which is a curve at
 * its natural shape — the database refuses a stored zero precisely so the two
 * cannot be confused. Anything outside the catalogue or outside a curve's own
 * stops is dropped rather than drawn: a row written by an older client should
 * not be able to fold an edge.
 */
export function curveBendsFrom(saved: Record<string, number> | undefined): CurveBends {
  if (saved === undefined) return NO_BENDS;
  const out: Partial<Record<CurveId, number>> = {};
  for (const id of CURVE_IDS) {
    const raw = saved[id];
    if (raw === undefined || !Number.isFinite(raw)) continue;
    const bend = clampBend(id, raw);
    if (bend !== 0) out[id] = bend;
  }
  return out;
}

export function bendOf(bends: CurveBends, id: CurveId): number {
  const v = bends[id];
  return v === undefined || !Number.isFinite(v) ? 0 : v;
}

export function isBent(bends: CurveBends): boolean {
  return CURVE_IDS.some((id) => bendOf(bends, id) !== 0);
}

/* ── One bendable span ─────────────────────────────────────────────────── */

/**
 * A span with a midpoint that can be pushed across it.
 *
 * `rest` is where the midpoint sits with no bend from the person — the
 * curve's natural shape. `normal` is the direction a POSITIVE bend moves it,
 * as a unit vector in real proportions (x scaled by the picture's aspect), so
 * "across the span" is across it as a person sees it rather than as the
 * stretched 0–1 box has it. `length` is the span's length in the same units.
 */
export interface BendableSpan {
  a: Vec2;
  b: Vec2;
  rest: Vec2;
  normal: Vec2;
  length: number;
  aspect: number;
}

/** Which way a positive bend goes: away from the centre line, or down. */
type Towards = { outward: -1 | 1 } | 'down';

function span(a: Vec2, b: Vec2, rest: Vec2, towards: Towards, aspect: number): BendableSpan {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { a, b, rest, normal: { x: 0, y: 0 }, length: 0, aspect };
  let nx = dy / length;
  let ny = -dx / length;
  const flip = towards === 'down' ? ny < 0 : nx * towards.outward < 0;
  if (flip) { nx = -nx; ny = -ny; }
  return { a, b, rest, normal: { x: nx, y: ny }, length, aspect };
}

/** How far a bend moves the midpoint, in the frame's 0–1 units. */
function offsetOf(s: BendableSpan, bend: number): Vec2 {
  return { x: (s.normal.x * bend * s.length) / s.aspect, y: s.normal.y * bend * s.length };
}

/** Where the midpoint is at a bend. */
export function bentMidpoint(s: BendableSpan, bend: number): Vec2 {
  const d = offsetOf(s, bend);
  return { x: s.rest.x + d.x, y: s.rest.y + d.y };
}

/**
 * THE BEND A POINTER ASKS FOR: how far it is from the resting midpoint,
 * across the span, as a fraction of the span. Only the component across the
 * span counts — sliding along it does nothing, so a handle cannot be dragged
 * off its own edge.
 */
export function bendToward(s: BendableSpan, at: Vec2): number {
  if (s.length === 0) return 0;
  const along = (at.x - s.rest.x) * s.aspect * s.normal.x + (at.y - s.rest.y) * s.normal.y;
  return along / s.length;
}

/** A frame aspect that can be used: the picture's own, or the stand-in's. */
export function usableAspect(aspect: number): number {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 0.75;
}

/* ── Splitting a cubic piece in half, exactly ─────────────────────────── */

function mid(p: Vec2, q: Vec2): Vec2 {
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
}

function add(p: Vec2, d: Vec2): Vec2 {
  return { x: p.x + d.x, y: p.y + d.y };
}

function halves(s: CubicSegment): [CubicSegment, CubicSegment] {
  const q0 = mid(s.p0, s.c1);
  const q1 = mid(s.c1, s.c2);
  const q2 = mid(s.c2, s.p3);
  const r0 = mid(q0, q1);
  const r1 = mid(q1, q2);
  const m = mid(r0, r1);
  return [{ p0: s.p0, c1: q0, c2: r0, p3: m }, { p0: m, c1: r1, c2: q2, p3: s.p3 }];
}

/** The two halves with the middle knot and its two handles moved by `d`. */
function bentHalves(s: CubicSegment, d: Vec2): [CubicSegment, CubicSegment] {
  const [l, r] = halves(s);
  return [
    { p0: l.p0, c1: l.c1, c2: add(l.c2, d), p3: add(l.p3, d) },
    { p0: add(r.p0, d), c1: add(r.c1, d), c2: r.c2, p3: r.p3 },
  ];
}

function scaled(s: CubicSegment): CubicSegment {
  const k = (p: Vec2): Vec2 => ({ x: p.x * 100, y: p.y * 100 });
  return { p0: k(s.p0), c1: k(s.c1), c2: k(s.c2), p3: k(s.p3) };
}

function toPath(segments: readonly CubicSegment[]): string {
  const head = segments[0]?.p0;
  if (head === undefined) return '';
  return `M ${(head.x * 100).toFixed(4)} ${(head.y * 100).toFixed(4)}`
    + segments.map((s) => cubicCommand(scaled(s))).join('');
}

/** Continue a path already started — the second side of a closed shape. */
function continuePath(segments: readonly CubicSegment[]): string {
  const head = segments[0]?.p0;
  if (head === undefined) return '';
  return ` L ${(head.x * 100).toFixed(4)} ${(head.y * 100).toFixed(4)}`
    + segments.map((s) => cubicCommand(scaled(s))).join('');
}

/**
 * A QUADRATIC THROUGH ITS OWN MIDPOINT, emitted as its two exact halves so the
 * midpoint is a knot of the path — the handle a person drags is a point the
 * line actually passes through, not a control floating off it.
 */
export function quadThrough(a: Vec2, m: Vec2, b: Vec2): string {
  const c = { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
  const c1 = mid(a, c);
  const c2 = mid(c, b);
  const f = (p: Vec2): string => `${(p.x * 100).toFixed(4)} ${(p.y * 100).toFixed(4)}`;
  return `M ${f(a)} Q ${f(c1)} ${f(m)} Q ${f(c2)} ${f(b)}`;
}

/** The midpoint of a quadratic from its control point. */
export function quadMidpoint(a: Vec2, c: Vec2, b: Vec2): Vec2 {
  return { x: (a.x + 2 * c.x + b.x) / 4, y: (a.y + 2 * c.y + b.y) / 4 };
}

/* ── The outline, with its curves ──────────────────────────────────────── */

/**
 * WHAT EACH OUTLINE CURVE LOOKS LIKE BEFORE ANYBODY TOUCHES IT.
 *
 * The standard body's bust, under bust and waist are collinear, so its side
 * is straight there. These bends are the shape a figure drawing gives that
 * edge: the side rounds just under the bust and draws in to the waist, the
 * hip rounds out below it, the thigh carries on from the hip. Small on
 * purpose — the widest point at the bust must stay AT the bust landmark, and
 * a larger bend under it put a lump on the ribs. Stated as fractions of each
 * span, so on every body the same shape is drawn at that body's size.
 */
export const NATURAL_BEND: Readonly<Partial<Record<CurveId, number>>> = {
  'shoulder-slope': 0.05,
  'bust-side': 0.04,
  'waist-side': -0.04,
  'hip-side': 0.05,
  'thigh-side': 0.04,
};

/** Which piece of which chain each outline curve bends, as the landmarks at
 * its two ends — so a reordered chain throws rather than bending the wrong
 * span. */
const OUTLINE_SPAN: Readonly<Partial<Record<CurveId, { chain: 'torso' | 'leg'; from: BodyPointId; to: BodyPointId }>>> = {
  'shoulder-slope': { chain: 'torso', from: 'neck', to: 'left-shoulder' },
  'bust-side': { chain: 'torso', from: 'bust', to: 'under-bust' },
  'waist-side': { chain: 'torso', from: 'under-bust', to: 'waist' },
  'hip-side': { chain: 'torso', from: 'waist', to: 'left-hip' },
  /* The leg's outline starts at the pelvis, at the hip's height, and the
     first piece runs down to the thigh — the outer hip into the thigh. */
  'thigh-side': { chain: 'leg', from: 'left-hip', to: 'left-thigh' },
};

function spanIndex(id: CurveId): { chain: 'torso' | 'leg'; index: number } | null {
  const s = OUTLINE_SPAN[id];
  if (s === undefined) return null;
  /* The leg outline is [pelvis, thigh, knee, ankle]; the pelvis stands in for
     the hip here, because that is the knot at the hip's height. */
  const chain: readonly BodyPointId[] = s.chain === 'torso' ? TORSO_CHAIN : ['left-hip', ...LEG_CHAIN];
  const index = chain.indexOf(s.from);
  if (index < 0 || chain[index + 1] !== s.to) {
    throw new Error(`curve ${id} does not span ${s.from} -> ${s.to} in the ${s.chain} chain`);
  }
  return { chain: s.chain, index };
}

/** A handle as drawn: which curve, which side, where, and the span it bends. */
export interface CurveHandle {
  id: CurveId;
  side: CurveSide;
  at: Vec2;
  span: BendableSpan;
  /** The stretch of line this handle bends, as a path on the 0–100 box — what
   * the surface lights up while the handle is in use. */
  path: string;
}

interface BentChain {
  segments: CubicSegment[];
  handles: CurveHandle[];
}

/**
 * Bend one side's chain. `knots` runs in the order the path draws them;
 * `forward` says whether that is top to bottom, so a span named top-down finds
 * its piece on a side drawn bottom-up.
 *
 * ── THE MIDPOINT IS A KNOT, SO THE LINE STAYS ONE SMOOTH LINE ──
 *
 * Each bent span gets its midpoint inserted as a knot of the same spline, and
 * the spline is drawn again through all of them. Every tangent is then worked
 * out from its neighbours, the midpoint's included, so a bend flows into the
 * spans either side instead of standing up as a bump between two fixed ends —
 * which is what bending a span in isolation drew, and it read as a wobble.
 * With no bend the midpoint is where the unbent line already passed.
 */
function bendChain(
  knots: readonly Vec2[], chain: 'torso' | 'leg', forward: boolean, outward: -1 | 1,
  side: CurveSide, bends: CurveBends, aspect: number,
): BentChain {
  const pieces = splineSegments(knots);
  const bendAt = new Map<number, CurveId>();
  for (const def of CURVES) {
    if (def.kind !== 'outline') continue;
    const where = spanIndex(def.id);
    if (where === null || where.chain !== chain) continue;
    bendAt.set(forward ? where.index : pieces.length - 1 - where.index, def.id);
  }
  const withMids: Vec2[] = [];
  const inserted: { id: CurveId; knot: number; span: BendableSpan }[] = [];
  knots.forEach((k, i) => {
    withMids.push(k);
    const id = bendAt.get(i);
    const piece = pieces[i];
    if (id === undefined || piece === undefined) return;
    const [l] = halves(piece);
    const s0 = span(piece.p0, piece.p3, l.p3, { outward }, aspect);
    const natural = NATURAL_BEND[id] ?? 0;
    const sp = { ...s0, rest: bentMidpoint(s0, natural) };
    inserted.push({ id, knot: withMids.length, span: sp });
    withMids.push(bentMidpoint(sp, bendOf(bends, id)));
  });
  const segments = splineSegments(withMids);
  const handles: CurveHandle[] = [];
  for (const { id, knot, span: sp } of inserted) {
    const before = segments[knot - 1];
    const after = segments[knot];
    const at = withMids[knot];
    if (before === undefined || after === undefined || at === undefined) {
      throw new Error(`curve ${id} lost its midpoint knot`);
    }
    handles.push({ id, side, at, span: sp, path: toPath([before, after]) });
  }
  return { segments, handles };
}

/**
 * HOW HIGH THE ROUND OF THE SHOULDER RISES, as a fraction of the arm's
 * thickness there. A flat cap across the top of the arm made every arm a
 * box; a half-round would be a puffed sleeve. The arm's top is the shoulder
 * landmark itself, so the round sits under it rather than above it.
 */
const SHOULDER_ROUND = 0.55;

/** A circle's quarter as a cubic: the handle length that keeps it round. */
const KAPPA = 0.5523;

export interface CurvedOutline extends BodyOutline {
  handles: CurveHandle[];
}

/**
 * THE BODY'S OUTLINE, CURVED. The same landmarks, half-widths and limb
 * thicknesses `bodyOutline` draws, with each outline curve's bend applied and
 * the top of each arm rounded. Every handle is taken from the piece it bends,
 * so a handle and its edge cannot be drawn in two places.
 */
export function curvedOutline(
  body: DeformedBody, centre: number, bends: CurveBends, frameAspect: number,
): CurvedOutline {
  const aspect = usableAspect(frameAspect);
  const edge = (id: BodyPointId, side: -1 | 1): Vec2 => ({
    x: centre + side * body.halfWidth[id], y: body.positions[id].y,
  });

  /* Down the right edge, then back up the left, closed across the hips. */
  const right = bendChain(TORSO_CHAIN.map((id) => edge(id, 1)), 'torso', true, 1, 'right', bends, aspect);
  const left = bendChain([...TORSO_CHAIN].reverse().map((id) => edge(id, -1)), 'torso', false, -1, 'left', bends, aspect);
  const torso = `${toPath(right.segments)}${continuePath(left.segments)} Z`;
  const handles = [...right.handles, ...left.handles];

  const limbs: string[] = [];
  for (const chain of [ARM_CHAIN, LEG_CHAIN]) {
    for (const sign of [-1, 1] as const) {
      const side: CurveSide = sign === -1 ? 'left' : 'right';
      const mirror = (id: BodyPointId): BodyPointId => (sign === -1 ? id : (partnerOf(id) ?? id));
      const ids = chain.map(mirror);
      const axis = ids.map((id) => ({ x: body.positions[id].x, y: body.positions[id].y }));
      const thick = ids.map((id) => limbRadius(body, id));
      if (chain === LEG_CHAIN) {
        /* The leg starts at the pelvis, straight above the thigh — the reason
           is given in `bodyOutline`, and this is the same knot. */
        const top = axis[0];
        const r = thick[0];
        if (top !== undefined && r !== undefined) {
          axis.unshift({ x: top.x, y: body.positions[mirror('left-hip')].y });
          thick.unshift(r);
        }
      }
      const plus = axis.map((p, i) => ({ x: p.x + (thick[i] ?? 0), y: p.y }));
      const minus = [...axis].reverse().map((p, i) => ({ x: p.x - (thick[thick.length - 1 - i] ?? 0), y: p.y }));

      if (chain === LEG_CHAIN) {
        /* The leg's OUTER edge is the one away from the centre line: +x on the
           right leg, drawn downward; -x on the left, drawn upward. */
        const outerRight = sign === 1;
        const p = outerRight ? bendChain(plus, 'leg', true, 1, side, bends, aspect) : { segments: splineSegments(plus), handles: [] };
        const m = outerRight ? { segments: splineSegments(minus), handles: [] } : bendChain(minus, 'leg', false, -1, side, bends, aspect);
        handles.push(...p.handles, ...m.handles);
        limbs.push(`${toPath(p.segments)}${continuePath(m.segments)} Z`);
        continue;
      }

      /* THE ARM, WITH A ROUND SHOULDER. Both edges start a little below the
         shoulder landmark and a half-round joins them over it, apex at the
         landmark — the landmark stays on the outline, now on its top. */
      const shoulder = axis[0];
      const r = thick[0];
      if (shoulder === undefined || r === undefined) continue;
      const rise = (SHOULDER_ROUND * r * aspect);
      const topY = shoulder.y + rise;
      const firstPlus = plus[0];
      const lastMinus = minus[minus.length - 1];
      if (firstPlus !== undefined) plus[0] = { x: firstPlus.x, y: topY };
      if (lastMinus !== undefined) minus[minus.length - 1] = { x: lastMinus.x, y: topY };
      const f = (q: Vec2): string => `${(q.x * 100).toFixed(4)} ${(q.y * 100).toFixed(4)}`;
      const x0 = shoulder.x - r;
      const x1 = shoulder.x + r;
      const cap = ` C ${f({ x: x0, y: topY - KAPPA * rise })}, ${f({ x: shoulder.x - KAPPA * r, y: shoulder.y })}, ${f(shoulder)}`
        + ` C ${f({ x: shoulder.x + KAPPA * r, y: shoulder.y })}, ${f({ x: x1, y: topY - KAPPA * rise })}, ${f({ x: x1, y: topY })}`;
      limbs.push(`${toPath(splineSegments(plus))}${continuePath(splineSegments(minus))}${cap} Z`);
    }
  }
  return { torso, limbs, handles };
}

/* ── The front's own contour: the curve under the bust ────────────────── */

/**
 * WHERE THE UNDER-BUST CURVE SITS, as fractions of the body it is on.
 *
 * It runs from beside the centre line, just under the fullest part of the
 * bust, round under it to the side — the line a figure drawing puts under
 * each breast. Its ends are placed from the bust's half-width and the two
 * bust levels, so a bigger bust widens it and a longer torso lengthens it; its
 * depth is the midpoint, which is the control.
 */
const UNDER_BUST = {
  innerX: 0.16, innerY: 0.3,
  outerX: 0.86, outerY: -0.1,
  natural: 0.42,
} as const;

export interface FrontContours {
  underBust: Record<CurveSide, string>;
  handles: CurveHandle[];
}

export function frontContours(
  body: DeformedBody, centre: number, bends: CurveBends, frameAspect: number,
): FrontContours {
  const aspect = usableAspect(frameAspect);
  const yb = body.positions['bust'].y;
  const dy = body.positions['under-bust'].y - yb;
  const hb = body.halfWidth['bust'];
  const handles: CurveHandle[] = [];
  const underBust = {} as Record<CurveSide, string>;
  for (const [side, s] of [['left', -1], ['right', 1]] as const) {
    const a = { x: centre + s * UNDER_BUST.innerX * hb, y: yb + UNDER_BUST.innerY * dy };
    const b = { x: centre + s * UNDER_BUST.outerX * hb, y: yb + UNDER_BUST.outerY * dy };
    const s0 = span(a, b, mid(a, b), 'down', aspect);
    const rest = bentMidpoint(s0, UNDER_BUST.natural);
    const sp = { ...s0, rest };
    const m = bentMidpoint(sp, bendOf(bends, 'under-bust-line'));
    underBust[side] = quadThrough(a, m, b);
    handles.push({ id: 'under-bust-line', side, at: m, span: sp, path: underBust[side] });
  }
  return { underBust, handles };
}

/**
 * A back contour's span, from the natural quadratic the back already draws.
 * `control` is that quadratic's control point, so the resting midpoint is its
 * midpoint and a bend of zero is the drawing as it was.
 */
export function contourSpan(
  a: Vec2, control: Vec2, b: Vec2, towards: 'down' | { outward: -1 | 1 }, frameAspect: number,
): BendableSpan {
  return span(a, b, quadMidpoint(a, control, b), towards, usableAspect(frameAspect));
}
