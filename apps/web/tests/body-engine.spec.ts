/**
 * ══ THE BODY ENGINE, AT THE MODEL LEVEL — PHASE 5 ══
 *
 * No browser. These call the engine directly and assert the chain
 *
 *     measurement -> parameter -> anatomical point -> deformation
 *
 * one link at a time, so a failure says WHICH link broke. The browser specs
 * assert what the person sees; these assert what the model decided, and they
 * can check equalities a pixel reading never could.
 *
 * ── REALISTIC VALUES, IN INCHES ──
 *
 * The acceptance values from the brief — bust 36 -> 38, waist 32 -> 34, hip
 * 40 -> 42, thigh 22 -> 24 — converted to the centimetres the model holds, so
 * the arithmetic under test is the arithmetic a real fitting produces.
 */
import { expect, test } from '@playwright/test';

import {
  bodyFromMeasurements, ellipsePerimeter, perimeterFactor, projectedFrontWidthCm,
  undeform, type EngineBody,
} from '../lib/body-engine';
import { DEFAULT_POSITIONS, symmetryHolds, type BodyPointId } from '../lib/body-points';
import { measurementDef, type BodyMeasurements } from '../lib/body-measurements';
import { girthFactors, type GirthKey } from '../lib/body-girth';

const IN = 2.54;
const base = DEFAULT_POSITIONS;

function engine(m: BodyMeasurements): EngineBody {
  return bodyFromMeasurements(base, m, {});
}

/** How much wider the girth model says a section's FRONT is between two
 * circumferences — the ratio a landmark honours. Not the circumference ratio:
 * part of every girth change goes into depth (lib/body-girth.ts). */
function wf(key: GirthKey, fromCm: number, toCm: number): number {
  return girthFactors(key, fromCm, toCm).width;
}

/** Width at a landmark, against what the same landmark has on an unmeasured
 * body. The model's own scale is not used, so this checks the placement too. */
function widthRatio(a: EngineBody, b: EngineBody, id: BodyPointId): number {
  const before = b.halfWidth[id];
  if (before === 0) throw new Error(`${id} has no width to compare`);
  return a.halfWidth[id] / before;
}

const LEGS: BodyPointId[] = [
  'left-thigh', 'right-thigh', 'left-knee', 'right-knee', 'left-ankle', 'right-ankle',
];

