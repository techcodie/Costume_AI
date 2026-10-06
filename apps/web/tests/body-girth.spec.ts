/**
 * ══ ONE GIRTH MODEL, HELD TO ITS OWN IMPOSSIBILITIES, AND THREE SURFACES HELD TO IT ══
 *
 * No browser for the model-level tests: `lib/body-girth.ts` is arithmetic, and
 * arithmetic is checked as equalities. The last test opens the page, because
 * the thing it checks — that the croquis, the engine's landmarks and the photo
 * projection move the SAME body by the SAME amount — is a property of three
 * rendering paths, not of one function.
 *
 * A MEASUREMENT OF A RULE'S OUTPUT MUST ASSERT THE RULE'S OWN IMPOSSIBILITIES
 * (CLAUDE.md). The rule here cannot emit: a section whose perimeter is not the
 * circumference asked for; a change whose width share and depth share do not
 * add up to the change; a perimeter factor outside (4, 2π); a girth that gets
 * wider but shallower; a preset whose waist is wider than its hip, or whose
 * under bust is wider than its bust. Each is asserted before any table is
 * read.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  ANCHOR_CM, GIRTH_KEYS, GIRTH_SPLIT, SECTION_DEPTH, frontWidthCm, girthFactors, girthSection,
  shapePreservingSplit, type GirthKey,
} from '../lib/body-girth';
import { ellipsePerimeter, perimeterFactor } from '../lib/body-ellipse';
import { bodyFromMeasurements, projectedFrontWidthCm } from '../lib/body-engine';
import { BODY_MEASUREMENTS, measurementDef } from '../lib/body-measurements';
import { DEFAULT_POSITIONS } from '../lib/body-points';
import { BODY_TYPES } from '../lib/body-types';
import { photoWarp } from '../lib/body-photo';
import { NO_DEFORMATION } from '../lib/body-deform';
import { seedOrg, useSession } from './fixtures';

const IN = 2.54;

/** The engine's circumference measurements and the model's name for each. */
const ENGINE_GIRTHS = [
  ['upper-bust', 'upper-bust'], ['bust', 'chest'], ['under-bust', 'under-bust'],
  ['waist', 'waist'], ['hip', 'hip'], ['thigh', 'thigh'],
] as const;

