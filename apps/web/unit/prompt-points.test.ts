/**
 * A picture's prompt as points a person may change (lib/prompt-points.ts, lib/garment-points.ts; sir, 20 December
 * 2026): the words under a picture, the refusal of one point read by its key, and what a garment's points say is
 * added around them.
 */
import { describe, expect, it } from 'vitest';

import { GARMENT_FIXED_NOTE, garmentPointNotes } from '../lib/garment-points';
import { anyPointProblem, changedByHand, pointProblem, refusedPointOf } from '../lib/prompt-points';

describe('points a person changed', () => {
  it('under a picture: how many, and nothing when none', () => {
    expect(changedByHand(0)).toBe('');
    expect(changedByHand(1)).toBe('1 point changed by hand');
    expect(changedByHand(3)).toBe('3 points changed by hand');
  });

  it('a refusal names its point by key, or names none', () => {
    expect(refusedPointOf({ error: 'point_empty', message: 'A point is empty.', point: 'pin:p1' })).toEqual({ key: 'pin:p1', message: 'A point is empty.' });
    expect(refusedPointOf({ error: 'points_malformed', message: 'points must be a list of { key, text }.' })).toBeNull();
    expect(refusedPointOf({ point: 'garment', message: '  ' })).toBeNull();
    expect(refusedPointOf(null)).toBeNull();
  });

  it('one point that cannot be sent holds back the whole click', () => {
    const lines = [{ key: 'garment' }, { key: 'chosen' }];
    expect(anyPointProblem(lines, {}, 300)).toBe(false);
    expect(anyPointProblem(lines, { chosen: 'colour: maroon' }, 300)).toBe(false);
    expect(anyPointProblem(lines, { chosen: '   ' }, 300)).toBe(true);
    expect(anyPointProblem(lines, { garment: 'x'.repeat(301) }, 300)).toBe(true);
    // A draft for a point not in the list is not this list's problem.
    expect(anyPointProblem(lines, { script: '' }, 300)).toBe(false);
  });

  it('one character over is said in the singular', () => {
    expect(pointProblem('x'.repeat(301), 300)).toBe('Too long by 1 character (a point holds 300).');
    expect(pointProblem('x'.repeat(302), 300)).toBe('Too long by 2 characters (a point holds 300).');
  });
});

describe('what a garment\'s points say is added around them', () => {
  it('the fixed words always; the swatch and a proposal only when they happen', () => {
    expect(garmentPointNotes({ swatch: false, proposesFirst: false })).toEqual([GARMENT_FIXED_NOTE]);
    const all = garmentPointNotes({ swatch: true, proposesFirst: true });
    expect(all).toHaveLength(3);
    expect(all[0]).toMatch(/colour swatch/);
    expect(all[1]).toMatch(/chosen when you draw it/);
    expect(GARMENT_FIXED_NOTE).toContain('no person');
    for (const line of all) expect(line).not.toMatch(/\bAI\b/);
  });
});
