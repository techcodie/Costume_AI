/**
 * THE FIGURE LIBRARY ASSERTS ITS OWN IMPOSSIBILITIES (Update 5, Prompt 14a).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * `drawBody` is the croquis's figure, asked about a person. Each claim below is
 * something the model CANNOT produce, checked over a sweep of bodies that runs
 * from the smallest to the largest numbers the form accepts, on every build and
 * view — and each sweep counts what it checked, so an empty one cannot pass:
 *
 *   - a drawn width is never negative, and never more than half its girth (an
 *     ellipse's width cannot exceed half its perimeter);
 *   - a region marked `measured` carries exactly the number measured;
 *   - changing the chest moves no point below the waist, and changing the hip
 *     moves nothing above the under-bust — equalities, not tolerances;
 *   - front and back draw every region at the same width: one body, two sides;
 *   - the same input gives the same paths, byte for byte.
 *
 * One exception is stated rather than hidden. The croquis hangs an arm CLEAR of
 * the widest part of the torso (`ARM_GAP` in `buildFigure`), and in profile it
 * hangs from the chest's depth. So the arm is the one thing a chest or a hip may
 * move outside its own band: from the front only when that region is, or
 * becomes, the torso's widest; in profile, always. The tests pin that exception
 * as precisely as the rule.
 */
import { expect, test } from '@playwright/test';

import {
  REGION_FIELDS, REGIONS_TOP_TO_BOTTOM, drawBody,
  type BodyNumbers, type DrawnBody, type DrawnView, type FigureBuild,
} from '../lib/body-figure';

const BUILDS: readonly FigureBuild[] = ['man', 'woman', 'child'];
const VIEWS: readonly DrawnView[] = ['front', 'side', 'back'];

/** An ordinary adult, every drawn number given. */
const ORDINARY: BodyNumbers = {
  heightCm: 178, neckCm: 39, shoulderWidthCm: 46, chestCm: 98, waistCm: 82, hipsCm: 100,
  sleeveLengthCm: 62, thighCm: 56, kneeCm: 38, ankleCm: 23, inseamCm: 80,
};

/**
 * From the smallest to the largest values the form accepts for each drawn
 * number (lib/units.ts), plus partial bodies — a chest alone, a thigh with no
 * knee or ankle, an arm length with no sleeve length.
 */
const SWEEP: BodyNumbers[] = [
  ORDINARY,
  { neckCm: 20, shoulderWidthCm: 20, chestCm: 50, waistCm: 45, hipsCm: 50, sleeveLengthCm: 25, thighCm: 25, kneeCm: 15, ankleCm: 10, inseamCm: 30 },
  { neckCm: 80, shoulderWidthCm: 100, chestCm: 200, waistCm: 200, hipsCm: 200, sleeveLengthCm: 120, thighCm: 120, kneeCm: 90, ankleCm: 60, inseamCm: 140 },
  { chestCm: 102 },
  { thighCm: 70 },
  { armLengthCm: 64, waistCm: 70 },
  { neckCm: 33, chestCm: 84, waistCm: 66, hipsCm: 92, thighCm: 52, inseamCm: 76 },
];

function each(run: (numbers: BodyNumbers, build: FigureBuild, view: DrawnView) => void): number {
  let n = 0;
  for (const numbers of SWEEP) for (const build of BUILDS) for (const view of VIEWS) { run(numbers, build, view); n += 1; }
  return n;
}

const pathOf = (body: DrawnBody, key: string): string => {
  const found = body.paths.find((p) => p.key === key);
  if (found === undefined) throw new Error(`no path ${key} in a ${body.view} view`);
  return found.d;
};

