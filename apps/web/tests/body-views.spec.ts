/**
 * ══ FRONT AND BACK, AT THE MODEL LEVEL — PHASE 8 ══
 *
 * One body, two views. Every claim here is about the SAME engine output seen
 * two ways: the front is the Phase 1–7 body untouched; the back shares every
 * width and height with it and adds only what is genuinely different from
 * behind — the neck taken at the nape, the blades, the spine, the seat and
 * the head. So each test checks both halves of that: what must be equal
 * between the views, and what must differ.
 */
import { expect, test } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { bodyFromMeasurements, CROWN_ABOVE_NECK, type EngineBody } from '../lib/body-engine';
import { bodyOutline } from '../lib/body-deform';
import {
  BODY_POINTS, BODY_POINT_IDS, DEFAULT_POSITIONS, symmetryHolds, type BodyPointId,
} from '../lib/body-points';
import type { BodyMeasurements } from '../lib/body-measurements';
import {
  BACK_POINTS, BLADE_SPREAD, NAPE_RISE, backGeometry, landmarkName, viewBody,
} from '../lib/body-views';
import { BODY_TYPES } from '../lib/body-types';
import {
  addCustomPoint, baseFrame, customMarkers, customSymmetryHolds, mintCustomPointId,
  type CustomPoint,
} from '../lib/body-custom-points';

const IN = 2.54;
const base = DEFAULT_POSITIONS;
const C = base['body-centre'].x;
const ASPECT = 0.75;

function engine(m: BodyMeasurements): EngineBody {
  return bodyFromMeasurements(base, m, {});
}
function topKnotY(path: string): number {
  const m = /^M\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(path);
  if (m === null) throw new Error(`no starting knot in ${path.slice(0, 40)}`);
  return Number(m[2]) / 100;
}
function lastX(path: string): number {
  const nums = path.match(/-?[\d.]+/g);
  const x = nums?.[nums.length - 2];
  if (x === undefined) throw new Error('no end point');
  return Number(x) / 100;
}

