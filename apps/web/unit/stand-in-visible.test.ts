/**
 * THE STAND-IN WHERE THE CLIENT LOOKS (22 Dec): the one pick every surface
 * shares, what counts as "measured" once a row can hold only the chosen body,
 * and the demo studios' sample fitting.
 */
import { describe, expect, it } from 'vitest';

import { recordsMeasurement } from '../lib/measured';
import { STAND_INS, pickStandIn, standInGirths, standInKindOfBuild } from '../lib/stand-ins';
import { SAMPLE_FITTING, sampleFittingId } from '../../../scripts/sample-fitting';

describe('pickStandIn — the one answer for the Body view, the Body card and the roster', () => {
  it('is the regular figure, said to be unmeasured, before any girth is taken', () => {
    for (const kind of ['woman', 'man'] as const) {
      const picked = pickStandIn(kind, {});
      expect(picked.figure.id).toBe(`${kind}-regular`);
      expect(picked.basis).toBe('unmeasured');
    }
  });

  it('a height or a weight alone is not a girth, so the figure is still the unmeasured regular one', () => {
    const picked = pickStandIn('woman', { heightCm: 170, weightKg: 60, inseamCm: 78 });
    expect(picked.basis).toBe('unmeasured');
    expect(picked.figure.id).toBe('woman-regular');
  });

  it('picks each figure for its own girths, said to be the closest', () => {
    /* Counted first: a loop over nothing would pass. */
    expect(STAND_INS).toHaveLength(8);
    for (const s of STAND_INS) {
      const picked = pickStandIn(s.kind, {
        shoulderWidthCm: s.roughCm.shoulder, chestCm: s.roughCm.chest, waistCm: s.roughCm.waist,
        hipsCm: s.roughCm.hip, thighCm: s.roughCm.thigh,
      });
      expect(picked.figure.id, s.id).toBe(s.id);
      expect(picked.basis).toBe('closest');
    }
  });

  it('ignores a girth that is zero, negative or not a number', () => {
    expect(standInGirths({ chestCm: 0, waistCm: -3, hipsCm: Number.NaN, thighCm: null })).toEqual({});
    expect(standInGirths({ chestCm: 92 })).toEqual({ chest: 92 });
  });

  it('a stand-in is a woman\'s or a man\'s build only — never a child\'s, never a body nobody chose', () => {
    expect(standInKindOfBuild('woman')).toBe('woman');
    expect(standInKindOfBuild('man')).toBe('man');
    expect(standInKindOfBuild('child')).toBeNull();
    expect(standInKindOfBuild(null)).toBeNull();
  });
});

describe('recordsMeasurement — a row holding only the chosen body is not a measurement', () => {
  const EMPTY = {
    characterId: 'c', heightCm: null, chestCm: null, bodyType: null, shoeSize: null, notes: null,
    shirtSize: null, trouserSize: null, measuredOn: null, measuredBy: null,
    preferredUnit: 'cm', updatedAt: '2026-12-22T10:00:00.000Z',
  };

  it('no row, and a row with only a build, are not measured', () => {
    expect(recordsMeasurement(null)).toBe(false);
    expect(recordsMeasurement(undefined)).toBe(false);
    expect(recordsMeasurement({ ...EMPTY, build: 'woman' })).toBe(false);
  });

  it('a number, a size, a note or who measured is', () => {
    expect(recordsMeasurement({ ...EMPTY, build: 'woman', chestCm: 92 })).toBe(true);
    expect(recordsMeasurement({ ...EMPTY, shoeSize: '42 EU' })).toBe(true);
    expect(recordsMeasurement({ ...EMPTY, notes: 'Fitting on Tuesday' })).toBe(true);
    expect(recordsMeasurement({ ...EMPTY, measuredBy: 'Wardrobe' })).toBe(true);
  });

  it('blank text is not a record', () => {
    expect(recordsMeasurement({ ...EMPTY, notes: '   ' })).toBe(false);
  });
});

describe('the sample fitting seeded into each demo studio', () => {
  it('is a woman\'s fitting whose numbers pick a figure by measurement, not the default', () => {
    expect(SAMPLE_FITTING.bodyKind).toBe('woman');
    expect(SAMPLE_FITTING.name).toBe('Sample fitting');
    const cm = (region: string): number | undefined => SAMPLE_FITTING.poms.find((p) => p.region === region)?.cm;
    const picked = pickStandIn('woman', {
      chestCm: cm('chest') ?? null, waistCm: cm('waist') ?? null, hipsCm: cm('hip') ?? null, shoulderWidthCm: cm('shoulder') ?? null,
    });
    expect(SAMPLE_FITTING.poms).toHaveLength(4);
    expect(picked.basis).toBe('closest');
    expect(picked.figure.id).toBe('woman-curvy');
  });

  it('has one stable id per studio, a valid uuid, different for different studios', () => {
    const a = sampleFittingId('dec0de00-0000-4000-8000-000000000001');
    expect(a).toBe(sampleFittingId('dec0de00-0000-4000-8000-000000000001'));
    expect(a).not.toBe(sampleFittingId('dec0de01-0000-4000-8000-000000001101'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
