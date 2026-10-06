/**
 * ══ CUSTOM BODY POINTS, AT THE MODEL LEVEL — PHASE 6 ══
 *
 * No browser. These call `lib/body-custom-points.ts` directly, on bodies built
 * by the real Phase 5 engine, so a failure names the rule that broke rather
 * than a pixel that moved. The browser spec beside this one asserts what a
 * person sees; this one asserts what the model decided, and can check
 * equalities a pixel reading never could.
 *
 * ── THE CLAIM UNDER TEST ──
 *
 * A custom point is a point ON THE BODY. So every test here reads where the
 * point is against where the BODY is — its half-width at the point's level,
 * its limb, its neck, its floor — never against where the point used to be.
 * "It moved" passes for a point that drifted; "it is still 0.7 of the way to
 * the body's edge" does not.
 */
import { expect, test } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { bodyFromMeasurements, type EngineBody } from '../lib/body-engine';
import { limbRadius, type DeformedBody } from '../lib/body-deform';
import {
  DEFAULT_POSITIONS, movePoint, type BodyPointId, type BodyPointPositions, type Vec2,
} from '../lib/body-points';
import { showMeasurement, type BodyMeasurements } from '../lib/body-measurements';
import {
  MEASUREMENT_KINDS, addCustomPoint, attach, baseFrame, customMarkers, customSymmetryHolds,
  customPointsFrom, deleteCustomPoint, labelProblem, mintCustomPointId, moveCustomPoint,
  parseCustomPoints, readCustomMeasurement, renameCustomPoint, resolve, sameCustomPoint,
  sectionOf, serializeCustomPoints,
  setCustomMeasurement, withSymmetry, type CustomMeasurement, type CustomPoint,
  type CustomPointId, type CustomSymmetry, type MarkerSide,
} from '../lib/body-custom-points';

const IN = 2.54;
const base = DEFAULT_POSITIONS;
const placed = baseFrame(base);
const C = base['body-centre'].x;

function engine(m: BodyMeasurements, positions: BodyPointPositions = base): EngineBody {
  return bodyFromMeasurements(positions, m, {});
}

function at(id: BodyPointId): Vec2 {
  return base[id];
}

/** Add one point, THROWING if the model refuses — a refusal read as "no
 * point" would let every assertion below pass about nothing. */
function add(
  points: readonly CustomPoint[], body: DeformedBody, label: string, where: Vec2,
  symmetry: CustomSymmetry = 'symmetric', measurement: CustomMeasurement | null = null,
): { points: CustomPoint[]; point: CustomPoint } {
  const id = mintCustomPointId();
  const next = addCustomPoint(points, body, id, { label, view: 'front', symmetry, measurement }, where);
  if (next === null) throw new Error(`the model refused ${label}`);
  return { points: next, point: byId(next, id) };
}

function byId(points: readonly CustomPoint[], id: CustomPointId): CustomPoint {
  const found = points.find((p) => p.id === id);
  if (found === undefined) throw new Error(`no custom point ${id}`);
  return found;
}

function marker(point: CustomPoint, body: DeformedBody, side: MarkerSide): Vec2 {
  const m = customMarkers(point, body).find((k) => k.side === side);
  if (m === undefined) throw new Error(`${point.label} has no ${side} marker`);
  return m.at;
}

const waistY = at('waist').y;
const waistHalf = placed.halfWidth['waist'];

