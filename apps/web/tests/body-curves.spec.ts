/**
 * ══ CURVES, AT THE MODEL LEVEL ══
 *
 * A curve control is a midpoint on an edge between two landmarks, pushed
 * across the edge to bend it. Every claim here is about what that must and
 * must not do: bend the line through its own handle, keep both sides mirrored,
 * ride on whatever body the measurements produce — and never become a size,
 * a landmark or a custom point.
 */
import { expect, test } from '@playwright/test';

import { bodyFromMeasurements, type EngineBody } from '../lib/body-engine';
import { BODY_POINT_IDS, DEFAULT_POSITIONS, type Vec2 } from '../lib/body-points';
import type { BodyMeasurements } from '../lib/body-measurements';
import {
  BACK_POINTS, HEAD_FROM_BEHIND, backGeometry, viewBody, type BodyView,
} from '../lib/body-views';
import { BODY_TYPES } from '../lib/body-types';
import {
  CURVES, CURVE_IDS, bendToward, bentMidpoint, clampBend, curveDef, curvedOutline, curvesIn,
  frontContours, isBent, type BendableSpan, type CurveBends, type CurveHandle, type CurveId,
} from '../lib/body-curves';

const IN = 2.54;
const base = DEFAULT_POSITIONS;
const C = base['body-centre'].x;
const ASPECT = 0.75;

function engine(m: BodyMeasurements): EngineBody {
  return bodyFromMeasurements(base, m, {});
}

interface Drawn { paths: string; handles: CurveHandle[] }

/** Everything a view draws that carries a curve, and every handle on it. */
function draw(b: EngineBody, view: BodyView, bends: CurveBends): Drawn {
  const shown = viewBody(b, view);
  const o = curvedOutline(shown, C, bends, ASPECT);
  const front = view === 'front' ? frontContours(shown, C, bends, ASPECT) : null;
  const back = view === 'back' ? backGeometry(b, b.vertical.crownY, ASPECT, bends) : null;
  const inView = new Set(curvesIn(view).map((c) => c.id));
  const handles = [...o.handles, ...(front?.handles ?? []), ...(back?.handles ?? [])]
    .filter((h) => inView.has(h.id));
  const paths = [
    o.torso, ...o.limbs,
    ...(front === null ? [] : [front.underBust.left, front.underBust.right]),
    ...(back === null ? [] : [back.blades.left, back.blades.right, back.seat.left, back.seat.right]),
  ].join(' ');
  return { paths, handles };
}

/** A point as the path prints a knot. */
function knot(p: Vec2): string {
  return `${(p.x * 100).toFixed(4)} ${(p.y * 100).toFixed(4)}`;
}

function handle(d: Drawn, id: CurveId, side: 'left' | 'right'): CurveHandle {
  const h = d.handles.find((x) => x.id === id && x.side === side);
  if (h === undefined) throw new Error(`no ${side} handle for ${id}`);
  return h;
}

/** How far a point is off a span's straight line, as a fraction of the span —
 * in real proportions, the way the bend itself is measured. */
function offChord(s: BendableSpan, p: Vec2): number {
  const ax = s.a.x * ASPECT; const bx = s.b.x * ASPECT; const px = p.x * ASPECT;
  const cross = (bx - ax) * (p.y - s.a.y) - (s.b.y - s.a.y) * (px - ax);
  return Math.abs(cross) / (s.length * s.length);
}

const ALL_MAX: CurveBends = Object.fromEntries(CURVES.map((c) => [c.id, c.max]));
const ALL_MIN: CurveBends = Object.fromEntries(CURVES.map((c) => [c.id, c.min]));
const SOME: CurveBends = { 'bust-side': 0.1, 'waist-side': -0.1, 'hip-side': 0.1, 'under-bust-line': 0.1, 'seat-line': 0.1 };

