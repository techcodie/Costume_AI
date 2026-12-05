/**
 * WRITTEN SCENES AND NOTES: WHAT A PERSON CAN TYPE NEVER BREAKS THE REQUEST.
 *
 * Pure: no database. The Fountain compiler is called with input nobody would
 * type on purpose — empty, whitespace, one enormous line, every script the
 * editor can hold, characters Postgres cannot store — and must answer with a
 * file and its problems, never a throw. The bodies the routes accept are
 * checked the same way: refused with a sentence, or taken, never half-read.
 * Script text is the corpus vocabulary only.
 */
import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';
import { parseScreenplay } from '@costume/screenplay-parser';

import { parsePatch } from '../src/routes/notes.js';
import { parseScene } from '../src/routes/written-scenes.js';
import { compileFountain, type WrittenElement, type WrittenScene } from '../src/written-scenes/fountain.js';

const el = (kind: WrittenElement['kind'], text: string, extension: string | null = null): WrittenElement => ({ id: randomUUID(), kind, text, extension });
const scene = (over: Partial<WrittenScene> = {}): WrittenScene =>
  ({ id: randomUUID(), intExt: 'INT', location: 'WAR ROOM', timeOfDay: 'NIGHT', elements: [], ...over });
const META = { title: 'Winter Letters', date: '2026-12-03' };

describe('the Fountain compiler never throws', () => {
  const odd: [string, WrittenScene[]][] = [
    ['no scenes', []],
    ['a scene with nothing in it', [scene()]],
    ['whitespace everywhere', [scene({ location: '   ', timeOfDay: '\t', elements: [el('action', ' \n \n '), el('dialogue', '   '), el('parenthetical', ' ')] })]],
    ['one line of a megabyte', [scene({ elements: [el('action', 'VESNA '.repeat(200_000))] })]],
    ['every kind with no neighbours', [scene({ elements: [el('parenthetical', 'quietly'), el('dialogue', 'Now.'), el('character', 'VESNA'), el('transition', 'cut to:')] })]],
    ['scripts without capitals, emoji, combining marks', [scene({ location: 'छत', elements: [el('character', 'वेस्ना'), el('dialogue', 'चलो 🎬 é')] })]],
    ['a lone surrogate and NUL', [scene({ elements: [el('action', 'VESNA \uD800 waits\u0000.'), el('character', '\uDC00'), el('dialogue', '\u0000')] })]],
    ['a heading of no letters', [scene({ location: '###', timeOfDay: '#1#' })]],
  ];
  for (const [what, scenes] of odd) {
    it(what, () => {
      const started = Date.now();
      const c = compileFountain(scenes, META);
      expect(typeof c.text).toBe('string');
      expect(c.text.startsWith('Title: Winter Letters\n')).toBe(true);
      expect(Array.isArray(c.problems)).toBe(true);
      expect(Date.now() - started).toBeLessThan(5000);
    });
  }

  it('says there is nothing to send for no scenes', () => {
    expect(compileFountain([], META).problems.map((p) => p.message)).toEqual(['There are no scenes to send.']);
  });
});

describe('what the parser would read as something else is a problem, not a quiet change', () => {
  it('a heading ending in #…# would become a printed scene number the production never gave', async () => {
    const numbered = scene({ location: 'WAR ROOM #5#', timeOfDay: null, elements: [el('action', 'VESNA waits.')] });
    const c = compileFountain([numbered], META);
    expect(c.problems.map((p) => p.message)).toEqual(['Scene 1: the heading ends in #…#, which the parser reads as a scene number. Remove the # marks.']);
    expect(c.problems[0]?.sceneId).toBe(numbered.id);
    // Why it is refused: the parser does read it as the scene's printed number.
    const r = await parseScreenplay(new TextEncoder().encode(c.text), { diagnostics: false });
    expect(r.scenes[0]?.displayNumber).toBe('5');
    // The same place without the marks is fine, and gives no number.
    const plainScene = compileFountain([scene({ location: 'WAR ROOM 5', timeOfDay: null, elements: [el('action', 'VESNA waits.')] })], META);
    expect(plainScene.problems).toEqual([]);
  });

  it('an empty parenthetical is named by its line', () => {
    const empty = el('parenthetical', '( )');
    const c = compileFountain([scene({ elements: [el('character', 'VESNA'), empty, el('dialogue', 'Now.')] })], META);
    expect(c.problems).toEqual([{ sceneId: expect.any(String), elementId: empty.id, message: 'Scene 1: a parenthetical is empty — write it, or remove it.' }]);
  });
});