test.describe('custom body points — the model', () => {
  test('a new point gets a minted id and a normalised position, and a rename keeps both', () => {
    const where = { x: C - 0.6 * waistHalf, y: waistY };
    const { points, point } = add([], placed, 'Pocket opening', where, 'left');

    expect(point.id).toMatch(/^custom-[0-9a-f]{32}$/);
    expect(mintCustomPointId()).not.toBe(point.id);
    expect(point.origin).toBe('custom');
    expect(point.view).toBe('front');
    expect(sectionOf(point.attachment)).toBe('torso');
    /* Resolving the stored attachment on the body it was placed on gives back
       the normalised position it was placed at — exactly. */
    const placedAt = marker(point, placed, 'left');
    expect(placedAt.x).toBeCloseTo(where.x, 12);
    expect(placedAt.y).toBeCloseTo(where.y, 12);

    const renamed = renameCustomPoint(points, point.id, '  Front   pocket ');
    expect(renamed.problem).toBeNull();
    const after = byId(renamed.points, point.id);
    expect(after.label).toBe('Front pocket');
    expect(after.attachment).toEqual(point.attachment);
    expect(after.symmetry).toBe(point.symmetry);
    expect(after.measurement).toEqual(point.measurement);
  });

  test('names are unique on a view, landmark names included, and a refusal changes nothing', () => {
    let list = add([], placed, 'Dart apex', { x: C - 0.05, y: at('bust').y }).points;
    const pocket = add(list, placed, 'Pocket opening', { x: C - 0.05, y: waistY }, 'left');
    list = pocket.points;

    expect(labelProblem('', list, 'front', null)).toBe('empty');
    expect(labelProblem('   ', list, 'front', null)).toBe('empty');
    expect(labelProblem('waist', list, 'front', null)).toBe('duplicate');
    expect(labelProblem('DART  APEX', list, 'front', null)).toBe('duplicate');
    expect(labelProblem('Dart apex', list, 'side', null)).toBeNull();
    expect(labelProblem('x'.repeat(49), list, 'front', null)).toBe('too-long');

    const refused = renameCustomPoint(list, pocket.point.id, 'Dart apex');
    expect(refused.problem).toBe('duplicate');
    expect(refused.points).toEqual(list);

    /* Nor will the model create a point under a taken name, or a taken id. */
    const draft = { view: 'front' as const, symmetry: 'centre' as const, measurement: null };
    expect(addCustomPoint(list, placed, mintCustomPointId(), { ...draft, label: 'Bust' }, { x: C, y: 0.3 })).toBeNull();
    expect(addCustomPoint(list, placed, pocket.point.id, { ...draft, label: 'Fresh' }, { x: C, y: 0.3 })).toBeNull();
  });

  test('a pocket at the side of the waist follows the waist when the waist measurement changes', () => {
    const where = { x: C - 0.7 * waistHalf, y: waistY };
    const { point } = add([], placed, 'Pocket opening', where, 'left');

    const b32 = engine({ waist: 32 * IN });
    const b34 = engine({ waist: 34 * IN });
    const p32 = marker(point, b32, 'left');
    const p34 = marker(point, b34, 'left');

    /* It went WITH the body, outward — not left behind at a stale position. */
    expect(p34.x).toBeLessThan(p32.x - 0.002);
    /* Exactly as far as the body's edge at its own level: 0.7 of the waist's
       half-width on every body, which is where it was put. */
    expect((C - p32.x) / b32.halfWidth['waist']).toBeCloseTo(0.7, 9);
    expect((C - p34.x) / b34.halfWidth['waist']).toBeCloseTo(0.7, 9);
    /* The waist's FRONT widened by the girth model's factor, not the tape's ratio. */
    expect((C - p34.x) / (C - p32.x)).toBeCloseTo(girthFactors('waist', 32 * IN, 34 * IN).width, 9);
    expect(p34.y).toBeCloseTo(b34.positions['waist'].y, 12);
    /* And the placement is untouched: a measurement moves where the body is
       drawn, never where the point was put on it. */
    expect(marker(point, placed, 'left').x).toBeCloseTo(where.x, 12);
  });

  test('a point on the head is carried rigidly, and a point at the feet stays with the floor', () => {
    let list = add([], placed, 'Hairline', { x: C + 0.01, y: at('neck').y - 0.06 }, 'right').points;
    const floor = add(list, placed, 'Floor mark', { x: C, y: at('left-ankle').y + 0.03 }, 'centre');
    list = floor.points;
    const hair = list.find((p) => p.label === 'Hairline');
    if (hair === undefined) throw new Error('no hairline');

    const tall = engine({ height: 180, 'leg-length': 92 });
    expect(tall.vertical.constrained).toBe(false);
    /* The neck moved, so "the head point did not move" would be vacuous. */
    expect(Math.abs(tall.positions['neck'].y - at('neck').y)).toBeGreaterThan(0.005);

    const h = marker(hair, tall, 'right');
    expect(h.x - C).toBeCloseTo(0.01, 12);
    expect(h.y - tall.positions['neck'].y).toBeCloseTo(-0.06, 12);

    /* The legs stretch UP from the floor, so the gap to the floor scales by the
       leg's own ratio — the engine's vertical map, reproduced at a point no
       landmark sits on. */
    const f = marker(floor.point, tall, 'centre');
    const floorY = tall.vertical.floorY;
    const legScale = (floorY - tall.positions['left-hip'].y) / (floorY - at('left-hip').y);
    expect(floorY - f.y).toBeCloseTo((floorY - (at('left-ankle').y + 0.03)) * legScale, 9);
    expect(f.x).toBe(C);
  });

  test('a forearm point slides with the arm, and a thigh point grows with the thigh and ignores the bust', () => {
    const elbow = at('left-elbow');
    const wrist = at('left-wrist');
    const mid = { x: (elbow.x + wrist.x) / 2, y: (elbow.y + wrist.y) / 2 };
    const { point: cuff } = add([], placed, 'Sleeve mark', mid, 'left');
    expect(cuff.attachment).toMatchObject({ on: 'limb', side: 'left', joint: 'wrist' });

    const long = engine({ arm: 58 * 1.1 });
    const e2 = long.positions['left-elbow'];
    const w2 = long.positions['left-wrist'];
    expect(Math.hypot(w2.x - e2.x, w2.y - e2.y))
      .toBeGreaterThan(Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y) * 1.05);
    const c = marker(cuff, long, 'left');
    expect(c.x).toBeCloseTo((e2.x + w2.x) / 2, 9);
    expect(c.y).toBeCloseTo((e2.y + w2.y) / 2, 9);

    const thigh = at('left-thigh');
    const r = limbRadius(placed, 'left-thigh');
    const { point: seam } = add([], placed, 'Side seam', { x: thigh.x - 0.8 * r, y: thigh.y + 0.01 }, 'left');
    expect(sectionOf(seam.attachment)).toBe('leg');
    const t22 = marker(seam, engine({ thigh: 22 * IN }), 'left');
    const t24 = marker(seam, engine({ thigh: 24 * IN }), 'left');
    expect(t24.x).toBeLessThan(t22.x - 0.001);
    /* A bust change does not reach the thigh, so a point on the thigh is in
       EXACTLY the same place on both bodies — not nearly. */
    expect(marker(seam, engine({ bust: 38 * IN }), 'left')).toEqual(marker(seam, engine({ bust: 36 * IN }), 'left'));
  });

  test('a drag on a measured body stores body-relative coordinates and lands exactly under the pointer', () => {
    const body = engine({ bust: 38 * IN, waist: 30 * IN, height: 175, 'leg-length': 88 });
    const { point } = add([], placed, 'Dart apex', { x: C - 0.04, y: at('bust').y });
    const to = { x: C - 0.055, y: body.positions['under-bust'].y };
    const moved = moveCustomPoint(point, body, 'left', to);

    const drawn = marker(moved, body, 'left');
    expect(drawn.x).toBeCloseTo(to.x, 12);
    expect(drawn.y).toBeCloseTo(to.y, 12);
    /* Where that is on the UNMEASURED body is a different number from the
       pointer's — the proof that no screen position was stored. It is the
       under-bust's own level there, which is where it was dropped. */
    const where = marker(moved, placed, 'left');
    expect(Math.abs(where.y - to.y)).toBeGreaterThan(0.001);
    expect(where.y).toBeCloseTo(at('under-bust').y, 9);
    expect(customSymmetryHolds([moved], body)).toBe(true);
    expect(moved.id).toBe(point.id);
    expect(moved.label).toBe(point.label);
  });

  test('a symmetric point mirrors about the centre line, when either side moves and when the axis moves', () => {
    const { point } = add([], placed, 'Princess seam', { x: C - 0.06, y: at('upper-bust').y + 0.01 });
    const l = marker(point, placed, 'left');
    const r = marker(point, placed, 'right');
    expect(r.x).toBeCloseTo(2 * C - l.x, 12);
    expect(r.y).toBeCloseTo(l.y, 12);

    /* Clicked on the right: the RIGHT marker is the one under the click. */
    const right = add([], placed, 'Side panel', { x: C + 0.05, y: 0.35 }).point;
    expect(marker(right, placed, 'right').x).toBeCloseTo(C + 0.05, 12);

    const moved = moveCustomPoint(point, placed, 'right', { x: C + 0.08, y: 0.33 });
    expect(marker(moved, placed, 'right').x).toBeCloseTo(C + 0.08, 12);
    expect(marker(moved, placed, 'left').x).toBeCloseTo(C - 0.08, 12);
    expect(marker(moved, placed, 'left').y).toBeCloseTo(0.33, 12);
    expect(customSymmetryHolds([moved], engine({ bust: 40 * IN, 'shoulder-width': 43 }))).toBe(true);

    /* The axis is the source of truth: move it, and the pair moves with it and
       stays a mirror about where it now is. */
    const shifted = movePoint(base, 'body-centre', { x: 0.56, y: base['body-centre'].y });
    const sc = shifted['body-centre'].x;
    expect(sc).toBeGreaterThan(C + 0.03);
    const frame = baseFrame(shifted);
    const l2 = marker(moved, frame, 'left');
    const r2 = marker(moved, frame, 'right');
    expect(l2.x).toBeCloseTo(C - 0.08 + (sc - C), 5);
    expect(r2.x).toBeCloseTo(2 * sc - l2.x, 9);
  });

  test('a sided point keeps to its side and a centre point to the axis, on every body', () => {
    let list = add([], placed, 'Left pocket', { x: C + 0.05, y: waistY }, 'left').points;
    list = add(list, placed, 'Right pocket', { x: C - 0.05, y: waistY }, 'right').points;
    list = add(list, placed, 'Centre front', { x: C + 0.07, y: at('bust').y + 0.02 }, 'centre').points;
    const pick = (label: string): CustomPoint => {
      const p = list.find((q) => q.label === label);
      if (p === undefined) throw new Error(`no ${label}`);
      return p;
    };
    /* Placed on the wrong half: mirrored across, so the choice of side wins. */
    expect(marker(pick('Left pocket'), placed, 'left').x).toBeCloseTo(C - 0.05, 12);
    expect(marker(pick('Right pocket'), placed, 'right').x).toBeCloseTo(C + 0.05, 12);
    /* Dragged across: stops at the axis rather than becoming a right point
       with a left name. */
    const dragged = moveCustomPoint(pick('Left pocket'), placed, 'left', { x: C + 0.1, y: waistY });
    expect(marker(dragged, placed, 'left').x).toBeCloseTo(C, 12);

    for (const body of [placed, engine({ bust: 40 * IN }), engine({ height: 185, 'leg-length': 95 })]) {
      expect(marker(pick('Centre front'), body, 'centre').x).toBe(C);
      expect(customSymmetryHolds([...list, dragged], body)).toBe(true);
    }

    const both = withSymmetry(pick('Right pocket'), placed, 'symmetric');
    expect(marker(both, placed, 'right').x).toBeCloseTo(C + 0.05, 12);
    expect(marker(both, placed, 'left').x).toBeCloseTo(C - 0.05, 12);
    const centred = withSymmetry(pick('Right pocket'), placed, 'centre');
    expect(marker(centred, placed, 'centre').x).toBe(C);
    expect(marker(centred, placed, 'centre').y).toBeCloseTo(waistY, 12);
  });

  test('every position on the body has body-relative coordinates that resolve back to it exactly', () => {
    const bodies = [
      placed,
      engine({ bust: 38 * IN, waist: 34 * IN, hip: 42 * IN, thigh: 24 * IN, arm: 62, height: 178, 'leg-length': 90 }),
    ];
    let checked = 0;
    let worst = 0;
    let worstAt = '';
    for (const body of bodies) {
      const c = body.positions['body-centre'].x;
      for (let y = 0.02; y < 1; y += 0.04) {
        for (let x = 0.02; x < 1; x += 0.04) {
          const sides: MarkerSide[] = [x <= c ? 'left' : 'right', 'centre'];
          for (const side of sides) {
            const p = side === 'centre' ? { x: c, y } : { x, y };
            const back = resolve(body, attach(body, p, side));
            const err = Math.abs(back.x - p.x) + Math.abs(back.y - p.y);
            if (!(err <= worst)) { worst = err; worstAt = `${side} ${p.x.toFixed(2)},${p.y.toFixed(2)}`; }
            checked += 1;
          }
        }
      }
    }
    /* Non-vacuity: the sweep actually ran over the frame. */
    expect(checked).toBeGreaterThan(2000);
    expect(worst, `worst at ${worstAt}`).toBeLessThan(1e-9);
  });

  test('a point needs no measurement, and a measurement keeps its kind and its unit', () => {
    const { points, point } = add([], placed, 'Anchor', { x: C, y: at('bust').y }, 'centre');
    expect(point.measurement).toBeNull();

    expect(new Set(MEASUREMENT_KINDS)).toEqual(new Set([
      'width', 'circumference', 'half-circumference', 'height', 'vertical', 'point-to-point',
    ]));

    /* Typed in inches, held in centimetres, at the product's one decimal. */
    const six = readCustomMeasurement('6', 'in');
    expect(six).toEqual({ value: 15.2, validity: 'ok' });
    const withDrop = setCustomMeasurement(points, point.id, { kind: 'vertical', valueCm: six.value });
    expect(byId(withDrop, point.id).measurement).toEqual({ kind: 'vertical', valueCm: 15.2 });
    expect(showMeasurement(15.2, 'cm')).toBe('15.2');
    expect(showMeasurement(15.2, 'in')).toBe('5.98');

    /* A kind with nothing measured yet is a different fact from zero. */
    const unmeasured = setCustomMeasurement(points, point.id, { kind: 'width', valueCm: null });
    expect(byId(unmeasured, point.id).measurement).toEqual({ kind: 'width', valueCm: null });

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -3, 0, 0.1, 1000]) {
      expect(setCustomMeasurement(points, point.id, { kind: 'width', valueCm: bad })).toEqual(points);
    }
    expect(readCustomMeasurement('abc', 'cm').validity).toBe('not-a-number');
    expect(readCustomMeasurement('200', 'in').validity).toBe('too-large');
    expect(readCustomMeasurement('', 'in').validity).toBe('empty');
  });

  test('the stored document round-trips exactly, every kind of attachment included', () => {
    const elbow = at('right-elbow');
    const wrist = at('right-wrist');
    let list = add([], placed, 'Pocket opening', { x: C - 0.7 * waistHalf, y: waistY }, 'left',
      { kind: 'vertical', valueCm: 15.2 }).points;
    list = add(list, placed, 'Dart apex', { x: C - 0.05, y: at('bust').y }).points;
    list = add(list, placed, 'Sleeve mark', { x: (elbow.x + wrist.x) / 2, y: (elbow.y + wrist.y) / 2 }, 'right').points;
    list = add(list, placed, 'Crown', { x: C, y: at('neck').y - 0.08 }, 'centre',
      { kind: 'height', valueCm: null }).points;
    expect(new Set(list.map((p) => p.attachment.on))).toEqual(new Set(['body', 'limb', 'head']));

    const back = parseCustomPoints(serializeCustomPoints(list));
    expect(back.rejected).toEqual([]);
    expect(back.points).toEqual(list);
    const body = engine({ waist: 34 * IN, height: 172 });
    for (const p of list) {
      expect(customMarkers(byId(back.points, p.id), body)).toEqual(customMarkers(p, body));
    }
  });

  test('malformed stored data is refused entry by entry, and nothing non-finite loads', () => {
    const good = add([], placed, 'Pocket opening', { x: C - 0.05, y: waistY }, 'left').point;
    const mk = (i: number, over: Record<string, unknown>): Record<string, unknown> => ({
      ...(JSON.parse(JSON.stringify(good)) as Record<string, unknown>),
      id: `custom-e${String(i)}`,
      label: `Point ${String(i)}`,
      ...over,
    });
    const entries: unknown[] = [
      mk(0, {}),
      mk(1, { attachment: { on: 'body', from: 'waist', t: 0.5, v: 'x' } }),
      mk(2, { attachment: { on: 'head', dx: '__INF__', dy: 0 } }),
      mk(3, { symmetry: 'diagonal' }),
      mk(4, { attachment: { on: 'body', from: 'left-ear', t: 0.5, v: -0.5 } }),
      mk(5, { id: 'custom-e0' }),
      mk(6, { label: 'POINT 0' }),
      mk(7, { symmetry: 'left', attachment: { on: 'body', from: 'waist', t: 0.2, v: 0.6 } }),
      mk(8, { symmetry: 'centre', attachment: { on: 'limb', side: 'left', joint: 'elbow', u: 0.5, v: 0 } }),
      mk(9, { measurement: { kind: 'width', valueCm: -4 } }),
      mk(10, { attachment: { on: 'body', from: 'left-knee', t: 0.5, v: -0.3 } }),
      42,
      mk(12, { attachment: undefined }),
      mk(13, { label: '' }),
      mk(14, { origin: 'predefined' }),
      mk(15, { view: 'top' }),
      mk(16, { measurement: { kind: 'volume', valueCm: 3 } }),
    ];
    /* JSON cannot spell Infinity, but a number too large for a double reads
       back as one — which is how a corrupt value would actually arrive. */
    const doc = JSON.stringify({ version: 1, points: entries }).replace('"__INF__"', '1e999');
    const read = parseCustomPoints(doc);

    expect(read.points.map((p) => p.id)).toEqual(['custom-e0']);
    expect(read.rejected.map((r) => r.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    for (const r of read.rejected) expect(r.reason.length, `entry ${String(r.index)}`).toBeGreaterThan(0);
    for (const p of read.points) {
      for (const m of customMarkers(p, engine({ hip: 44 * IN }))) {
        expect(Number.isFinite(m.at.x) && Number.isFinite(m.at.y)).toBe(true);
      }
    }

    /* An unreadable DOCUMENT loads nothing and says so with index -1 — which a
       caller must not read as "this body has no custom points". */
    for (const bad of ['not json', '[]', '{"version":2,"points":[]}', '{"version":1,"points":{}}']) {
      const out = parseCustomPoints(bad);
      expect(out.points, bad).toEqual([]);
      expect(out.rejected.map((r) => r.index), bad).toEqual([-1]);
    }
  });

  test('deleting one custom point leaves every other point as it was', () => {
    let list = add([], placed, 'Pocket opening', { x: C - 0.05, y: waistY }, 'left').points;
    list = add(list, placed, 'Dart apex', { x: C - 0.05, y: at('bust').y }).points;
    list = add(list, placed, 'Crown', { x: C, y: at('neck').y - 0.08 }, 'centre').points;
    const find = (label: string): CustomPoint => {
      const p = list.find((q) => q.label === label);
      if (p === undefined) throw new Error(`no ${label}`);
      return p;
    };
    const dart = find('Dart apex');
    const next = deleteCustomPoint(list, dart.id);
    expect(next.find((p) => p.id === dart.id)).toBeUndefined();
    expect(byId(next, find('Pocket opening').id)).toEqual(find('Pocket opening'));
    expect(byId(next, find('Crown').id)).toEqual(find('Crown'));
    expect(next).toHaveLength(2);
    expect(deleteCustomPoint(next, 'custom-missing')).toEqual(next);
  });

  test('a body dragged out of shape still gives every point a finite place, and bad input changes nothing', () => {
    /* Every landmark on one spot — the most degenerate body a hand can make. */
    const collapsed = Object.fromEntries(
      Object.keys(base).map((id) => [id, { x: 0.5, y: 0.5 }]),
    ) as unknown as BodyPointPositions;
    const flat = baseFrame(collapsed);
    for (const side of ['left', 'right', 'centre'] as const) {
      for (const p of [{ x: 0.3, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.9 }]) {
        const q = side === 'centre' ? { x: 0.5, y: p.y } : p;
        const back = resolve(flat, attach(flat, q, side));
        expect(Number.isFinite(back.x) && Number.isFinite(back.y)).toBe(true);
        expect(Math.abs(back.x - q.x) + Math.abs(back.y - q.y)).toBeLessThan(1e-9);
      }
    }
    /* A bust dragged below the waist: an inverted column still resolves. */
    const inverted = baseFrame(movePoint(base, 'bust', { x: C, y: at('waist').y + 0.03 }));
    const q = { x: C - 0.04, y: at('waist').y + 0.01 };
    const back = resolve(inverted, attach(inverted, q, 'left'));
    expect(Math.abs(back.x - q.x) + Math.abs(back.y - q.y)).toBeLessThan(1e-9);

    const { point } = add([], placed, 'Anchor', { x: C - 0.05, y: waistY }, 'left');
    expect(moveCustomPoint(point, placed, 'left', { x: Number.NaN, y: 0.4 })).toBe(point);
    expect(moveCustomPoint(point, placed, 'right', { x: 0.6, y: 0.4 })).toBe(point);
    expect(addCustomPoint([], placed, mintCustomPointId(), {
      label: 'Nowhere', view: 'front', symmetry: 'left', measurement: null,
    }, { x: Number.POSITIVE_INFINITY, y: 0.2 })).toBeNull();
  });
  /*
   * ── WHAT 0066 ADDED: THE SAME READER, OVER ROWS ──
   *
   * The specification hands back a list of stored points rather than a
   * document, and every reason one might not be loadable is the same reason it
   * would not be loadable out of a document. So the two must not be two
   * readers that can drift apart.
   */
  test('reading rows and reading a document are the same reader', () => {
    let list = add([], placed, 'Pocket opening', { x: C - 0.7 * waistHalf, y: waistY }, 'left',
      { kind: 'vertical', valueCm: 15.2 }).points;
    list = add(list, placed, 'Crown', { x: C, y: at('neck').y - 0.08 }, 'centre',
      { kind: 'height', valueCm: null }).points;

    const fromDocument = parseCustomPoints(serializeCustomPoints(list));
    const fromRows = customPointsFrom(JSON.parse(JSON.stringify(list)) as unknown[]);
    expect(fromRows).toEqual(fromDocument);
    expect(fromRows.points).toEqual(list);
    /* A specification nobody has put a point on is an empty list, not a
       failure — the state every existing specification is in. */
    expect(customPointsFrom([])).toEqual({ points: [], rejected: [] });
  });

  /**
   * A REFUSED ROW IS COUNTED, NOT SWALLOWED. A point that quietly fails to
   * appear is the exact shape of "my work vanished", so the surface has to be
   * able to say how many did not come back — and the good rows beside it must
   * still load, because throwing the list away over one entry loses the rest.
   */
  test('an unreadable row is refused and reported, and its neighbours still load', () => {
    const good = add([], placed, 'Pocket opening', { x: C - 0.05, y: waistY }, 'left').point;
    const clone = (over: Record<string, unknown>): Record<string, unknown> => ({
      ...(JSON.parse(JSON.stringify(good)) as Record<string, unknown>),
      id: 'custom-rowtest0000000000000000000',
      label: 'Second point',
      ...over,
    });
    const read = customPointsFrom([
      JSON.parse(JSON.stringify(good)) as unknown,
      clone({ attachment: { on: 'body', from: 'waist', t: 0.5, v: 'x' } }),
    ]);
    expect(read.points.map((p) => p.label)).toEqual(['Pocket opening']);
    expect(read.rejected).toHaveLength(1);
    expect(read.rejected[0]?.index).toBe(1);
    expect(read.rejected[0]?.reason.length).toBeGreaterThan(0);
  });

  /**
   * WHETHER A POINT NEEDS WRITING. The surface marks a point dirty when this
   * says it changed, so a comparison that missed a field would lose that
   * field's edits and one that saw a change where there is none would write on
   * every render.
   */
  test('two points compare equal only when every field agrees', () => {
    const { point } = add([], placed, 'Pocket opening', { x: C - 0.05, y: waistY }, 'left',
      { kind: 'vertical', valueCm: 15.2 });
    expect(sameCustomPoint(point, { ...point })).toBe(true);
    /* A round trip through storage is the same point. */
    const back = customPointsFrom([JSON.parse(JSON.stringify(point)) as unknown]).points[0];
    if (back === undefined) throw new Error('the point did not read back');
    expect(sameCustomPoint(point, back)).toBe(true);

    expect(sameCustomPoint(point, { ...point, label: 'Welt opening' })).toBe(false);
    expect(sameCustomPoint(point, { ...point, view: 'back' })).toBe(false);
    expect(sameCustomPoint(point, { ...point, symmetry: 'centre' })).toBe(false);
    expect(sameCustomPoint(point, { ...point, measurement: null })).toBe(false);
    expect(sameCustomPoint(point, {
      ...point, measurement: { kind: 'vertical', valueCm: null },
    })).toBe(false);
    expect(sameCustomPoint(point, {
      ...point, measurement: { kind: 'width', valueCm: 15.2 },
    })).toBe(false);

    /* A move is a change however small — this is what a drag produces. */
    const moved = moveCustomPoint(point, placed, 'left', { x: C - 0.06, y: waistY });
    expect(sameCustomPoint(point, moved)).toBe(false);
    /* And an attachment of another SHAPE is never the same point. */
    expect(sameCustomPoint(point, {
      ...point, symmetry: 'centre', attachment: { on: 'head', dx: 0, dy: -0.05 },
    })).toBe(false);
  });
});
