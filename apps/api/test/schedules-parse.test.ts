/**
 * Schedules and call sheets (0151): the checks a write passes before anything is written, and the label a scene is
 * picked by. Pure — no database — so each refusal here is one the route makes before Postgres could answer 500.
 */
import { describe, expect, it } from 'vitest';

import { clockOf, dateOf, sceneLabel, textOf, timesRefusal } from '../src/routes/schedules.js';

/** 0151's schedule_event_scenes_label_usable, as the database evaluates it. */
const labelUsable = (label: string): boolean => label.trim() !== '' && label.length <= 200;

describe('the label a scene is picked by', () => {
  it('is the production\'s own number where the script prints one', () => {
    expect(sceneLabel({ displayNumber: '47A', slug: 'INT. WAR ROOM - NIGHT', pageStart: 12 }, true)).toBe('Sc 47A · INT. WAR ROOM - NIGHT');
  });
  it('is the slug, with its page only when the slug repeats', () => {
    expect(sceneLabel({ displayNumber: null, slug: 'INT. WAR ROOM - NIGHT', pageStart: 3 }, false)).toBe('INT. WAR ROOM - NIGHT');
    expect(sceneLabel({ displayNumber: null, slug: 'INT. WAR ROOM - NIGHT', pageStart: 3 }, true)).toBe('INT. WAR ROOM - NIGHT · page 3');
  });
  it('says a scene has no heading — the whole-document scene — instead of being blank, which the database refuses', () => {
    expect(sceneLabel({ displayNumber: null, slug: '', pageStart: 1 }, false)).toBe('No scene heading · page 1');
    expect(sceneLabel({ displayNumber: null, slug: '   ', pageStart: null }, false)).toBe('No scene heading');
    expect(sceneLabel({ displayNumber: '4', slug: '', pageStart: 1 }, false)).toBe('Sc 4 · No scene heading');
    // A blank printed number is no number: never "Sc  · ".
    expect(sceneLabel({ displayNumber: ' ', slug: 'EXT. PIER - DAY', pageStart: 2 }, false)).toBe('EXT. PIER - DAY');
  });
  it('names a heading a person corrected by the corrected heading, and SAYS it is corrected', () => {
    const headingCorrection = {
      seq: 1, createdBy: null, createdAt: '2026-12-21T10:00:00.000Z',
      intExt: null, location: { script: 'WAR ROOM', corrected: 'RADIO ROOM', parts: ['RADIO ROOM'] }, timeOfDay: null,
      heading: 'INT. RADIO ROOM - NIGHT', scriptHeading: 'INT. WAR ROOM - NIGHT',
    };
    expect(sceneLabel({ displayNumber: '47A', slug: 'INT. WAR ROOM - NIGHT', pageStart: 12, headingCorrection }, false))
      .toBe('Sc 47A · INT. RADIO ROOM - NIGHT (corrected)');
    expect(sceneLabel({ displayNumber: null, slug: 'INT. WAR ROOM - NIGHT', pageStart: 3, headingCorrection }, true))
      .toBe('INT. RADIO ROOM - NIGHT (corrected) · page 3');
    // Not corrected — null or absent — is the script's heading, unmarked.
    expect(sceneLabel({ displayNumber: null, slug: 'INT. WAR ROOM - NIGHT', pageStart: 3, headingCorrection: null }, false))
      .toBe('INT. WAR ROOM - NIGHT');
  });
  it('is never a label the column refuses, whatever the scene', () => {
    const slugs = ['', ' ', 'EXT. PIER - DAY', 'X'.repeat(400)];
    const numbers = [null, '', ' ', '1', '47A'];
    const pages = [null, 1, 230];
    let seen = 0;
    for (const slug of slugs) for (const displayNumber of numbers) for (const pageStart of pages) for (const repeats of [false, true]) {
      const label = sceneLabel({ displayNumber, slug, pageStart }, repeats);
      expect(labelUsable(label), JSON.stringify({ slug: slug.slice(0, 8), displayNumber, pageStart, repeats })).toBe(true);
      seen += 1;
    }
    expect(seen).toBe(slugs.length * numbers.length * pages.length * 2);
  });
});

describe('what an event write accepts', () => {
  it('a date is a real calendar date in the years a production keeps', () => {
    expect(dateOf('2027-01-05')).toBe('2027-01-05');
    expect(dateOf('2100-12-31')).toBe('2100-12-31');
    for (const bad of ['2026-02-30', '2027-13-01', '2027-1-5', '1999-12-31', '2101-01-01', '0000-01-01', '', 20270105, null]) {
      expect(dateOf(bad), String(bad)).toBeNull();
    }
  });
  it('a time is HH:MM on a 24-hour clock, or none', () => {
    expect(clockOf('06:15')).toBe('06:15');
    expect(clockOf('23:59')).toBe('23:59');
    expect(clockOf('')).toBeNull();
    expect(clockOf(null)).toBeNull();
    for (const bad of ['24:00', '7:00', '06:60', '06:15:00', 615]) expect(clockOf(bad), String(bad)).toBeUndefined();
  });
  it('text is trimmed, blank is none, and too long or a NUL is refused rather than reaching the column', () => {
    expect(textOf('  Studio 4  ', 200)).toBe('Studio 4');
    expect(textOf('   ', 200)).toBeNull();
    expect(textOf(undefined, 200)).toBeNull();
    expect(textOf('x'.repeat(201), 200)).toBeUndefined();
    expect(textOf(42, 200)).toBeUndefined();
    // Postgres refuses U+0000 in text (22021) — that was a 500 after every other check had passed.
    expect(textOf('Stage\u00002', 200)).toBeUndefined();
  });
});

/** 0159's schedule_events_times_ordered, as the database evaluates it: NULL end passes; else a start, and not equal. */
const timesOrdered = (starts: string | null, ends: string | null): boolean => ends === null || (starts !== null && ends !== starts);

describe('a start and an end (0159: a night shoot wraps after midnight)', () => {
  it('keeps an end after the start, and an end earlier than the start as the next day', () => {
    expect(timesRefusal('10:00', '11:30')).toBeNull();
    expect(timesRefusal('18:00', '02:00')).toBeNull();
    expect(timesRefusal('23:59', '00:00')).toBeNull();
    expect(timesRefusal('07:00', null)).toBeNull();
    expect(timesRefusal(null, null)).toBeNull();
  });
  it('refuses an end with no start, and an end at the minute it starts, each with its sentence', () => {
    expect(timesRefusal(null, '09:00')).toBe('An end time needs a start time.');
    expect(timesRefusal('09:00', '09:00')).toBe('A shoot can end after midnight; it cannot end at the minute it starts.');
  });
  it('refuses exactly what the constraint refuses, over every pair of a day\'s quarter hours and none', () => {
    const quarters = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
    const values = [null, ...quarters];
    let compared = 0;
    for (const s of values) {
      for (const e of values) {
        expect([s, e, timesRefusal(s, e) === null]).toEqual([s, e, timesOrdered(s, e)]);
        compared += 1;
      }
    }
    expect(compared).toBe(97 * 97);
  });
});
