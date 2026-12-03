/**
 * THE CHARACTER TABS' MONEY AND PIN POSITIONS, AS READ FROM A REQUEST — pure, no database.
 *
 * `Number()` turns `null`, `''`, `[]` and `[5]` into numbers. A pin sent with `x: null` used to land at the
 * image's left edge, and a price of `[5]` was stored as five rupees: values nobody typed, stored as if they
 * had been. And a price with a third decimal place was rounded into a paisa nobody typed.
 */
import { describe, expect, it } from 'vitest';

import { axisFrom, minorFrom } from '../src/routes/character-tabs.js';

describe('minorFrom: rupees as typed, to paise', () => {
  it('reads a typed amount, a number, and blank as nothing', () => {
    expect(minorFrom('4500', 'price')).toEqual({ ok: true, value: 450_000 });
    expect(minorFrom(' 1200.5 ', 'price')).toEqual({ ok: true, value: 120_050 });
    expect(minorFrom(0.29, 'price')).toEqual({ ok: true, value: 29 });
    expect(minorFrom('', 'price')).toEqual({ ok: true, value: null });
    expect(minorFrom(null, 'price')).toEqual({ ok: true, value: null });
  });

  it('refuses what is not an amount rather than coercing it into one', () => {
    for (const raw of [[5], { n: 5 }, true, false, 'abc', '-1', -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const r = minorFrom(raw, 'price');
      expect(r.ok, JSON.stringify(raw)).toBe(false);
    }
    expect(minorFrom('-1', 'price')).toEqual({ ok: false, error: 'price must be a non-negative amount in rupees' });
  });

  it('refuses a third decimal place instead of rounding it into a paisa', () => {
    expect(minorFrom('12.345', 'cost')).toEqual({ ok: false, error: 'cost has at most two decimal places (paise)' });
    expect(minorFrom(0.125, 'cost').ok).toBe(false);
  });

  it('refuses an amount too large to hold exactly', () => {
    expect(minorFrom('1e20', 'price')).toEqual({ ok: false, error: 'price is too large' });
  });
});

describe('axisFrom: a pin position, 0 to 1', () => {
  it('takes a number on the image, to six places', () => {
    expect(axisFrom(0.25, 'x')).toEqual({ ok: true, value: 0.25 });
    expect(axisFrom(0, 'y')).toEqual({ ok: true, value: 0 });
    expect(axisFrom(1, 'y')).toEqual({ ok: true, value: 1 });
    expect(axisFrom(0.1234567, 'x')).toEqual({ ok: true, value: 0.123457 });
  });

  it('refuses a position nobody placed: null, text, a list, a flag', () => {
    for (const raw of [null, undefined, '', '0.5', [], [0.5], true, Number.NaN, -0.01, 1.01]) {
      expect(axisFrom(raw, 'x'), JSON.stringify(raw)).toEqual({ ok: false, error: 'x must be a number between 0 and 1' });
    }
  });
});
