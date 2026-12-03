/**
 * Consult us (0152): what a request's own answers must be before anything is written. Pure — no database — so each
 * refusal here is one the route makes before Postgres could answer 500.
 */
import { describe, expect, it } from 'vitest';

import { consultService, parseDetails, plainText, realDay } from '../src/consult/services.js';

const merch = consultService('merchandise');
const design = consultService('design');

describe('a day a request names', () => {
  it('is a calendar day that exists', () => {
    expect(realDay('2027-03-01')).toBe(true);
    expect(realDay('2027-02-30')).toBe(false);
    expect(realDay('2027-3-1')).toBe(false);
    expect(realDay(20270301)).toBe(false);
  });
  it('is in a year Postgres and the request agree on — 0000 was a day to JavaScript and a 500 from the database', () => {
    expect(realDay('0000-01-01')).toBe(false);
    expect(realDay('1999-12-31')).toBe(false);
    expect(realDay('2000-01-01')).toBe(true);
    expect(realDay('2100-12-31')).toBe(true);
    expect(realDay('2101-01-01')).toBe(false);
  });
});

describe('text a request carries', () => {
  it('is trimmed, blank is none, too long is refused', () => {
    expect(plainText('  Ira Sen ', 120)).toBe('Ira Sen');
    expect(plainText('  ', 120)).toBeNull();
    expect(plainText(null, 120)).toBeNull();
    expect(plainText('x'.repeat(121), 120)).toBeUndefined();
    expect(plainText(7, 120)).toBeUndefined();
  });
  it('refuses a NUL, which Postgres refuses in text (22021) and in jsonb (22P05)', () => {
    expect(plainText('Ira\u0000Sen', 120)).toBeUndefined();
  });
});

describe('a service\'s own answers', () => {
  it('the services under test exist', () => {
    expect(merch?.key).toBe('merchandise');
    expect(design?.key).toBe('design');
  });
  it('keeps a whole number typed as text as the number it is', () => {
    if (merch === undefined) throw new Error('merchandise is one of the five services');
    expect(parseDetails(merch, { items: 'Totes', pieces: '1200', deliverBy: '2027-03-01' })).toEqual({
      ok: true, details: { items: 'Totes', pieces: 1200, deliverBy: '2027-03-01' },
    });
  });
  it('refuses a NUL in a text answer before it reaches the jsonb column', () => {
    if (merch === undefined) throw new Error('merchandise is one of the five services');
    expect(parseDetails(merch, { items: 'Tot\u0000es', pieces: 5 })).toEqual({ ok: false, error: '“What to make” is at most 300 characters.' });
  });
  it('refuses a day in year 0000, which 0152\'s app.consult_day refuses — as a 400, not a 500', () => {
    if (merch === undefined) throw new Error('merchandise is one of the five services');
    expect(parseDetails(merch, { items: 'Totes', pieces: 5, deliverBy: '0000-01-01' })).toEqual({ ok: false, error: '“Needed by” is a date.' });
  });
  it('refuses a key the service does not ask, and a whole number out of range', () => {
    if (design === undefined) throw new Error('design is one of the five services');
    expect(parseDetails(design, { colour: 'red' }).ok).toBe(false);
    expect(parseDetails(design, { characters: 0 }).ok).toBe(false);
    expect(parseDetails(design, { characters: 2.5 }).ok).toBe(false);
    expect(parseDetails(design, {})).toEqual({ ok: true, details: {} });
  });
});