describe('a written scene’s body', () => {
  const body = (over: Record<string, unknown> = {}) => ({
    intExt: 'INT', location: 'War room', timeOfDay: 'Night',
    elements: [{ id: randomUUID(), kind: 'action', text: 'VESNA studies the map.\n\tA clock reads NOVEMBER 3, 1991.', extension: null }],
    ...over,
  });

  it('takes a whole scene, newlines and tabs in an action line included', () => {
    const p = parseScene(body());
    expect(typeof p).toBe('object');
    if (typeof p === 'string') return;
    expect(p.elements[0]?.text).toBe('VESNA studies the map.\n\tA clock reads NOVEMBER 3, 1991.');
  });

  it('refuses NUL and other control characters with a sentence, before anything is written', () => {
    expect(parseScene(body({ elements: [{ id: randomUUID(), kind: 'action', text: 'VESNA\u0000 waits.', extension: null }] })))
      .toBe('Line 1 has a character in it that is not text (pasted from another program, perhaps). Remove it and save again.');
    expect(parseScene(body({ location: 'War\u0007room' }))).toBe('The place is one line of up to 120 characters.');
    expect(parseScene(body({ timeOfDay: 'Ni\u0000ght' }))).toBe('The time of day is one line of up to 40 characters.');
  });

  it('refuses a body that is not a scene', () => {
    expect(parseScene(null)).toBe('Send the scene as {intExt, location, timeOfDay, elements}.');
    expect(parseScene('INT. WAR ROOM')).toBe('Send the scene as {intExt, location, timeOfDay, elements}.');
    expect(parseScene(body({ heading: 'x' }))).toBe('unknown field: heading');
    expect(parseScene(body({ elements: Array.from({ length: 501 }, () => ({ id: randomUUID(), kind: 'action', text: 'x', extension: null })) })))
      .toBe('A scene holds up to 500 lines.');
  });
});

describe('a note’s body', () => {
  it('takes what a person types, kept as typed', () => {
    expect(parsePatch({ title: '  Fittings  ', body: 'VESNA: coat\n\tsecond fitting', pinned: true })).toEqual({
      ok: true, patch: { title: 'Fittings', body: 'VESNA: coat\n\tsecond fitting', pinned: true },
    });
    expect(parsePatch(undefined)).toEqual({ ok: true, patch: {} });
  });

  it('refuses a misspelt field rather than saving a note without it', () => {
    expect(parsePatch({ titel: 'Fittings' })).toEqual({ ok: false, error: 'unknown field: titel' });
  });

  it('refuses a body that is not an object', () => {
    for (const raw of [[], 'a note', 7]) expect(parsePatch(raw)).toEqual({ ok: false, error: 'Send the note as {title, body, projectId, pinned, shared, format, tags}.' });
  });

  it('refuses NUL in the body and a title that is not one line', () => {
    expect(parsePatch({ body: 'coat\u0000' })).toEqual({ ok: false, error: 'The note has a character in it that is not text (pasted from another program, perhaps). Remove it and save again.' });
    expect(parsePatch({ title: 'one\ntwo' })).toEqual({ ok: false, error: 'A title is one line of text.' });
    expect(parsePatch({ title: 'Fit\u0000tings' })).toEqual({ ok: false, error: 'A title is one line of text.' });
    expect(parsePatch({ title: 'x'.repeat(201) })).toEqual({ ok: false, error: 'A title is at most 200 characters.' });
  });
});
