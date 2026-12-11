/**
 * Consult us (0152): what a request's own answers must be before anything is written. Pure — no database — so each
 * refusal here is one the route makes before Postgres could answer 500.
 */
import { describe, expect, it } from 'vitest';

import { dayClosed, daySlots, holdMinutes, hoursInWords, isoWeekday, istDay, readHours, startTimes } from '../src/consult/calls.js';
import { consultService, parseCast, parseDetails, plainText, realDay } from '../src/consult/services.js';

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

describe('his Ask us more calendar (0190), pure', () => {
  const hours = readHours({ days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '19:00' });
  it('reads the stored hours whole, and refuses hours that are not', () => {
    expect(hours).toEqual({ days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '19:00' });
    expect(readHours({ days: [1], opens: '10:15', closes: '19:00' })).toBeNull();
    expect(readHours({ days: [1], opens: '19:00', closes: '10:00' })).toBeNull();
    expect(readHours({ days: [1, 1], opens: '10:00', closes: '19:00' })).toBeNull();
    expect(readHours({ days: [1], opens: '10:00', closes: '19:00', breakFrom: '13:00' })).toBeNull();
    expect(readHours({ days: [1], opens: '10:00', closes: '19:00', breakFrom: '09:00', breakTo: '10:00' })).toBeNull();
    expect(readHours(null)).toBeNull();
  });
  it('a call holds its length rounded up to half hours, and never crosses the break or the close', () => {
    if (hours === null) throw new Error('the default hours are whole');
    expect([20, 30, 45].map(holdMinutes)).toEqual([30, 30, 60]);
    const lunch = { ...hours, closes: '18:00', breakFrom: '13:00', breakTo: '14:00' };
    expect(startTimes(lunch, 45)).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00']);
    expect(hoursInWords(lunch)).toBe('Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM');
    expect(hoursInWords({ days: [1, 3, 4, 7], opens: '09:30', closes: '17:00' })).toBe('Mon, Wed to Thu, Sun, 9:30 AM to 5 PM IST');
  });
  it('today’s slots less than two hours away are closed; a taken one says taken', () => {
    if (hours === null) throw new Error('the default hours are whole');
    // 11:10 IST on a Monday.
    const now = new Date('2027-01-04T05:40:00Z');
    expect(istDay(now)).toBe('2027-01-04');
    expect(isoWeekday('2027-01-04')).toBe(1);
    const busy = [{ from: new Date('2027-01-04T08:30:00Z'), to: new Date('2027-01-04T09:00:00Z') }]; // 14:00–14:30 IST
    const day = daySlots(hours, '2027-01-04', 30, busy, now);
    expect(day.slice(0, 7).map((s) => [s.time, s.free, s.why])).toEqual([
      ['10:00', false, 'too-soon'], ['10:30', false, 'too-soon'], ['11:00', false, 'too-soon'], ['11:30', false, 'too-soon'],
      ['12:00', false, 'too-soon'], ['12:30', false, 'too-soon'], ['13:00', false, 'too-soon'],
    ]);
    expect(day.find((s) => s.time === '13:30')).toEqual({ time: '13:30', free: true });
    expect(day.find((s) => s.time === '14:00')).toEqual({ time: '14:00', free: false, why: 'taken' });
    // A 45-minute call at 13:30 would run into the taken half hour.
    expect(daySlots(hours, '2027-01-04', 45, busy, now).find((s) => s.time === '13:30')).toEqual({ time: '13:30', free: false, why: 'taken' });
    expect(dayClosed(hours, '2027-01-10', now)).toBe('closed-day');
    expect(dayClosed(hours, '2027-01-03', now)).toBe('past');
    expect(dayClosed(hours, '2027-03-06', now)).toBe('too-far');
    expect(dayClosed(hours, '2027-03-05', now)).toBeNull();
  });
});

describe('his character rows (0190)', () => {
  it('leaves an unnamed row out, keeps a named one whole, and says which row is wrong', () => {
    expect(parseCast([{ name: ' ', role: 'Lead' }, { name: 'VESNA', role: 'Lead', look: ' ', from: 10, to: 20 }]))
      .toEqual([{ name: 'VESNA', role: 'Lead', from: 10, to: 20 }]);
    expect(parseCast([{ name: 'VESNA' }])).toEqual([{ name: 'VESNA', role: 'Lead', from: 0, to: 100 }]);
    expect(parseCast([{ name: 'VESNA', role: 'Hero' }])).toBe('VESNA: choose the role from the list.');
    expect(parseCast([{ name: 'VESNA', from: 30, to: 20 }])).toBe('VESNA: “Appears in the film” runs from 0% to 100%, the start first.');
    expect(parseCast([{ name: 'VESNA', age: 40 }])).toBe('A character row does not ask for age.');
    expect(parseCast('VESNA')).toBe('The characters are a list of rows.');
  });
});
