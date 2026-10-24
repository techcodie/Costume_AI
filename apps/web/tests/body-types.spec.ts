/**
 * ══ BODY TYPE PRESETS, AT THE MODEL LEVEL — PHASE 7 ══
 *
 * A body type is a starting set of measurements. So every claim here is about
 * MEASUREMENTS going through the EXISTING engine: that each profile is one the
 * Phase 4 rules accept, that the engine turns it into a real body, that the
 * body it makes is driven by those numbers and not by a shape of its own, and
 * that everything attached to the body — the three bust levels, custom points,
 * the head, the floor — behaves on a preset body exactly as on any other.
 */
import { expect, test } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { bodyFromMeasurements, type EngineBody } from '../lib/body-engine';
import { DEFAULT_POSITIONS, symmetryHolds, type BodyPointId } from '../lib/body-points';
import {
  BODY_MEASUREMENTS, measurementDef, type Binding, type BodyMeasurementId, type BodyMeasurements,
} from '../lib/body-measurements';
import {
  BODY_TYPES, bodyTypePreset, planPreset, presetDifferences, presetProblems, replacesSaved,
  type BodyTypeId,
} from '../lib/body-types';
import {
  addCustomPoint, baseFrame, customMarkers, customSymmetryHolds, mintCustomPointId,
  type CustomPoint,
} from '../lib/body-custom-points';

const IN = 2.54;
const base = DEFAULT_POSITIONS;
const C = base['body-centre'].x;
const reference = bodyFromMeasurements(base, {}, {});

function engine(m: BodyMeasurements): EngineBody {
  return bodyFromMeasurements(base, m, {});
}
function m(id: BodyTypeId): Record<BodyMeasurementId, number> {
  return { ...bodyTypePreset(id).measurements };
}