test.describe('the body engine', () => {
  test('a circumference projects to a front width, and is never one', () => {
    /* The perimeter factor sits between a flat ribbon (4) and a circle (2π) —
       the range any real section must fall in. Only to 2 places at the flat
       end: Ramanujan II is least accurate there (3.9984 against 4, 0.04%), a
       limit no body section reaches. */
    expect(perimeterFactor(0.0001)).toBeCloseTo(4, 2);
    expect(perimeterFactor(1)).toBeCloseTo(2 * Math.PI, 9);
    expect(ellipsePerimeter(3, 3)).toBeCloseTo(6 * Math.PI, 9);

    /*
     * AND WHERE BODIES ACTUALLY ARE, IT IS EXACT TO PARTS PER MILLION.
     *
     * Checked against the perimeter itself — the complete elliptic integral,
     * 4·∫₀^{π/2} √(1 − e²sin²θ) dθ, by Simpson's rule — at every section depth
     * the engine uses. That is the claim the code comment makes, so it is the
     * claim the test measures, rather than a tolerance at an extreme.
     */
    const exact = (k: number): number => {
      const e2 = 1 - k * k;
      const n = 4000;
      const h = (Math.PI / 2) / n;
      let sum = 0;
      for (let i = 0; i <= n; i += 1) {
        const f = Math.sqrt(1 - e2 * Math.sin(i * h) ** 2);
        sum += (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * f;
      }
      return 4 * (h / 3) * sum;
    };
    for (const k of [0.46, 0.72, 0.75, 0.78, 0.9]) {
      expect(Math.abs(perimeterFactor(k) - exact(k)) / exact(k), `k=${String(k)}`)
        .toBeLessThan(1e-6);
    }

    const c = 36 * IN;
    const w = projectedFrontWidthCm('bust', c);
    if (w === null) throw new Error('bust must project');
    /* THE CLAIM THE BRIEF FORBIDS, refused: the front width is not the
       circumference, and it is not half of it either — the loop goes round a
       section with depth, so the body is narrower than half its girth. */
    expect(w).toBeLessThan(c / 2);
    expect(w).toBeGreaterThan(c / (2 * Math.PI) * 2 * 0.99);

    /* The front widens by what the girth model says — LESS than the
       circumference's ratio, because part of the change goes into depth. The
       same function the croquis and the photo projection read. */
    const w2 = projectedFrontWidthCm('bust', 38 * IN) ?? 0;
    expect(w2 / w).toBeCloseTo(wf('chest', 36 * IN, 38 * IN), 12);
    expect(w2 / w).toBeLessThan(38 / 36);
    expect(w2 / w).toBeGreaterThan(1);

    /* A stature has no front width. */
    expect(projectedFrontWidthCm('height', 170)).toBeNull();
    expect(projectedFrontWidthCm('shoulder-width', 40)).toBeNull();
  });

  test('bust 36 -> 38in widens the bust by exactly the model\'s front factor, the neighbours by less, the legs not at all', () => {
    const at36 = engine({ bust: 36 * IN });
    const at38 = engine({ bust: 38 * IN });
    const factor = wf('chest', 36 * IN, 38 * IN);

    /* MEASUREMENT -> PARAMETER: the driver is the model's width factor against
       the STANDARD body, so two drivers compose as two steps of one curve. */
    const driver = at38.drivers.find((d) => d.id === 'bust');
    expect(driver?.ratio).toBeCloseTo(wf('chest', measurementDef('bust').standardCm, 38 * IN), 12);

    /* PARAMETER -> POINT -> DEFORMATION. The anchor honours the model exactly. */
    expect(widthRatio(at38, at36, 'bust')).toBeCloseTo(factor, 9);
    const upper = widthRatio(at38, at36, 'upper-bust');
    const under = widthRatio(at38, at36, 'under-bust');
    expect(upper).toBeGreaterThan(1);
    expect(upper).toBeLessThan(factor);
    expect(under).toBeGreaterThan(1);
    expect(under).toBeLessThan(factor);

    /* Not a whole-torso scale: the hip does not move at all. */
    expect(widthRatio(at38, at36, 'left-hip')).toBe(1);
    for (const id of LEGS) expect(at38.positions[id], id).toEqual(at36.positions[id]);

    /* Head and feet: no girth moves a height. */
    expect(at38.vertical.crownY).toBe(at36.vertical.crownY);
    expect(at38.positions['left-ankle'].y).toBe(at36.positions['left-ankle'].y);
    expect(symmetryHolds(at38.positions)).toBe(true);
  });

  test('the three bust levels are separate measurements', () => {
    /* All three measured, then only the bust changed. Upper and under bust are
       pinned by their own tapes and must not move with it — the proof they
       are three parameters rather than one bust scaled three ways. */
    const std = (id: 'upper-bust' | 'under-bust') => measurementDef(id).standardCm;
    const before = engine({ 'upper-bust': std('upper-bust'), bust: 36 * IN, 'under-bust': std('under-bust') });
    const after = engine({ 'upper-bust': std('upper-bust'), bust: 38 * IN, 'under-bust': std('under-bust') });

    expect(widthRatio(after, before, 'bust')).toBeCloseTo(wf('chest', 36 * IN, 38 * IN), 9);
    expect(widthRatio(after, before, 'upper-bust')).toBe(1);
    expect(widthRatio(after, before, 'under-bust')).toBe(1);

    /* And each is measurable on its own: the under bust alone moves the under
       bust exactly, the bust only partly. */
    const under = engine({ 'under-bust': 30 * IN });
    const none = engine({});
    expect(widthRatio(under, none, 'under-bust'))
      .toBeCloseTo(wf('under-bust', std('under-bust'), 30 * IN), 9);
    expect(Math.abs(widthRatio(under, none, 'bust') - 1))
      .toBeLessThan(Math.abs(widthRatio(under, none, 'under-bust') - 1));
  });

  test('waist 32 -> 34in reaches toward the bust and the hip, and stops', () => {
    const a = engine({ waist: 32 * IN });
    const b = engine({ waist: 34 * IN });
    const factor = wf('waist', 32 * IN, 34 * IN);
    expect(widthRatio(b, a, 'waist')).toBeCloseTo(factor, 9);
    const under = widthRatio(b, a, 'under-bust');
    const hip = widthRatio(b, a, 'left-hip');
    expect(under).toBeGreaterThan(1);
    expect(under).toBeLessThan(factor);
    expect(hip).toBeGreaterThan(1);
    expect(hip).toBeLessThan(under);
    for (const id of LEGS) expect(b.positions[id], id).toEqual(a.positions[id]);
    expect(symmetryHolds(b.positions)).toBe(true);
  });

  test('hip 40 -> 42in carries the upper thigh and leaves the bust alone', () => {
    const a = engine({ hip: 40 * IN });
    const b = engine({ hip: 42 * IN });
    const factor = wf('hip', 40 * IN, 42 * IN);
    expect(widthRatio(b, a, 'left-hip')).toBeCloseTo(factor, 9);
    expect(widthRatio(b, a, 'right-hip')).toBeCloseTo(factor, 9);
    const thigh = widthRatio(b, a, 'left-thigh');
    expect(thigh).toBeGreaterThan(1);
    expect(thigh).toBeLessThan(factor);
    expect(widthRatio(b, a, 'bust')).toBe(1);
    expect(b.positions['left-ankle']).toEqual(a.positions['left-ankle']);
    expect(symmetryHolds(b.positions)).toBe(true);
  });

  test('thigh 22 -> 24in is smooth into the knee and never reaches the ankle', () => {
    const a = engine({ thigh: 22 * IN });
    const b = engine({ thigh: 24 * IN });
    const factor = wf('thigh', 22 * IN, 24 * IN);
    expect(widthRatio(b, a, 'left-thigh')).toBeCloseTo(factor, 9);
    const knee = widthRatio(b, a, 'left-knee');
    expect(knee).toBeGreaterThan(1);
    expect(knee).toBeLessThan(factor);
    expect(widthRatio(b, a, 'left-ankle')).toBe(1);
    expect(widthRatio(b, a, 'waist')).toBe(1);
    expect(symmetryHolds(b.positions)).toBe(true);
  });

  test('shoulder width moves both shoulders and the upper arm follows', () => {
    const a = engine({ 'shoulder-width': 38 });
    const b = engine({ 'shoulder-width': 42 });
    expect(widthRatio(b, a, 'left-shoulder')).toBeCloseTo(42 / 38, 9);
    expect(widthRatio(b, a, 'right-shoulder')).toBeCloseTo(42 / 38, 9);
    const upper = widthRatio(b, a, 'left-upper-arm');
    expect(upper).toBeGreaterThan(1);
    expect(upper).toBeLessThan(42 / 38);
    for (const id of LEGS) expect(b.positions[id], id).toEqual(a.positions[id]);
  });

  test('arm length slides the elbow and wrist along the arm, not the shoulder', () => {
    const a = engine({ arm: 56 });
    const b = engine({ arm: 62 });
    const reach = (e: EngineBody, j: BodyPointId): number => {
      const s = e.positions['left-shoulder'];
      const p = e.positions[j];
      return Math.hypot(p.x - s.x, p.y - s.y);
    };
    /* Upper arm, elbow and wrist all move out along the arm by the ratio —
       the upper arm, the elbow transition and the forearm together. */
    for (const j of ['left-upper-arm', 'left-elbow', 'left-wrist'] as BodyPointId[]) {
      expect(reach(b, j) / reach(a, j), j).toBeCloseTo(62 / 56, 9);
    }
    expect(b.positions['left-shoulder']).toEqual(a.positions['left-shoulder']);
    expect(b.positions['bust']).toEqual(a.positions['bust']);
    expect(symmetryHolds(b.positions)).toBe(true);
  });

  test('two bodies of one height can differ in every proportion', () => {
    /* NOT ONE TEMPLATE. Same stature; everything else chosen independently. */
    const one = engine({
      height: 168, 'leg-length': 80, 'shoulder-width': 37, bust: 86, waist: 66, hip: 94, arm: 55, thigh: 52,
    });
    const two = engine({
      height: 168, 'leg-length': 89, 'shoulder-width': 43, bust: 101, waist: 84, hip: 100, arm: 61, thigh: 60,
    });

    expect(one.vertical.heightCm).toBeCloseTo(two.vertical.heightCm, 9);
    /* The crown is where the stature puts it for both — and the head is the
       same size, carried rigidly, so the neck is at one height too. Only the
       torso and the legs trade. */
    expect(one.vertical.crownY).toBeCloseTo(two.vertical.crownY, 9);
    expect(one.positions['neck'].y).toBeCloseTo(two.positions['neck'].y, 9);
    /* Legs and torso trade against each other at a fixed height. */
    expect(two.vertical.legCm).toBeGreaterThan(one.vertical.legCm);
    expect(two.vertical.torsoCm).toBeLessThan(one.vertical.torsoCm);
    expect(two.positions['left-hip'].y).toBeLessThan(one.positions['left-hip'].y);

    for (const id of ['left-shoulder', 'bust', 'waist', 'left-hip', 'left-thigh'] as BodyPointId[]) {
      expect(two.halfWidth[id], id).toBeGreaterThan(one.halfWidth[id]);
    }
    expect(two.armScale).toBeGreaterThan(one.armScale);
    expect(symmetryHolds(one.positions)).toBe(true);
    expect(symmetryHolds(two.positions)).toBe(true);
  });

  test('the feet stay on the floor whatever the stature', () => {
    const short = engine({ height: 150 });
    const tall = engine({ height: 190 });
    expect(short.vertical.floorY).toBe(tall.vertical.floorY);
    /* A taller body's crown is higher (a smaller y) and its hip too. */
    expect(tall.vertical.crownY).toBeLessThan(short.vertical.crownY);
    expect(tall.positions['left-hip'].y).toBeLessThan(short.positions['left-hip'].y);
    /* And the model reports the stature it drew. */
    expect(tall.vertical.heightCm).toBeCloseTo(190, 9);
  });

  test('legs longer than the stature allows are constrained and say so', () => {
    const odd = engine({ height: 150, 'leg-length': 140 });
    expect(odd.vertical.constrained).toBe(true);
    const fine = engine({ height: 170, 'leg-length': 85 });
    expect(fine.vertical.constrained).toBe(false);
  });

  test('an unmeasured body is exactly the reference, not a template applied to nothing', () => {
    const none = engine({});
    for (const [id, p] of Object.entries(base) as [BodyPointId, { x: number; y: number }][]) {
      expect(none.positions[id].x, id).toBeCloseTo(p.x, 9);
      expect(none.positions[id].y, id).toBeCloseTo(p.y, 9);
    }
    expect(none.drivers.length).toBe(0);
    expect(none.armScale).toBe(1);
  });

  test('a landmark placed on a measured body is stored where the model returns it', () => {
    const m: BodyMeasurements = { height: 180, 'leg-length': 92, arm: 63, bust: 100 };
    const body = bodyFromMeasurements(base, m, {});
    /* Round trip: undeform what is drawn, and it must be the base. */
    for (const id of ['left-wrist', 'left-knee', 'left-shoulder', 'waist'] as BodyPointId[]) {
      const back = undeform(body, base, m, id, body.positions[id]);
      expect(back.x, `${id}.x`).toBeCloseTo(base[id].x, 6);
      expect(back.y, `${id}.y`).toBeCloseTo(base[id].y, 6);
    }
  });
});
