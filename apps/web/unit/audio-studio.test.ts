import { describe, expect, it } from 'vitest';

import { SAMPLE_LINES, countMarks, findInLines, renameSpeaker, secondsAt, speakersOf, spoken } from '../lib/audio-studio';

const line = (id: string, text: string) => ({ id, at: '0:00', text });

describe('audio transcriptions: what the word rules read', () => {
  it('reads a speaker from the start of a line and never from a time', () => {
    expect(spoken('Meera: the fitting is fixed')).toEqual({ speaker: 'Meera', said: 'the fitting is fixed' });
    expect(spoken('10:30 is the call').speaker).toBeNull();
    expect(secondsAt('1:02:05')).toBe(3725);
    expect(secondsAt('soon')).toBeNull();
  });
  it('renames one speaker and leaves the others', () => {
    const next = renameSpeaker([line('a', 'A: hi'), line('b', 'B: yes')], 'A', 'Vesna');
    expect(next.map((l) => l.text)).toEqual(['Vesna: hi', 'B: yes']);
    expect(speakersOf(next)).toEqual(['Vesna', 'B']);
  });
  it('counts marks and answers only with lines that are there', () => {
    expect(countMarks([]).all).toBe(0);
    expect(countMarks(SAMPLE_LINES).speakers).toBe(3);
    const r = findInLines('what was the budget?', SAMPLE_LINES);
    expect(r.hits.length).toBeGreaterThan(0);
    expect(r.hits.every((h) => /budget|rupees|cost/i.test(h.text))).toBe(true);
    expect(findInLines('helicopter', SAMPLE_LINES).hits).toEqual([]);
  });
});
