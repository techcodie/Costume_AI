/**
 * SIR'S 10 DECEMBER CONSULT US: the pure helpers his Ask us more page reads (lib/consult.ts) — the clock and day
 * words his calendar writes, a booked instant read back in India time, and his "Add to calendar" file.
 */
import { describe, expect, it } from 'vitest';

import { SCRIPT_STAGES, callIcs, clockWords, dayWords, istParts } from '../lib/consult';

describe('clockWords', () => {
  it('writes a half hour as his calendar does, noon and midnight as 12', () => {
    expect(clockWords('10:00')).toBe('10:00 AM');
    expect(clockWords('14:30')).toBe('2:30 PM');
    expect(clockWords('12:00')).toBe('12:00 PM');
    expect(clockWords('00:30')).toBe('12:30 AM');
    expect(clockWords('19:00')).toBe('7:00 PM');
  });
});

describe('dayWords', () => {
  it('names the day itself, whatever zone the browser is in', () => {
    expect(dayWords('2026-12-16')).toBe('Wed 16 Dec');
    expect(dayWords('2027-01-01')).toBe('Fri 1 Jan');
  });
});

describe('istParts', () => {
  it('reads an instant back as its India date and time (UTC+5:30)', () => {
    expect(istParts('2026-12-16T05:00:00.000Z')).toEqual({ date: '2026-12-16', time: '10:30' });
    // Across midnight: 19:00 UTC is half past midnight the next day in India.
    expect(istParts('2026-12-16T19:00:00.000Z')).toEqual({ date: '2026-12-17', time: '00:30' });
  });
});

describe('callIcs', () => {
  const booked = { id: '4b9a3c1e-0000-4000-8000-000000000001', date: '2026-12-16', time: '10:30', minutes: 45, mode: 'Video call', topic: 'AI services' };
  const now = new Date('2026-12-11T09:15:00.000Z');

  it('is one VEVENT with CRLF lines, the start written in UTC and the length as a duration', () => {
    const ics = callIcs(booked, now);
    const lines = ics.split('\r\n');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    // 10:30 in India is 05:00 UTC: no TZID, so the file needs no VTIMEZONE block.
    expect(lines).toContain('DTSTART:20261216T050000Z');
    expect(ics).not.toContain('TZID');
    expect(lines).toContain('DURATION:PT45M');
    expect(lines).toContain('DTSTAMP:20261211T091500Z');
    expect(lines).toContain(`UID:${booked.id}@costumeai`);
  });

  it('starts on the day before in UTC when the call is before half past five in the morning', () => {
    expect(callIcs({ ...booked, time: '05:00' }, now).split('\r\n')).toContain('DTSTART:20261215T233000Z');
  });

  it('escapes a semicolon, a comma, a backslash and a newline in its text (RFC 5545 §3.3.11)', () => {
    const line = callIcs({ ...booked, mode: 'Phone; then video', topic: 'Something else, a\\b\nc' }, now)
      .split('\r\n').find((l) => l.startsWith('DESCRIPTION:'));
    expect(line).toBe('DESCRIPTION:Phone\\; then video · Something else\\, a\\\\b\\nc');
  });
});

describe('SCRIPT_STAGES', () => {
  it('names his six stages once each, by key', () => {
    expect(SCRIPT_STAGES.map((s) => s.key)).toEqual(['name', 'idea', 'chars', 'world', 'beats', 'tone']);
    for (const s of SCRIPT_STAGES) expect(s.asks.length).toBeGreaterThan(0);
  });
});