test.describe('the girth model — its own impossibilities', () => {
  test('every section has exactly the perimeter it was asked for, at both bounds of every measurement and between', () => {
    let checked = 0;
    for (const [id, key] of ENGINE_GIRTHS) {
      const def = measurementDef(id);
      for (const cm of [def.minCm, def.standardCm, (def.minCm + def.maxCm) / 2, def.maxCm, 36 * IN, 38 * IN]) {
        const s = girthSection(key, cm);
        expect(s.a, `${key} ${String(cm)}cm half-width`).toBeGreaterThan(0);
        expect(s.b, `${key} ${String(cm)}cm half-depth`).toBeGreaterThan(0);
        expect(Math.abs(s.perimeterCm - cm), `${key} ${String(cm)}cm perimeter`).toBeLessThan(1e-6);
        expect(Math.abs(ellipsePerimeter(s.a, s.b) - cm)).toBeLessThan(1e-6);
        checked += 1;
      }
    }
    for (const key of ['neck', 'knee', 'ankle'] as const) {
      for (const cm of [ANCHOR_CM[key] * 0.6, ANCHOR_CM[key], ANCHOR_CM[key] * 1.6]) {
        const s = girthSection(key, cm);
        expect(s.a).toBeGreaterThan(0);
        expect(s.b).toBeGreaterThan(0);
        expect(Math.abs(s.perimeterCm - cm)).toBeLessThan(1e-6);
        checked += 1;
      }
    }
    expect(checked).toBe(ENGINE_GIRTHS.length * 6 + 9);
  });

  test('no positive circumference crashes the surface: below the floor the section shrinks, monotone, with its perimeter exact', () => {
    /* A side photograph calibrated in a test once produced a 20cm chest, the
       surface asked the model for it on every render, and the first version
       of this file threw — which stalled the photo workspace with its busy
       flag up. The old engine scaled any positive value, and so does this. */
    for (const key of GIRTH_KEYS) {
      let previous = 0;
      const ladder = [...new Set([1, 5, 10, 20, 30, 45, ANCHOR_CM[key] * 0.5, ANCHOR_CM[key]])].sort((x, y) => x - y);
      for (const cm of ladder) {
        const s = girthSection(key, cm);
        expect(s.a, `${key} ${String(cm)}cm a`).toBeGreaterThan(0);
        expect(s.b, `${key} ${String(cm)}cm b`).toBeGreaterThan(0);
        expect(Math.abs(s.perimeterCm - cm), `${key} ${String(cm)}cm perimeter`).toBeLessThan(1e-6);
        expect(s.a, `${key} ${String(cm)}cm is not wider than the larger girth`).toBeGreaterThan(previous);
        previous = s.a;
      }
    }
    expect(() => girthSection('chest', 0)).toThrow();
    expect(() => girthSection('chest', Number.NaN)).toThrow();
  });

  test('the anchor section has exactly its stated shape, and the engine standard IS the anchor', () => {
    for (const [id, key] of ENGINE_GIRTHS) {
      expect(ANCHOR_CM[key], `${key} anchors on the standard body`).toBe(measurementDef(id).standardCm);
      const s = girthSection(key, ANCHOR_CM[key]);
      /* To the solver's own tolerance (1e-6 cm on the perimeter), not to
         floating point: the bisection stops a hundredth of a millimetre short. */
      expect(s.b / s.a).toBeCloseTo(SECTION_DEPTH[key], 8);
      expect(2 * s.a).toBeCloseTo(2 * ANCHOR_CM[key] / perimeterFactor(SECTION_DEPTH[key]), 6);
    }
  });

  test('a change is divided by φ and nothing is lost: Δa + Δb equals the step, in the stated shares', () => {
    for (const key of GIRTH_KEYS) {
      const from = girthSection(key, ANCHOR_CM[key]);
      const to = girthSection(key, ANCHOR_CM[key] + 2 * IN);
      const da = to.a - from.a;
      const db = to.b - from.b;
      expect(da).toBeGreaterThan(0);
      expect(db).toBeGreaterThan(0);
      /* The share of the change that went into depth is φ, exactly. */
      expect(db / (da + db)).toBeCloseTo(GIRTH_SPLIT[key], 9);
      /* And a girth never gets wider while getting shallower, or the reverse:
         a change that flipped sign on one axis would be a section folding. */
      const smaller = girthSection(key, ANCHOR_CM[key] - 2 * IN);
      expect(smaller.a).toBeLessThan(from.a);
      expect(smaller.b).toBeLessThan(from.b);
    }
  });

  test('the perimeter factor sits between a ribbon and a circle for every section', () => {
    for (const key of GIRTH_KEYS) {
      const k = SECTION_DEPTH[key];
      const f = perimeterFactor(k);
      /* A section of unit half-width and depth k has perimeter between a
         ribbon's 4·max(1,k) and a circle's 2π·max(1,k); the knee IS a circle
         (k = 1) and the ankle is slightly deeper than wide (k = 1.05), so the
         bounds are inclusive at the round end. */
      expect(f, key).toBeGreaterThan(4 * Math.max(1, k));
      expect(f, key).toBeLessThanOrEqual(2 * Math.PI * Math.max(1, k) + 1e-12);
      expect(k, key).toBeGreaterThan(0);
      /* φ is a share. */
      expect(GIRTH_SPLIT[key]).toBeGreaterThan(0);
      expect(GIRTH_SPLIT[key]).toBeLessThan(1);
    }
    /* The waist is the one region whose split is deliberately far from
       shape-preserving: that is the whole anatomical claim, and if someone
       quietly set φ back to k/(1+k) this is what would say so. */
    expect(GIRTH_SPLIT.waist - shapePreservingSplit('waist')).toBeGreaterThan(0.2);
    expect(Math.abs(GIRTH_SPLIT.thigh - shapePreservingSplit('thigh'))).toBeLessThan(0.05);
  });

  test('one step or two, the same answer: factors compose exactly', () => {
    for (const key of GIRTH_KEYS) {
      const x = ANCHOR_CM[key] * 0.9;
      const y = ANCHOR_CM[key] * 1.05;
      const z = ANCHOR_CM[key] * 1.3;
      const direct = girthFactors(key, x, z);
      const stepped = girthFactors(key, x, y);
      const rest = girthFactors(key, y, z);
      expect(stepped.width * rest.width).toBeCloseTo(direct.width, 12);
      expect(stepped.depth * rest.depth).toBeCloseTo(direct.depth, 12);
      expect(girthFactors(key, x, x).width).toBe(1);
      expect(girthFactors(key, x, x).depth).toBe(1);
    }
  });

  test('the front is narrower than half the loop and wider than a circle\'s diameter — and never the circumference', () => {
    for (const [id, key] of ENGINE_GIRTHS) {
      const cm = measurementDef(id).standardCm + 2 * IN;
      const w = frontWidthCm(key, cm);
      expect(w).toBeLessThan(cm / 2);
      expect(w).toBeGreaterThan(cm / Math.PI);
      expect(projectedFrontWidthCm(id, cm)).toBeCloseTo(w, 12);
    }
  });

  test('every preset body is a body: waist narrower than hip, under bust narrower than bust, at the front as well as round', () => {
    expect(BODY_TYPES.length).toBeGreaterThan(3);
    for (const preset of BODY_TYPES) {
      const m = preset.measurements;
      expect(m.waist, preset.id).toBeLessThan(m.hip);
      expect(m['under-bust'], preset.id).toBeLessThan(m.bust);
      expect(frontWidthCm('waist', m.waist), preset.id).toBeLessThan(frontWidthCm('hip', m.hip));
      expect(frontWidthCm('under-bust', m['under-bust']), preset.id).toBeLessThan(frontWidthCm('chest', m.bust));
      for (const def of BODY_MEASUREMENTS) {
        const v = m[def.id];
        expect(v, `${preset.id} ${def.id}`).toBeGreaterThanOrEqual(def.minCm);
        expect(v, `${preset.id} ${def.id}`).toBeLessThanOrEqual(def.maxCm);
      }
    }
  });
});