test.describe('front and back — the model', () => {
  test('the front view is the Phase 1–7 body itself, and its names are unchanged', () => {
    for (const b of [engine({}), engine({ bust: 38 * IN, waist: 34 * IN, height: 175 })]) {
      expect(viewBody(b, 'front')).toBe(b);
    }
    for (const p of BODY_POINTS) expect(landmarkName(p.id, 'front')).toBe(p.displayName);
  });

  test('the back is the same body: every width and height shared, the neck taken at the nape', () => {
    const b = engine({ bust: 38 * IN, waist: 34 * IN, hip: 42 * IN, height: 172, 'leg-length': 86 });
    const back = viewBody(b, 'back');
    for (const id of BODY_POINT_IDS) {
      expect(back.halfWidth[id], id).toBe(b.halfWidth[id]);
      expect(back.scale[id], id).toBe(b.scale[id]);
      if (id === 'neck') continue;
      expect(back.positions[id], id).toEqual(b.positions[id]);
    }
    expect(NAPE_RISE).toBeCloseTo(0.2 * CROWN_ABOVE_NECK, 12);
    expect(back.positions['neck'].x).toBe(C);
    expect(back.positions['neck'].y).toBeCloseTo(b.positions['neck'].y - NAPE_RISE, 12);
    expect(symmetryHolds(back.positions)).toBe(true);
  });

  test('the back has geometry of its own: the outline starts at the nape, with blades, spine, seat and head', () => {
    const b = engine({ waist: 30 * IN });
    const front = bodyOutline(b, C);
    const back = bodyOutline(viewBody(b, 'back'), C);
    const g = backGeometry(b, b.vertical.crownY, ASPECT);
    /* The torso outline differs where the body does from behind — its top. */
    expect(topKnotY(front.torso)).toBeCloseTo(b.positions['neck'].y, 3);
    expect(topKnotY(back.torso)).toBeCloseTo(g.napeY, 3);
    expect(topKnotY(back.torso)).toBeLessThan(topKnotY(front.torso) - 0.005);
    /* The limbs are the same limbs. */
    expect(back.limbs).toEqual(front.limbs);
    /* The blades: a mirror pair about the axis, inside the shoulders. */
    const l = g.points['left-shoulder-blade'];
    const r = g.points['right-shoulder-blade'];
    expect(r.x).toBeCloseTo(2 * C - l.x, 12);
    expect(r.y).toBe(l.y);
    expect(C - l.x).toBeCloseTo(BLADE_SPREAD * b.halfWidth['left-shoulder'], 12);
    expect(l.y).toBeGreaterThan(b.positions['left-shoulder'].y);
    expect(l.y).toBeLessThan(b.positions['bust'].y);
    expect(g.spine).toContain(`L ${(C * 100).toFixed(4)} ${(b.positions['waist'].y * 100).toFixed(4)}`);
    expect(g.head.ry).toBeGreaterThan(0);
    expect(g.head.cy / 100).toBeLessThan(g.napeY);
    expect(BACK_POINTS.every((p) => p.view === 'back' && !p.movable && p.origin === 'derived')).toBe(true);
  });

  test('one measurement drives both views: shoulder, waist and hip', () => {
    /* Shoulder 15 -> 16in. */
    const s15 = engine({ 'shoulder-width': 15 * IN });
    const s16 = engine({ 'shoulder-width': 16 * IN });
    expect(viewBody(s16, 'back').halfWidth['left-shoulder'] / viewBody(s15, 'back').halfWidth['left-shoulder'])
      .toBeCloseTo(16 / 15, 9);
    const b15 = backGeometry(s15, s15.vertical.crownY, ASPECT).points['left-shoulder-blade'];
    const b16 = backGeometry(s16, s16.vertical.crownY, ASPECT).points['left-shoulder-blade'];
    expect((C - b16.x) / (C - b15.x)).toBeCloseTo(16 / 15, 9);

    /* Waist 32 -> 34in: the same ratio in both views. */
    const w32 = engine({ waist: 32 * IN });
    const w34 = engine({ waist: 34 * IN });
    for (const view of ['front', 'back'] as const) {
      expect(viewBody(w34, view).halfWidth['waist'] / viewBody(w32, view).halfWidth['waist'], view)
        .toBeCloseTo(girthFactors('waist', 32 * IN, 34 * IN).width, 9);
    }

    /* Hip 40 -> 42in: the seat widens with it. */
    const h40 = engine({ hip: 40 * IN });
    const h42 = engine({ hip: 42 * IN });
    const g40 = backGeometry(h40, h40.vertical.crownY, ASPECT);
    const g42 = backGeometry(h42, h42.vertical.crownY, ASPECT);
    expect(g42.seatReach / g40.seatReach).toBeCloseTo(girthFactors('hip', 40 * IN, 42 * IN).width, 9);
    expect(lastX(g42.seat.right) - C).toBeCloseTo(g42.seatReach, 4);
    expect(viewBody(h42, 'back').halfWidth['left-hip']).toBe(h42.halfWidth['left-hip']);
  });

  test('both views have one stature: crown and floor shared, the head a fixed size, the feet on the floor', () => {
    const bodies = [engine({}), engine({ height: 185, 'leg-length': 95 }), engine({ height: 155, 'leg-length': 74 })];
    const ref = bodies[0];
    if (ref === undefined) throw new Error('no reference body');
    const refG = backGeometry(ref, ref.vertical.crownY, ASPECT);
    for (const b of bodies) {
      const g = backGeometry(b, b.vertical.crownY, ASPECT);
      /* Crown to nape is rigid: the head is carried on the neck. */
      expect(g.napeY - b.vertical.crownY).toBeCloseTo(CROWN_ABOVE_NECK - NAPE_RISE, 12);
      expect(g.head.ry).toBeCloseTo(refG.head.ry, 9);
      expect(g.head.rx).toBeCloseTo(refG.head.rx, 9);
      expect(b.vertical.floorY).toBeCloseTo(ref.vertical.floorY, 12);
      expect(viewBody(b, 'back').positions['left-ankle']).toEqual(b.positions['left-ankle']);
    }
    /* Non-vacuity: the three statures really are different bodies. */
    expect(bodies[1]?.vertical.crownY).toBeLessThan(ref.vertical.crownY - 0.01);
  });

  test('on the back the three bust levels stay separate, and bust 36 -> 38 is exact', () => {
    const b36 = viewBody(engine({ 'upper-bust': 86, 'under-bust': 76, bust: 36 * IN }), 'back');
    const b38 = viewBody(engine({ 'upper-bust': 86, 'under-bust': 76, bust: 38 * IN }), 'back');
    expect(b38.halfWidth['bust'] / b36.halfWidth['bust']).toBeCloseTo(girthFactors('chest', 36 * IN, 38 * IN).width, 9);
    expect(b38.halfWidth['upper-bust']).toBe(b36.halfWidth['upper-bust']);
    expect(b38.halfWidth['under-bust']).toBe(b36.halfWidth['under-bust']);
    expect(b38.halfWidth['left-hip']).toBe(b36.halfWidth['left-hip']);
  });

  test('a custom point belongs to its view and stays attached to that view’s body', () => {
    const placedFront = baseFrame(base);
    const placedBack = viewBody(baseFrame(base), 'back');
    let points: CustomPoint[] = [];
    const frontId = mintCustomPointId();
    const backId = mintCustomPointId();
    const napeId = mintCustomPointId();
    points = addCustomPoint(points, placedFront, frontId,
      { label: 'Pocket opening', view: 'front', symmetry: 'left', measurement: null },
      { x: C - 0.7 * placedFront.halfWidth['waist'], y: base['waist'].y }) ?? [];
    points = addCustomPoint(points, placedBack, backId,
      { label: 'Back pocket', view: 'back', symmetry: 'symmetric', measurement: null },
      { x: C - 0.5 * placedBack.halfWidth['left-hip'], y: base['left-hip'].y - 0.01 }) ?? [];
    points = addCustomPoint(points, placedBack, napeId,
      { label: 'Label position', view: 'back', symmetry: 'centre', measurement: null },
      { x: C, y: placedBack.positions['neck'].y - 0.004 }) ?? [];
    expect(points.map((p) => p.view)).toEqual(['front', 'back', 'back']);
    /* The same name may be used on each view; the model keeps them apart. */
    const find = (id: string): CustomPoint => {
      const p = points.find((q) => q.id === id);
      if (p === undefined) throw new Error(`no ${id}`);
      return p;
    };

    for (const m of [{}, { hip: 44 * IN, waist: 30 * IN }, { height: 180, 'leg-length': 92 }] as BodyMeasurements[]) {
      const b = engine(m);
      const front = viewBody(b, 'front');
      const back = viewBody(b, 'back');
      const pocket = customMarkers(find(frontId), front)[0]?.at;
      if (pocket === undefined) throw new Error('no front pocket');
      expect((C - pocket.x) / front.halfWidth['waist']).toBeCloseTo(0.7, 9);
      const [bl, br] = customMarkers(find(backId), back);
      if (bl === undefined || br === undefined) throw new Error('no back pocket pair');
      expect(br.at.x).toBeCloseTo(2 * C - bl.at.x, 9);
      expect(customSymmetryHolds([find(backId), find(napeId)], back)).toBe(true);
      /* The label position hangs from the NAPE — the back's neck — rigidly. */
      const label = customMarkers(find(napeId), back)[0]?.at;
      if (label === undefined) throw new Error('no label point');
      expect(label.y - back.positions['neck'].y).toBeCloseTo(-0.004, 12);
      expect(label.x).toBe(C);
    }
  });

  test('every body type makes a real back: finite, in frame, symmetric, blades inside the shoulders', () => {
    for (const t of BODY_TYPES) {
      const b = engine({ ...t.measurements });
      const back = viewBody(b, 'back');
      const g = backGeometry(b, b.vertical.crownY, ASPECT);
      for (const [id, p] of Object.entries(back.positions)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, `${t.id} ${id}`).toBe(true);
      }
      expect(symmetryHolds(back.positions), t.id).toBe(true);
      expect(C - g.points['left-shoulder-blade'].x, t.id).toBeLessThan(b.halfWidth['left-shoulder']);
      expect(g.seatReach, t.id).toBeLessThan(b.halfWidth['left-hip']);
      /* And the preset's widths are the back's widths. */
      expect(back.halfWidth['waist'], t.id).toBe(b.halfWidth['waist']);
    }
  });

  test('one set of landmarks for both views, with back names where the role differs', () => {
    for (const p of BODY_POINTS) expect(p.views, p.id).toEqual(['front', 'back']);
    const names: [BodyPointId, string][] = [
      ['neck', 'Back neck'], ['upper-bust', 'Upper back'], ['waist', 'Back waist'],
      ['left-hip', 'Left seat'], ['right-knee', 'Right back of knee'], ['left-shoulder', 'Left shoulder'],
    ];
    for (const [id, name] of names) expect(landmarkName(id, 'back')).toBe(name);
    /* The id is the identity; only the name follows the view. */
    expect(new Set(BODY_POINTS.map((p) => landmarkName(p.id, 'back'))).size).toBe(BODY_POINTS.length);
  });
});