test.describe('the figure library — what it cannot draw', () => {
  test('a drawn width is never negative, and never more than half its girth', () => {
    let girths = 0;
    const drawings = each((numbers, build, view) => {
      const body = drawBody({ numbers, build, view });
      for (const r of body.regions) {
        if (r.widthCm === null) continue;
        expect(r.widthCm, `${r.region} on ${build}/${view}`).toBeGreaterThan(0);
        expect(r.widthCm, `${r.region} wider than half its girth on ${build}/${view}`).toBeLessThanOrEqual(r.drawnCm / 2);
        girths += 1;
      }
      for (const key of ['shoulderW', 'chestW', 'waistW', 'hipW', 'neckBaseW', 'thighW', 'kneeW', 'calfW', 'ankleW'] as const) {
        expect(body.figure[key], `${key} on ${build}/${view}`).toBeGreaterThan(0);
      }
    });
    // Seven girths (neck, chest, waist, hip, thigh, knee, ankle) on every drawing.
    expect(drawings).toBe(SWEEP.length * BUILDS.length * VIEWS.length);
    expect(girths).toBe(drawings * 7);
  });

  test('a region marked measured carries exactly the number that was measured', () => {
    let measured = 0;
    each((numbers, build, view) => {
      const body = drawBody({ numbers, build, view });
      for (const r of body.regions) {
        if (r.source !== 'measured') {
          expect(r.from, `${r.region} names a field it was not drawn from`).toBeNull();
          continue;
        }
        if (r.from === null) throw new Error(`${r.region} is measured from nothing`);
        expect(Object.is(r.drawnCm, numbers[r.from]), `${r.region}: drew ${r.drawnCm}, measured ${String(numbers[r.from])}`).toBe(true);
        measured += 1;
      }
    });
    expect(measured, 'the sweep measured nothing').toBeGreaterThan(SWEEP.length * BUILDS.length * VIEWS.length);
    // An arm length drives the sleeve only when no sleeve length was given.
    const arm = drawBody({ numbers: { armLengthCm: 64 }, build: 'man', view: 'front' });
    expect(arm.regions.find((r) => r.region === 'sleeve')).toMatchObject({ source: 'measured', from: 'armLengthCm', drawnCm: 64 });
    const both = drawBody({ numbers: { armLengthCm: 64, sleeveLengthCm: 61 }, build: 'man', view: 'front' });
    expect(both.regions.find((r) => r.region === 'sleeve')).toMatchObject({ source: 'measured', from: 'sleeveLengthCm', drawnCm: 61 });
    // A knee and an ankle follow a measured thigh, and say so; back length is never drawn.
    const thigh = drawBody({ numbers: { thighCm: 70, backLengthCm: 46 }, build: 'woman', view: 'front' });
    expect(thigh.regions.find((r) => r.region === 'knee')?.source).toBe('follows-thigh');
    expect(thigh.regions.find((r) => r.region === 'ankle')?.source).toBe('follows-thigh');
    expect(thigh.regions.find((r) => r.region === 'length')?.source).toBe('build');
    // The `length` region (a garment's length) is drawn from none of a person's numbers.
    expect(REGION_FIELDS['length']).toEqual([]);
  });

  test('changing the chest moves no point below the waist', () => {
    let compared = 0;
    for (const build of BUILDS) for (const view of VIEWS) {
      const before = drawBody({ numbers: ORDINARY, build, view });
      const after = drawBody({ numbers: { ...ORDINARY, chestCm: 112 }, build, view });
      expect(after.figure.chestW, 'the chest did not change at all').not.toBe(before.figure.chestW);
      const waist = before.levels.waist;
      expect(after.levels.waist).toBe(waist);
      const below = (body: DrawnBody) => body.torso.filter((p) => p.y > waist);
      expect(below(before).length, 'no torso point lies below the waist').toBeGreaterThan(0);
      expect(below(after)).toEqual(below(before));
      for (const key of ['hipW', 'hipY', 'hipD', 'legTopY', 'thighW', 'midThighW', 'midThighY', 'kneeW', 'kneeY',
        'calfW', 'calfY', 'ankleW', 'ankleY', 'footY', 'footLen', 'footW', 'legCx'] as const) {
        expect(after.figure[key], `${key} moved with the chest on ${build}/${view}`).toBe(before.figure[key]);
      }
      for (const key of ['leg-right', 'foot-right', 'knee-right']) expect(pathOf(after, key)).toBe(pathOf(before, key));
      if (view !== 'side') for (const key of ['leg-left', 'foot-left', 'knee-left']) expect(pathOf(after, key)).toBe(pathOf(before, key));
      compared += 1;
    }
    expect(compared).toBe(BUILDS.length * VIEWS.length);
  });

  test('changing the hip moves nothing above the under-bust', () => {
    let compared = 0;
    for (const build of BUILDS) for (const view of VIEWS) {
      const before = drawBody({ numbers: ORDINARY, build, view });
      const after = drawBody({ numbers: { ...ORDINARY, hipsCm: 88 }, build, view });
      expect(after.figure.hipW, 'the hip did not change at all').not.toBe(before.figure.hipW);
      const underBust = before.levels.underBust;
      expect(after.levels.underBust).toBe(underBust);
      const above = (body: DrawnBody) => body.torso.filter((p) => p.y < underBust);
      expect(above(before).length, 'no torso point lies above the under-bust').toBeGreaterThan(0);
      expect(above(after)).toEqual(above(before));
      for (const key of ['shoulderW', 'shoulderY', 'chestW', 'chestY', 'chestD', 'neckBaseW', 'neckTopW', 'neckD',
        'neckTop', 'headCy', 'headRX', 'headRY'] as const) {
        expect(after.figure[key], `${key} moved with the hip on ${build}/${view}`).toBe(before.figure[key]);
      }
      for (const key of ['neck', 'head']) expect(pathOf(after, key)).toBe(pathOf(before, key));
      if (view !== 'back') for (const key of ['hairline', 'collar']) expect(pathOf(after, key)).toBe(pathOf(before, key));
      compared += 1;
    }
    expect(compared).toBe(BUILDS.length * VIEWS.length);
  });

  test('the one stated exception: from the front an arm moves exactly when the torso\'s widest part does', () => {
    /* A biconditional over a range of chests and hips: same widest half-extent,
       same arm paths; a different one, different arm paths. Both directions are
       counted, so neither can pass by never happening. */
    const widest = (b: DrawnBody): number => Math.max(b.figure.shoulderW, b.figure.chestW, b.figure.waistW, b.figure.hipW);
    const arms = (b: DrawnBody): string[] => ['arm-left', 'arm-right', 'hand-left', 'hand-right', 'thumb-left', 'thumb-right']
      .map((key) => pathOf(b, key));
    let same = 0;
    let moved = 0;
    for (const build of BUILDS) for (const view of ['front', 'back'] as const) {
      const before = drawBody({ numbers: ORDINARY, build, view });
      const changes: BodyNumbers[] = [
        ...[86, 92, 104, 130, 160, 190].map((chestCm) => ({ ...ORDINARY, chestCm })),
        ...[84, 96, 120, 150, 190].map((hipsCm) => ({ ...ORDINARY, hipsCm })),
      ];
      for (const numbers of changes) {
        const after = drawBody({ numbers, build, view });
        if (widest(after) === widest(before)) { expect(arms(after)).toEqual(arms(before)); same += 1; }
        else { expect(arms(after)).not.toEqual(arms(before)); moved += 1; }
      }
    }
    expect(same, 'no change left the widest part where it was').toBeGreaterThan(0);
    expect(moved, 'no change moved the widest part').toBeGreaterThan(0);
  });

  test('front and back draw every region at the same width — one body, two sides', () => {
    const drawings = each((numbers, build, view) => {
      if (view !== 'front') return;
      const front = drawBody({ numbers, build, view: 'front' });
      const back = drawBody({ numbers, build, view: 'back' });
      expect(back.regions).toEqual(front.regions);
      for (const key of ['shoulderW', 'chestW', 'waistW', 'hipW', 'neckBaseW', 'thighW', 'kneeW', 'calfW', 'ankleW', 'midThighW'] as const) {
        expect(back.figure[key], key).toBe(front.figure[key]);
      }
      expect(pathOf(back, 'torso')).toBe(pathOf(front, 'torso'));
      // The back adds its own details and draws no face.
      for (const key of ['spine', 'blade-left', 'blade-right', 'seat']) expect(pathOf(back, key).length).toBeGreaterThan(0);
      expect(back.paths.some((p) => p.key === 'nose' || p.key === 'mouth')).toBe(false);
    });
    expect(drawings).toBe(SWEEP.length * BUILDS.length * VIEWS.length);
  });

  test('the same input gives the same paths, byte for byte', () => {
    each((numbers, build, view) => {
      const once = JSON.stringify(drawBody({ numbers, build, view }));
      const twice = JSON.stringify(drawBody({ numbers: { ...numbers }, build, view }));
      expect(twice).toBe(once);
    });
  });

  test('a number that is not a positive length is refused, by name, never drawn', () => {
    for (const bad of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => drawBody({ numbers: { ...ORDINARY, chestCm: bad }, build: 'man', view: 'front' }))
        .toThrow(/chestCm must be a positive length/);
    }
    // A printed number is checked too: a broken weight is a broken record.
    expect(() => drawBody({ numbers: { ...ORDINARY, weightKg: -3 }, build: 'man', view: 'front' }))
      .toThrow(/weightKg must be a positive length/);
  });

  test('every drawn region is listed, head to toe, once', () => {
    const body = drawBody({ numbers: ORDINARY, build: 'man', view: 'front' });
    expect(body.regions.map((r) => r.region)).toEqual([...REGIONS_TOP_TO_BOTTOM]);
  });
});