test.describe('body type presets — the model', () => {
  test('five body types, in a stable order, each named and described without judgement', () => {
    expect(BODY_TYPES.map((t) => t.id)).toEqual(['slim', 'regular', 'curvy', 'athletic', 'plus-size']);
    expect(BODY_TYPES.map((t) => t.displayName)).toEqual(['Slim', 'Regular', 'Curvy', 'Athletic', 'Plus Size']);
    for (const t of BODY_TYPES) {
      expect(t.description.length, t.id).toBeGreaterThan(20);
      /* UX descriptions only: no health, medical or value words. */
      expect(t.description, t.id).not.toMatch(/\b(healthy|unhealthy|ideal|normal|overweight|obese|fat|skinny|flattering)\b/i);
    }
  });

  test('every profile is a complete measurement set the existing Phase 4 rules accept', () => {
    for (const t of BODY_TYPES) {
      expect(Object.keys(t.measurements).sort(), t.id).toEqual(BODY_MEASUREMENTS.map((d) => d.id).sort());
      expect(presetProblems(t), t.id).toEqual([]);
      for (const def of BODY_MEASUREMENTS) {
        const v = t.measurements[def.id];
        expect(Number.isFinite(v) && v > 0, `${t.id} ${def.id}`).toBe(true);
      }
    }
    /* And the check can fail: a value outside the bounds, or off the one
       decimal the product stores, is reported. */
    const bad = { ...bodyTypePreset('curvy'), measurements: { ...m('curvy'), waist: 900, bust: 99.04 } };
    expect(presetProblems(bad)).toEqual(['Bust: not at one decimal', 'Waist: too-large']);
  });

  test('Regular is the reference figure: every width is exactly the unmeasured body', () => {
    const regular = engine(m('regular'));
    for (const def of BODY_MEASUREMENTS) {
      expect(m('regular')[def.id]).toBe(measurementDef(def.id).standardCm);
    }
    for (const id of Object.keys(reference.halfWidth) as BodyPointId[]) {
      expect(regular.halfWidth[id], id).toBeCloseTo(reference.halfWidth[id], 12);
    }
  });

  test('the profiles say what their descriptions say', () => {
    const all = BODY_TYPES.map((t) => ({ id: t.id, v: t.measurements }));
    const top = (f: (v: Record<BodyMeasurementId, number>) => number): BodyTypeId => {
      const sorted = [...all].sort((a, b) => f(b.v) - f(a.v));
      const first = sorted[0];
      if (first === undefined) throw new Error('no presets');
      return first.id;
    };
    expect(top((v) => v.bust - v.waist)).toBe('curvy');
    expect(top((v) => v.hip - v.waist)).toBe('curvy');
    expect(top((v) => v['shoulder-width'])).toBe('athletic');
    expect(top((v) => v['shoulder-width'] / v.waist)).toBe('athletic');
    for (const g of ['bust', 'waist', 'hip', 'thigh', 'upper-bust', 'under-bust'] as const) {
      expect(top((v) => v[g]), g).toBe('plus-size');
    }
    expect(top((v) => -v.waist)).toBe('slim');
    /* Internally coherent at every level: upper and under bust below the bust,
       the waist below the hip. */
    for (const { id, v } of all) {
      expect(v['upper-bust'], id).toBeLessThan(v.bust);
      expect(v['under-bust'], id).toBeLessThan(v.bust);
      expect(v.waist, id).toBeLessThan(v.hip);
    }
    /* No two presets are the same body. */
    const keys = new Set(all.map(({ v }) => JSON.stringify(v)));
    expect(keys.size).toBe(5);
  });

  test('every preset becomes a real body through the existing engine, driven by its numbers', () => {
    const headRef = reference.positions['neck'].y - reference.vertical.crownY;
    for (const t of BODY_TYPES) {
      const b = engine({ ...t.measurements });
      for (const [id, p] of Object.entries(b.positions)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${t.id} ${id}`).toBe(true);
        expect(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, `${t.id} ${id} in frame`).toBe(true);
      }
      expect(symmetryHolds(b.positions), t.id).toBe(true);
      expect(b.vertical.constrained, t.id).toBe(false);
      /* Feet on the same floor, head the same size — the Phase 5 rules, on a
         preset body. */
      expect(b.vertical.floorY, t.id).toBeCloseTo(reference.vertical.floorY, 12);
      expect(b.positions['neck'].y - b.vertical.crownY, t.id).toBeCloseTo(headRef, 9);
      /* The stature and legs drawn are the preset's own. */
      expect(b.vertical.heightCm, t.id).toBeCloseTo(t.measurements.height, 9);
      expect(b.vertical.legCm, t.id).toBeCloseTo(t.measurements['leg-length'], 9);
      /* DRIVEN BY THE MEASUREMENTS: each measured level's width is exactly
         what the girth model says its measurement's FRONT is against the
         standard — a preset with a geometry of its own would not be. */
      for (const [level, id, key] of [
        ['bust', 'bust', 'chest'], ['waist', 'waist', 'waist'],
        ['upper-bust', 'upper-bust', 'upper-bust'], ['under-bust', 'under-bust', 'under-bust'],
      ] as const) {
        expect(b.halfWidth[level] / reference.halfWidth[level], `${t.id} ${level}`)
          .toBeCloseTo(girthFactors(key, measurementDef(id).standardCm, t.measurements[id]).width, 9);
      }
    }
  });

  test('a preset is planned as one write per measurement, through the path that measurement already uses', () => {
    const bound = {} as Record<BodyMeasurementId, Binding>;
    for (const def of BODY_MEASUREMENTS) {
      bound[def.id] = def.region === null
        ? { state: 'unstored', valueCm: null }
        : { state: 'unmeasured', region: def.region, valueCm: null };
    }
    bound.bust = { state: 'bound', pomId: 'pom-bust', pomName: 'Chest', valueCm: 91.4 };
    bound.arm = { state: 'bound', pomId: 'pom-arm', pomName: 'Sleeve', valueCm: 57 };
    bound.waist = { state: 'several', count: 2, valueCm: 80 };

    const plan = planPreset(bodyTypePreset('curvy'), bound, true);
    expect(plan).toHaveLength(BODY_MEASUREMENTS.length);
    const w = (id: BodyMeasurementId) => {
      const found = plan.find((p) => p.id === id);
      if (found === undefined) throw new Error(`no write for ${id}`);
      return found;
    };
    expect(w('bust')).toMatchObject({ via: 'stored', pomId: 'pom-bust', from: 91.4, to: 99 });
    expect(w('waist')).toMatchObject({ via: 'blocked', why: 'several', count: 2, to: 71 });
    expect(w('hip')).toMatchObject({ via: 'session', to: 106 });
    expect(w('height')).toMatchObject({ via: 'session', to: 166 });
    /* Asked about: a SAVED value that would change. The arm already matches
       Curvy's 57, so it is not a replacement. */
    expect(replacesSaved(plan).map((p) => p.id)).toEqual(['bust']);
    /* On a read-only surface nothing stored is written — it is reported. */
    expect(w('bust').via).toBe('stored');
    const readOnly = planPreset(bodyTypePreset('curvy'), bound, false).find((p) => p.id === 'bust');
    expect(readOnly).toMatchObject({ via: 'blocked', why: 'read-only' });
  });

  test('an edit makes the body "customized", and nothing turns it back', () => {
    const curvy = m('curvy');
    expect(presetDifferences(bodyTypePreset('curvy'), curvy)).toEqual([]);
    /* Within the stored precision is the same value. */
    expect(presetDifferences(bodyTypePreset('curvy'), { ...curvy, bust: 99.04 })).toEqual([]);
    const edited = { ...curvy, waist: 76.2 };
    expect(presetDifferences(bodyTypePreset('curvy'), edited)).toEqual(['waist']);
    /* A measurement nobody has a value for does not match the preset either. */
    expect(presetDifferences(bodyTypePreset('curvy'), { ...curvy, hip: null })).toEqual(['hip']);
    /* The comparison reads the edit; it does not change it. */
    expect(edited.waist).toBe(76.2);
  });

  test('on a preset body the three bust levels stay separate, and bust 36 -> 38 is exact', () => {
    const b36 = engine({ ...m('curvy'), bust: 36 * IN });
    const b38 = engine({ ...m('curvy'), bust: 38 * IN });
    expect(b38.halfWidth['bust'] / b36.halfWidth['bust']).toBeCloseTo(girthFactors('chest', 36 * IN, 38 * IN).width, 9);
    expect(b38.halfWidth['upper-bust']).toBeCloseTo(b36.halfWidth['upper-bust'], 12);
    expect(b38.halfWidth['under-bust']).toBeCloseTo(b36.halfWidth['under-bust'], 12);
    /* The hips and legs are out of the bust's reach on a preset body too. */
    expect(b38.halfWidth['left-hip']).toBe(b36.halfWidth['left-hip']);
    expect(b38.positions['left-ankle']).toEqual(b36.positions['left-ankle']);
  });

  test('custom points stay attached across every body type, and a symmetric pair stays a mirror', () => {
    const placed = baseFrame(base);
    const waistHalf = placed.halfWidth['waist'];
    const draft = (label: string, symmetry: 'left' | 'symmetric') => ({ label, view: 'front' as const, symmetry, measurement: null });
    let points: CustomPoint[] = [];
    const pocketId = mintCustomPointId();
    const dartId = mintCustomPointId();
    points = addCustomPoint(points, placed, pocketId, draft('Pocket opening', 'left'), { x: C - 0.7 * waistHalf, y: base['waist'].y }) ?? [];
    points = addCustomPoint(points, placed, dartId, draft('Dart apex', 'symmetric'), { x: C - 0.05, y: base['bust'].y + 0.01 }) ?? [];
    expect(points).toHaveLength(2);
    const pocket = points.find((p) => p.id === pocketId);
    if (pocket === undefined) throw new Error('no pocket');

    let previousX: number | null = null;
    const seen = new Set<number>();
    for (const t of BODY_TYPES) {
      const b = engine({ ...t.measurements });
      const at = customMarkers(pocket, b).find((k) => k.side === 'left')?.at;
      if (at === undefined) throw new Error('no pocket marker');
      /* At 0.7 of THIS body's waist half-width, whatever the body type. */
      expect((C - at.x) / b.halfWidth['waist'], t.id).toBeCloseTo(0.7, 9);
      expect(at.y, t.id).toBeCloseTo(b.positions['waist'].y, 12);
      expect(customSymmetryHolds(points, b), t.id).toBe(true);
      seen.add(Number(at.x.toFixed(6)));
      previousX = at.x;
    }
    /* Non-vacuity: the pocket is at the waist, and the waist takes its own
       measurement exactly — so it is in as many places as there are distinct
       waists among the presets (Regular and Athletic share 74cm). */
    expect(previousX).not.toBeNull();
    expect(seen.size).toBe(new Set(BODY_TYPES.map((t) => t.measurements.waist)).size);
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
});
