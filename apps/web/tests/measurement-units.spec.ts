/**
 * The measurement standard and the form sections — the rules, without a page.
 *
 * Two claims, both about what must NOT change:
 *
 *   1. A standard (US / UK / Current) picks a DISPLAY unit and nothing else.
 *      Every stored centimetre survives a trip through inches and back, for
 *      every value the column can hold, and weight never converts at all.
 *   2. The Upper / Lower body split is presentation. Every field keeps its key,
 *      each is in exactly one section, and the set of keys is the API's.
 */
import { expect, test } from '@playwright/test';

import { BODY_MEASUREMENTS, BODY_MEASUREMENT_SECTION } from '../lib/body-measurements';
import {
  MEASUREMENT_FIELDS, MEASUREMENT_SECTIONS, MEASUREMENT_STANDARDS,
  fromInput, toDisplay, unitForStandard, unitLabel,
} from '../lib/units';

/* The API's own list (MEASUREMENT_NUMERIC_FIELDS in apps/api), as a contract.
   Copied rather than imported so this spec does not load the API server. */
const API_FIELDS = [
  'heightCm', 'weightKg', 'chestCm', 'waistCm', 'hipsCm', 'shoulderWidthCm',
  'sleeveLengthCm', 'inseamCm', 'neckCm', 'armLengthCm', 'thighCm',
];

const keysIn = (section: string): string[] =>
  MEASUREMENT_FIELDS.filter((f) => f.group === section).map((f) => f.key);

test.describe('measurement standard', () => {
  test('US is inches, UK is centimetres, Current is the unit the record was saved in', () => {
    expect(MEASUREMENT_STANDARDS.map((s) => s.id)).toEqual(['current', 'us', 'uk']);
    for (const saved of ['cm', 'in'] as const) {
      expect(unitForStandard('us', saved)).toBe('in');
      expect(unitForStandard('uk', saved)).toBe('cm');
      expect(unitForStandard('current', saved)).toBe(saved);
    }
  });

  test('every stored centimetre value survives a trip through inches and back', () => {
    /* Every value the form can hold, at the column's own precision — not a
       handful of friendly numbers. */
    let checked = 0;
    for (let tenths = 0; tenths <= 2600; tenths += 1) {
      const cm = tenths / 10;
      const shownIn = toDisplay(cm, 'in', 'length');
      const back = fromInput(shownIn, 'in', 'length');
      if (back !== cm) throw new Error(`${cm}cm -> ${shownIn}in -> ${String(back)}cm`);
      expect(fromInput(toDisplay(cm, 'cm', 'length'), 'cm', 'length')).toBe(cm);
      checked += 1;
    }
    expect(checked).toBe(2601);
    expect(toDisplay(92, 'in', 'length')).toBe('36.22');
  });

  test('weight is kilograms under every standard', () => {
    for (const unit of ['cm', 'in'] as const) {
      expect(toDisplay(70, unit, 'weight')).toBe('70');
      expect(fromInput('70', unit, 'weight')).toBe(70);
      expect(unitLabel('weight', unit)).toBe('kg');
    }
  });
});

test.describe('measurement sections', () => {
  test('upper body, lower body and basic hold the fields a fitter expects', () => {
    expect(MEASUREMENT_SECTIONS.map((s) => [s.id, s.title])).toEqual([
      ['basic', 'Basic'], ['upper', 'Upper body'], ['lower', 'Lower body'],
    ]);
    expect(keysIn('basic')).toEqual(['heightCm', 'weightKg']);
    expect(keysIn('upper')).toEqual([
      'neckCm', 'shoulderWidthCm', 'chestCm', 'waistCm', 'sleeveLengthCm', 'armLengthCm',
    ]);
    expect(keysIn('lower')).toEqual(['hipsCm', 'thighCm', 'inseamCm']);
  });

  test('grouping renames and drops nothing: the keys are exactly the API fields', () => {
    const keys = MEASUREMENT_FIELDS.map((f) => f.key);
    expect(keys).toHaveLength(API_FIELDS.length);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual([...API_FIELDS].sort());
    const sectioned = MEASUREMENT_SECTIONS.flatMap((s) => keysIn(s.id));
    expect([...sectioned].sort()).toEqual([...keys].sort());
  });

  test('the Body Points measurements use the same three sections', () => {
    expect(BODY_MEASUREMENTS).toHaveLength(10);
    const ids = (section: string): string[] =>
      BODY_MEASUREMENTS.filter((m) => BODY_MEASUREMENT_SECTION[m.id] === section).map((m) => m.id);
    expect(ids('basic')).toEqual(['height']);
    expect(ids('upper')).toEqual(['shoulder-width', 'upper-bust', 'bust', 'under-bust', 'waist', 'arm']);
    expect(ids('lower')).toEqual(['hip', 'thigh', 'leg-length']);
  });
});