test.describe('three paths, one body', () => {
  test('the engine\'s landmark and the photo projection\'s band widen by exactly the model\'s front factor', () => {
    const before = bodyFromMeasurements(DEFAULT_POSITIONS, { waist: 74, bust: 91.5, hip: 97 }, NO_DEFORMATION);
    const after = bodyFromMeasurements(DEFAULT_POSITIONS, { waist: 88, bust: 91.5, hip: 97 }, NO_DEFORMATION);
    const engineRatio = after.halfWidth['waist'] / before.halfWidth['waist'];
    const model = girthFactors('waist', 74, 88).width;
    expect(engineRatio).toBeCloseTo(model, 9);
    /* Not the circumference ratio: that is the disagreement this file ends. */
    expect(Math.abs(engineRatio - 88 / 74)).toBeGreaterThan(0.05);

    const warp = photoWarp(DEFAULT_POSITIONS, { waist: 88, bust: 91.5, hip: 97 }, NO_DEFORMATION, { waist: 74, chest: 91.5, hip: 97 });
    const band = warp.bands.find((b) => b.region === 'waist');
    expect(band?.ratio).toBeCloseTo(model, 9);
    expect(warp.bands.filter((b) => b.region !== 'waist').every((b) => Math.abs(b.ratio - 1) < 1e-9)).toBe(true);
    expect(warp.bands.length).toBeGreaterThan(1);
  });
});

/* ── the croquis, in the browser, against the same function ───────────── */

interface Metrics { waistW: number; waistD: number; chestW: number; hipW: number }

async function metrics(page: Page): Promise<Metrics> {
  const raw = await page.getByTestId('bodysim-figure').getAttribute('data-metrics');
  return JSON.parse(raw ?? '{}') as Metrics;
}

/** The man's baseline waist, as `BodySimulationPanel` states it — a baseline
 * the test SETS the measurement to first, so the first drawing ratio is
 * exactly 1 and the second is a change from a known circumference. */
const MAN_WAIST_CM = 86;
const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

/** A specification with one waist girth, built the way a person builds one:
 * a library entry for the region, a spec, two clicks on the grid, a name. */
async function rig(page: Page): Promise<void> {
  const def = await page.request.post('/api/pom-definitions', { data: { name: 'Waist Girth', bodyRegion: 'waist' } });
  expect(def.ok(), await def.text()).toBe(true);
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('One body');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await expect(page.getByTestId('spec-editor')).toBeVisible();
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, 4);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, 10, 4),
  ]);
  const name = page.getByTestId('name-AB');
  await name.fill('Waist Girth');
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    name.blur(),
  ]);
}

async function setBase(page: Page, value: string): Promise<void> {
  const field = page.getByTestId('base-AB');
  if ((await field.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    field.fill(value),
  ]);
}

test('the croquis widens its waist by the model\'s front factor and deepens it by the depth factor — the same function the engine and the photo read', async ({ page, context }) => {
  const org = await seedOrg('one-girth-model');
  await useSession(context, org);
  await rig(page);
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('bodysim-figure')).toBeVisible();
  await page.getByTestId('bodysim-kind-man').click();
  /* On its baseline first, so the drawing ratio is exactly 1 before the change. */
  await setBase(page, String(MAN_WAIST_CM));
  await expect.poll(async () => (await metrics(page)).waistW).toBeGreaterThan(0);
  const before = await metrics(page);

  await setBase(page, '100');
  await expect.poll(async () => (await metrics(page)).waistW, { timeout: 15_000 })
    .not.toBeCloseTo(before.waistW, 5);
  const after = await metrics(page);

  const expected = girthFactors('waist', MAN_WAIST_CM, 100);
  expect(after.waistW / before.waistW, 'front width').toBeCloseTo(expected.width, 3);
  expect(after.waistD / before.waistD, 'profile depth').toBeCloseTo(expected.depth, 3);
  /* The disagreement this spec exists to end: the old croquis widened by
     1 + 0.3·1.72·(r−1) and the old engine by r. Neither is what is drawn now,
     and the two are not within the tolerance of each other. */
  const r = 100 / MAN_WAIST_CM;
  expect(Math.abs(after.waistW / before.waistW - r)).toBeGreaterThan(0.01);
  /* Nothing else moved. */
  expect(after.chestW).toBeCloseTo(before.chestW, 5);
  expect(after.hipW).toBeCloseTo(before.hipW, 5);
});