test.describe('curves — the model', () => {
  test('a small named set of curves, the silhouette in both views and each view its own lines', () => {
    expect(new Set(CURVE_IDS).size).toBe(CURVE_IDS.length);
    expect(curvesIn('front').map((c) => c.id)).toEqual(
      ['shoulder-slope', 'bust-side', 'waist-side', 'hip-side', 'thigh-side', 'under-bust-line']);
    expect(curvesIn('back').map((c) => c.id)).toEqual(
      ['shoulder-slope', 'bust-side', 'waist-side', 'hip-side', 'thigh-side', 'blade-line', 'seat-line']);
    for (const c of CURVES) {
      for (const v of c.views) expect(c.name[v], `${c.id} on the ${v}`).toBeTruthy();
      expect(c.min).toBeLessThan(0);
      expect(c.max).toBeGreaterThan(0);
    }
    /* A curve is not a landmark and not a derived back point, by name either. */
    const others = new Set<string>([...BODY_POINT_IDS, ...BACK_POINTS.map((p) => p.id)]);
    for (const id of CURVE_IDS) expect(others.has(id), id).toBe(false);
  });

  test('a bend is a fraction of its span: a pointer gives back the bend it drew, and sliding along the span changes nothing', () => {
    const d = draw(engine({}), 'front', {});
    const s = handle(d, 'bust-side', 'right').span;
    for (const b of [-0.12, 0, 0.07]) expect(bendToward(s, bentMidpoint(s, b))).toBeCloseTo(b, 9);
    const at = bentMidpoint(s, 0.05);
    const along = { x: at.x + (s.b.x - s.a.x) * 0.3, y: at.y + (s.b.y - s.a.y) * 0.3 };
    expect(bendToward(s, along)).toBeCloseTo(0.05, 9);

    expect(clampBend('thigh-side', 9)).toBe(curveDef('thigh-side').max);
    expect(clampBend('thigh-side', -9)).toBe(curveDef('thigh-side').min);
    expect(clampBend('waist-side', Number.NaN)).toBe(0);
    expect(isBent({})).toBe(false);
    expect(isBent({ 'waist-side': 0 })).toBe(false);
    expect(isBent({ 'hip-side': 0.01 })).toBe(true);
  });

  test('every handle is a point its own line passes through — both views, bent either way or not at all', () => {
    for (const view of ['front', 'back'] as const) {
      for (const bends of [{}, SOME, ALL_MAX, ALL_MIN]) {
        const d = draw(engine({}), view, bends);
        /* Non-vacuity: both sides of every curve the view has. */
        expect(d.handles).toHaveLength(curvesIn(view).length * 2);
        for (const h of d.handles) {
          expect(d.paths, `${view} ${h.id} ${h.side} ${JSON.stringify(bends)}`).toContain(knot(h.at));
        }
      }
    }
  });

  test('under the bust is a curve, not a straight line', () => {
    const b = engine({});
    /* Why it needed saying: on the standard body the bust, under-bust and
       waist edges are collinear, so the unbent spline is straight there. */
    const e = (id: 'bust' | 'under-bust' | 'waist'): Vec2 => ({ x: C + b.halfWidth[id], y: b.positions[id].y });
    const t = (e('under-bust').y - e('bust').y) / (e('waist').y - e('bust').y);
    expect(e('under-bust').x).toBeCloseTo(e('bust').x + (e('waist').x - e('bust').x) * t, 9);

    const d = draw(b, 'front', {});
    const line = handle(d, 'under-bust-line', 'right');
    /* The line under the bust is deep: its midpoint well off its chord. */
    expect(offChord(line.span, line.at)).toBeGreaterThan(0.3);
    expect(line.at.y).toBeGreaterThan(Math.max(line.span.a.y, line.span.b.y));
    /* And the side of the bust is off the straight line too. */
    const side = handle(d, 'bust-side', 'right');
    expect(offChord(side.span, side.at)).toBeGreaterThan(0.03);

    /* Bent deeper, it goes lower; bent back, it rises — its ends do not move. */
    const deeper = handle(draw(b, 'front', { 'under-bust-line': 0.2 }), 'under-bust-line', 'right');
    const flatter = handle(draw(b, 'front', { 'under-bust-line': -0.2 }), 'under-bust-line', 'right');
    expect(deeper.at.y).toBeGreaterThan(line.at.y + 0.005);
    expect(flatter.at.y).toBeLessThan(line.at.y - 0.005);
    expect(deeper.span.a).toEqual(line.span.a);
    expect(deeper.span.b).toEqual(line.span.b);
  });

  test('a curve follows the measurements — bust, waist and hip carry their curves and keep their bends', () => {
    const at = (m: BodyMeasurements, view: BodyView, id: CurveId): CurveHandle => {
      const d = draw(engine(m), view, SOME);
      const h = handle(d, id, 'right');
      expect(d.paths).toContain(knot(h.at));
      /* The bend is the person's, and the body change did not touch it. */
      expect(bendToward(h.span, h.at)).toBeCloseTo(SOME[id] ?? 0, 9);
      return h;
    };
    expect(at({ bust: 40 * IN }, 'front', 'bust-side').at.x).toBeGreaterThan(at({ bust: 34 * IN }, 'front', 'bust-side').at.x + 0.005);
    expect(at({ bust: 40 * IN }, 'front', 'under-bust-line').at.x).toBeGreaterThan(at({ bust: 34 * IN }, 'front', 'under-bust-line').at.x);
    expect(at({ waist: 34 * IN }, 'front', 'waist-side').at.x).toBeGreaterThan(at({ waist: 28 * IN }, 'front', 'waist-side').at.x + 0.005);
    expect(at({ hip: 44 * IN }, 'front', 'hip-side').at.x).toBeGreaterThan(at({ hip: 38 * IN }, 'front', 'hip-side').at.x + 0.005);
    expect(at({ hip: 44 * IN }, 'back', 'seat-line').at.x).toBeGreaterThan(at({ hip: 38 * IN }, 'back', 'seat-line').at.x);

    /* A measurement moves its own curves and leaves distant ones alone. */
    const thigh = (m: BodyMeasurements): Vec2 => handle(draw(engine(m), 'front', SOME), 'thigh-side', 'right').at;
    expect(thigh({ bust: 40 * IN })).toEqual(thigh({ bust: 34 * IN }));
  });

  test('both sides bend together: one number, and the left handle is the mirror of the right', () => {
    for (const view of ['front', 'back'] as const) {
      for (const bends of [{}, SOME, ALL_MAX, ALL_MIN]) {
        const d = draw(engine({ bust: 38 * IN, hip: 41 * IN }), view, bends);
        for (const c of curvesIn(view)) {
          const l = handle(d, c.id, 'left').at;
          const r = handle(d, c.id, 'right').at;
          expect(r.x, `${view} ${c.id}`).toBeCloseTo(2 * C - l.x, 9);
          expect(r.y, `${view} ${c.id}`).toBeCloseTo(l.y, 9);
        }
      }
    }
  });

  test('every body type changes the body, and every curve stays on it', () => {
    expect(BODY_TYPES.length).toBeGreaterThanOrEqual(5);
    for (const t of BODY_TYPES) {
      for (const view of ['front', 'back'] as const) {
        const d = draw(engine(t.measurements), view, SOME);
        expect(d.handles).toHaveLength(curvesIn(view).length * 2);
        for (const h of d.handles) {
          const where = `${t.id} ${view} ${h.id} ${h.side}`;
          expect(d.paths, where).toContain(knot(h.at));
          /* Between its own two ends, and close to its own line: attached. */
          expect(h.at.y, where).toBeGreaterThan(Math.min(h.span.a.y, h.span.b.y) - 1e-9);
          expect(h.at.y, where).toBeLessThan(Math.max(h.span.a.y, h.span.b.y) + 0.06);
          expect(offChord(h.span, h.at), where).toBeLessThan(0.8);
        }
      }
    }
  });

  test('front and back share the silhouette’s curves, and each has its own lines', () => {
    const b = engine({ waist: 30 * IN });
    const f = draw(b, 'front', SOME);
    const k = draw(b, 'back', SOME);
    /* The same edge from either side — except the top, where the back's neck
       is taken at the nape. */
    for (const id of ['bust-side', 'waist-side', 'hip-side', 'thigh-side'] as const) {
      for (const side of ['left', 'right'] as const) expect(handle(k, id, side).at).toEqual(handle(f, id, side).at);
    }
    expect(handle(k, 'shoulder-slope', 'right').at.y).toBeLessThan(handle(f, 'shoulder-slope', 'right').at.y);
    expect(f.handles.some((h) => h.id === 'blade-line' || h.id === 'seat-line')).toBe(false);
    expect(k.handles.some((h) => h.id === 'under-bust-line')).toBe(false);

    /* One waist measurement moves the waist curve identically in both views. */
    const w = (m: BodyMeasurements, v: BodyView): number => handle(draw(engine(m), v, SOME), 'waist-side', 'right').at.x;
    expect(w({ waist: 34 * IN }, 'back')).toBe(w({ waist: 34 * IN }, 'front'));
    expect(w({ waist: 34 * IN }, 'back')).toBeGreaterThan(w({ waist: 30 * IN }, 'back'));
    const s = (m: BodyMeasurements, v: BodyView): number => handle(draw(engine(m), v, SOME), 'shoulder-slope', 'right').at.x;
    expect(s({ 'shoulder-width': 16 * IN }, 'back')).toBeGreaterThan(s({ 'shoulder-width': 14 * IN }, 'back'));
    expect(s({ 'shoulder-width': 16 * IN }, 'front')).toBeGreaterThan(s({ 'shoulder-width': 14 * IN }, 'front'));

    /* Unbent, a back line is the line Phase 8 drew: its handle is that
       quadratic's own midpoint. */
    const g = backGeometry(b, b.vertical.crownY, ASPECT, {});
    const seat = g.handles.find((h) => h.id === 'seat-line' && h.side === 'right');
    if (seat === undefined) throw new Error('no seat handle');
    expect(seat.at).toEqual(seat.span.rest);
  });

  test('the back shows a neck under the head, and a crease behind each knee', () => {
    for (const m of [{}, { height: 185, 'leg-length': 95 }, { 'leg-length': 70 }] as BodyMeasurements[]) {
      const b = engine(m);
      const g = backGeometry(b, b.vertical.crownY, ASPECT);
      const headBottom = (g.head.cy + g.head.ry) / 100;
      /* The head ends above the nape, by the same rigid amount on every body. */
      expect(g.head.ry / 100).toBeCloseTo((HEAD_FROM_BEHIND * (g.napeY - b.vertical.crownY)) / 2, 9);
      expect(headBottom).toBeLessThan(g.napeY - 0.01);
      /* The neck rises from the nape, at the body's own neck width, to under the head. */
      expect(g.neck).toContain(knot({ x: C - b.halfWidth['neck'], y: g.napeY }));
      expect(g.neck).toContain(knot({ x: C + b.halfWidth['neck'], y: g.napeY }));
      const top = /^M\s+[\d.]+\s+([\d.]+)/.exec(g.neck);
      expect(Number(top?.[1] ?? -1) / 100).toBeLessThan(headBottom);
      expect(g.neck.trim().endsWith('Z')).toBe(false);
      /* A crease behind each knee, at that knee. */
      for (const side of ['left', 'right'] as const) {
        const k = b.positions[`${side}-knee`];
        const first = /^M\s+([\d.]+)\s+([\d.]+)/.exec(g.knees[side]);
        const y = Number(first?.[2] ?? -1) / 100;
        expect(y).toBeGreaterThan(k.y);
        expect(y).toBeLessThan(k.y + 0.02);
        expect(Math.abs(Number(first?.[1] ?? -1) / 100 - k.x)).toBeLessThan(0.05);
      }
    }
  });
});
