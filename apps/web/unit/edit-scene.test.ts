/**
 * ✎ EDIT SCENE — the form's logic (lib/edit-scene.ts), the one way every screen
 * says a heading is corrected (lib/heading-correction.ts), and the frame, the
 * panel and the master sheet drawing the mark. No browser and no database:
 * tests/edit-scene.spec.ts is the run through the real page.
 *
 * Every fixture is invented: anonymised corpus names and placeholder headings.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Scene, SceneCharacter } from '../lib/api';
import {
  INT_EXT_CHOICES, TIME_CHOICES, editScenePayload, initialValues, isUnchanged, placesIn, restorePayload,
  saveHeadingCorrection, scriptValues, storyDayAt, validateEditScene, type EditSceneScript,
} from '../lib/edit-scene';
import {
  anyCorrected, headingLabel, scriptTimeWords, shownHeading, shownIntExt, shownLocation, shownTime,
  withCorrectedText, type HeadingCorrection,
} from '../lib/heading-correction';
import {
  bandName, chipCorrection, frameChip, frameLabel, missingRefs, operationName, printLegend, sceneMatches,
} from '../lib/scene-frame';
import { SceneCard } from '../components/SceneCard';
import { ScenePanel } from '../components/ScenePanel';
import { EditSceneForm } from '../components/EditSceneForm';
import { BreakdownTable, type SheetScene } from '../components/breakdown/BreakdownSheet';

const person = (cue: string): SceneCharacter => ({
  cue, speaking: true, physicallyPresent: true, extensions: [], jointCues: [],
});

function scene(over: Partial<Scene> = {}): Scene {
  return {
    id: 'scene-a', scriptId: 'script-a', index: 2, displayNumber: '3',
    slug: 'INT. KITCHEN - NIGHT', intExt: 'INT', location: 'KITCHEN', locationParts: ['KITCHEN'],
    timeOfDay: 'NIGHT', timeOfDayRaw: 'NIGHT', timeOfDayInherited: false,
    pageStart: 2, pageEnd: 2, printedPageStart: null, printedPageEnd: null,
    eighths: 11, eighthsSource: 'measured', omitted: false, sceneKind: 'standard', intercutWith: [],
    revisionMarked: false, boundaryRuleId: 'slug.intext.v1',
    characters: [person('VESNA')],
    body: 'VESNA\nSit down.',
    bodyElements: [{ type: 'character', text: 'VESNA' }, { type: 'dialogue', text: 'Sit down.' }],
    moodTag: null, moodLabel: null, metadata: null,
    fingerprint: '0'.repeat(32), slugFingerprint: '1'.repeat(32), slugOccurrence: 0,
    origin: 'parsed', addedBySeq: null, approvedAt: null, isMerged: false, mergedFrom: null,
    mergedBySeq: null, pageContiguous: null, metadataInvalidated: false,
    ...over,
  };
}

/** A person moved the scene to the RADIO ROOM, by DAY. INT/EXT is the script's. */
const FIXED: HeadingCorrection = {
  seq: 7, createdAt: '2026-12-20T10:00:00.000Z',
  intExt: null,
  location: { script: 'KITCHEN', corrected: 'RADIO ROOM - BACK', parts: ['RADIO ROOM', 'BACK'] },
  timeOfDay: { script: 'NIGHT', corrected: 'DAY' },
  heading: 'INT. RADIO ROOM - BACK - DAY',
  scriptHeading: 'INT. KITCHEN - NIGHT',
};

const corrected = (over: Partial<Scene> = {}): Scene => scene({ headingCorrection: FIXED, ...over });

describe('what a screen shows: the correction where there is one, the script where there is not', () => {
  it('an uncorrected scene shows the script and is not marked', () => {
    const s = scene();
    expect(shownHeading(s)).toEqual({ value: 'INT. KITCHEN - NIGHT', corrected: false, script: 'INT. KITCHEN - NIGHT' });
    expect(shownLocation(s)).toEqual({ value: 'KITCHEN', parts: ['KITCHEN'], corrected: false, script: 'KITCHEN' });
    expect(shownTime(s).corrected).toBe(false);
    expect(headingLabel(s)).toBe('INT. KITCHEN - NIGHT');
    expect(withCorrectedText(shownHeading(s))).toBe('INT. KITCHEN - NIGHT');
    // A payload from before corrections existed has no key at all: read as not corrected.
    const { headingCorrection: _none, ...older } = s;
    expect(shownHeading(older).corrected).toBe(false);
  });

  it('a corrected scene shows the correction, marked, with the script\'s words kept', () => {
    const s = corrected();
    expect(shownHeading(s)).toEqual({ value: 'INT. RADIO ROOM - BACK - DAY', corrected: true, script: 'INT. KITCHEN - NIGHT' });
    // `location` everywhere means the FIRST segment; the parts are kept for the screens that show them.
    expect(shownLocation(s)).toEqual({ value: 'RADIO ROOM', parts: ['RADIO ROOM', 'BACK'], corrected: true, script: 'KITCHEN' });
    expect(shownTime(s)).toEqual({ value: 'DAY', corrected: true, script: 'NIGHT' });
    // INT/EXT was not corrected, so it is the script's and unmarked.
    expect(shownIntExt(s)).toEqual({ value: 'INT', corrected: false, script: 'INT' });
    expect(headingLabel(s)).toBe('INT. RADIO ROOM - BACK - DAY (corrected)');
    expect(withCorrectedText(shownHeading(s)))
      .toBe('INT. RADIO ROOM - BACK - DAY (corrected; the script says INT. KITCHEN - NIGHT)');
    expect(anyCorrected([scene(), s])).toBe(true);
    expect(anyCorrected([scene()])).toBe(false);
  });

  it('never says the script printed a time it only carried from the scene before', () => {
    const carried = corrected({ timeOfDayRaw: 'CONTINUOUS', timeOfDayInherited: true });
    expect(scriptTimeWords(carried)).toBe('CONTINUOUS, read as NIGHT from the scene before');
    expect(scriptTimeWords(corrected())).toBe('NIGHT');
    expect(scriptTimeWords(scene())).toBeNull();
  });
});

describe('the frame and the panel say the same thing', () => {
  it('the chip states the corrected time, never as carried, and says what the script\'s chip said', () => {
    const carried = corrected({ timeOfDayRaw: 'CONTINUOUS', timeOfDayInherited: true });
    expect(frameChip(carried)).toEqual({ day: null, intExt: 'INT', time: 'DAY', inherited: false });
    expect(chipCorrection(carried)).toEqual({ script: 'INT · CONTINUOUS, read as NIGHT from the scene before' });
    expect(chipCorrection(scene())).toBeNull();
  });

  it('the band\'s accessible name carries the mark the caption draws', () => {
    const name = bandName(corrected(), frameLabel(corrected(), true));
    expect(name).toContain('scene 3: INT. RADIO ROOM - BACK - DAY');
    expect(name).toContain('heading corrected by hand, the script says INT. KITCHEN - NIGHT');
    expect(bandName(scene(), frameLabel(scene(), true))).not.toContain('corrected');
  });

  it('find matches the corrected heading and still the script\'s', () => {
    expect(sceneMatches(corrected(), 'radio room', true)).toBe(true);
    expect(sceneMatches(corrected(), 'kitchen', true)).toBe(true);
    expect(sceneMatches(scene(), 'radio room', true)).toBe(false);
  });

  it('the printed key explains the mark only where one is drawn', () => {
    const has = (scenes: Scene[]): boolean => printLegend(scenes, true).some((m) => m.mark === '✎ corrected');
    expect(has([scene(), corrected({ id: 'scene-b' })])).toBe(true);
    expect(has([scene()])).toBe(false);
  });

  it('an undo that cannot find its scene names it as the heading correction', () => {
    const body = { kind: 'correct_heading', sceneId: 'scene-gone' };
    expect(missingRefs(body, [scene()])).toEqual(['scene-gone']);
    expect(operationName(body, [scene()], true)).toMatch(/^the heading correction on /);
  });

  it('a frame draws the corrected heading with its mark; an uncorrected frame has no mark', () => {
    const html = renderToStaticMarkup(createElement(SceneCard, { scene: corrected(), selected: false, onSelect: () => {}, showNumbers: true }));
    expect(html).toContain('INT. RADIO ROOM - BACK - DAY');
    expect(html).toContain('data-testid="scene-slug-corrected"');
    expect(html).toContain('the script says INT. KITCHEN - NIGHT');
    expect(html).toContain('data-testid="frame-chip-corrected"');
    // The tone follows the time the frame states.
    expect(html).toContain('data-tone="day"');
    // The heading's tooltip is a second rendering of it, and says the same.
    expect(html).toContain('title="INT. RADIO ROOM - BACK - DAY (corrected; the script says INT. KITCHEN - NIGHT)"');
    const plain = renderToStaticMarkup(createElement(SceneCard, { scene: scene(), selected: false, onSelect: () => {}, showNumbers: true }));
    expect(plain).toContain('data-corrected="false"');
    expect(plain).not.toContain('-corrected"');
    expect(plain).not.toContain('the script says');
  });

  it('the panel marks each corrected fact and leaves the script\'s own unmarked', () => {
    const html = renderToStaticMarkup(createElement(ScenePanel, { scene: corrected(), previous: null, hasSceneNumbers: true }));
    expect(html).toContain('data-testid="panel-slug-corrected"');
    expect(html).toContain('data-testid="panel-location-corrected"');
    expect(html).toContain('data-testid="panel-time-corrected"');
    expect(html).not.toContain('data-testid="panel-int-ext-corrected"');
    // "Heading, as read" stays what the parser read.
    expect(html).toMatch(/Heading, as read<\/dt><dd>INT\. KITCHEN - NIGHT</);
    const plain = renderToStaticMarkup(createElement(ScenePanel, { scene: scene(), previous: null, hasSceneNumbers: true }));
    expect(plain).not.toContain('-corrected"');
  });
});

describe('the master sheet prints the correction with the script\'s words beside it', () => {
  const row = (over: Partial<SheetScene> = {}): SheetScene => ({
    key: `p:${'0'.repeat(32)}`, identifier: '3', identifierFrom: 'printed',
    slug: 'INT. KITCHEN - NIGHT', intExt: 'INT', location: 'KITCHEN',
    timeOfDayRaw: 'NIGHT', timeOfDay: 'NIGHT', timeOfDayInherited: false,
    printedPageStart: null, pageStart: 2, pageFrom: 'physical', eighths: 8, eighthsSource: 'measured',
    omitted: false, storyDay: null, cast: [], costumes: [], brief: null, analysed: false, elements: [],
    ...over,
  });
  const table = (scenes: SheetScene[]): string => renderToStaticMarkup(createElement(BreakdownTable, {
    data: { scenes, elementCategories: [], scenesNotAnalysed: 0, unresolvableSpanKeys: 0 }, sceneSheetFor: null,
  }));

  it('marks the place and the time, and leaves INT/EXT unmarked', () => {
    const html = table([row({ headingCorrection: FIXED })]);
    expect(html).toContain('RADIO ROOM');
    expect(html).toContain('data-testid="bd-location-corrected"');
    expect(html).toContain('data-testid="bd-time-corrected"');
    expect(html).not.toContain('bd-int-ext-corrected');
    expect(html).toContain('the script says KITCHEN');
    expect(html).toContain('the script says NIGHT');
  });

  it('a version frozen before corrections existed prints as it always did', () => {
    const html = table([row()]);
    expect(html).not.toContain('corrected');
    expect(html).toContain('KITCHEN');
  });
});

describe('the form\'s checks: the server\'s refusals, in the server\'s words, before a round trip', () => {
  const script: EditSceneScript = { intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' };
  const ok = { intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY' };

  it('passes a real correction', () => {
    expect(validateEditScene(ok, script)).toBeNull();
  });

  it.each([
    [{ ...ok, intExt: '' }, 'intExt', 'The script says INT. Choose INT, EXT, INT/EXT or EST; it cannot be left empty.'],
    [{ ...ok, intExt: 'INSIDE' }, 'intExt', 'Inside / outside must be INT, EXT, INT/EXT or EST.'],
    [{ ...ok, location: '   ' }, 'location', 'Type the location, or cancel to keep what the script says.'],
    [{ ...ok, location: 'R'.repeat(121) }, 'location', 'A location is at most 120 characters; this one is 121.'],
    [{ ...ok, location: 'INT. RADIO ROOM' }, 'location', 'The location starts with INT or EXT. Choose that in Inside / outside and type only the place.'],
    [{ ...ok, location: 'RADIO ROOM - NIGHT' }, 'location', 'The location ends with a time of day (NIGHT). Choose the time in Time of day and type only the place.'],
    [{ ...ok, timeOfDay: '' }, 'timeOfDay', 'The script says NIGHT. Choose a time of day; it cannot be left empty.'],
  ])('refuses %j', (values, field, message) => {
    expect(validateEditScene(values, script)).toEqual({ field, message });
  });

  it('lets a box stay empty where the script says nothing there', () => {
    expect(validateEditScene({ intExt: '', location: 'RADIO ROOM', timeOfDay: '' }, { intExt: null, location: null, timeOfDay: null })).toBeNull();
  });

  it('a place that merely contains a time word is a place', () => {
    expect(validateEditScene({ ...ok, location: 'EVENING STAR DINER' }, script)).toBeNull();
    expect(validateEditScene({ ...ok, location: 'INTERVIEW ROOM' }, script)).toBeNull();
  });

  it('offers only the values the parser can read', () => {
    expect([...INT_EXT_CHOICES]).toEqual(['INT', 'EXT', 'INT/EXT', 'EST']);
    expect(TIME_CHOICES).not.toContain('CONTINUOUS');
    expect(TIME_CHOICES).not.toContain('LATER');
  });
});

describe('what the form starts with, and what it sends', () => {
  it('starts from what the scene shows now, and knows what the script says', () => {
    expect(initialValues(scene())).toEqual({ intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' });
    expect(initialValues(corrected())).toEqual({ intExt: 'INT', location: 'RADIO ROOM - BACK', timeOfDay: 'DAY' });
    expect(scriptValues(corrected())).toEqual({ intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' });
  });

  it('a change in case or spacing alone is no change', () => {
    const shown = { intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY' };
    expect(isUnchanged({ intExt: 'int', location: '  radio   room ', timeOfDay: 'day' }, shown)).toBe(true);
    expect(isUnchanged({ ...shown, location: 'RADIO ROOMS' }, shown)).toBe(false);
  });

  it('sends the whole heading, tidied, against the scene id; restoring sends the script\'s own', () => {
    expect(editScenePayload('scene-a', { intExt: 'EXT', location: '  radio   room ', timeOfDay: '' }))
      .toEqual({ kind: 'correct_heading', sceneId: 'scene-a', intExt: 'EXT', location: 'radio room', timeOfDay: null });
    expect(restorePayload('scene-a', { intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' }))
      .toEqual({ kind: 'correct_heading', sceneId: 'scene-a', intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' });
  });

  it('finds the story day by its range, never by counting', () => {
    const days = [
      { index: 1, startsAtScene: 0, endsAtScene: 3 },
      { index: 2, startsAtScene: 4, endsAtScene: 9 },
    ];
    expect(storyDayAt(days, 0)).toBe(1);
    expect(storyDayAt(days, 4)).toBe(2);
    expect(storyDayAt(days, 12)).toBeNull();
    expect(storyDayAt(days, -1)).toBeNull();
  });

  it('offers each place once, as the page shows it, leaving out scenes added by hand', () => {
    const places = placesIn([
      scene({ id: 'a' }),
      scene({ id: 'b', location: 'HALLWAY', locationParts: ['HALLWAY'] }),
      scene({ id: 'c' }),
      corrected({ id: 'd' }),
      scene({ id: 'e', origin: 'added', location: 'TYPED BY HAND', locationParts: ['TYPED BY HAND'] }),
    ]);
    expect(places).toEqual(['KITCHEN', 'HALLWAY', 'RADIO ROOM - BACK']);
  });
});

describe('saving', () => {
  const payload = editScenePayload('scene-a', { intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY' });
  const reply = (status: number, body: unknown): typeof fetch => async () => new Response(JSON.stringify(body), { status });

  it('posts the correction to the script\'s operations', async () => {
    const seen: { url: string; body: unknown }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      seen.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ seq: 9 }), { status: 201 });
    };
    expect(await saveHeadingCorrection('script-a', payload, fetcher)).toEqual({ ok: true, out: { seq: 9 } });
    expect(seen).toEqual([{ url: '/api/scripts/script-a/operations', body: payload }]);
  });

  it('a refusal comes back in the server\'s words, against the box it is about', async () => {
    const message = 'The location ends with a time of day (DAY). Choose the time in Time of day and type only the place.';
    expect(await saveHeadingCorrection('script-a', payload, reply(400, { error: 'invalid_heading', field: 'location', message })))
      .toEqual({ ok: false, field: 'location', message });
    expect(await saveHeadingCorrection('script-a', payload, reply(409, { error: 'nothing_changed', message: 'Nothing was changed.' })))
      .toEqual({ ok: false, field: null, message: 'Nothing was changed.' });
    expect(await saveHeadingCorrection('script-a', payload, reply(502, 'not json either')))
      .toEqual({ ok: false, field: null, message: 'The correction was refused (502).' });
  });

  it('a request that never arrives says it was not saved', async () => {
    const fetcher: typeof fetch = async () => { throw new Error('network down'); };
    expect(await saveHeadingCorrection('script-a', payload, fetcher))
      .toEqual({ ok: false, field: null, message: 'The correction was not saved: network down' });
  });
});

describe('the form, rendered', () => {
  const form = (isCorrected: boolean): string => renderToStaticMarkup(createElement(EditSceneForm, {
    scriptId: 'script-a', sceneId: 'scene-a', sceneKey: `p:${'0'.repeat(32)}`, label: '#3',
    current: { intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY' },
    script: { intExt: 'INT', location: 'KITCHEN', timeOfDay: 'NIGHT' },
    corrected: isCorrected, storyDay: 2, locations: ['KITCHEN', 'HALLWAY'],
    onSaved: () => {}, onCancel: () => {},
  }));

  it('fills the boxes, says what the script says under each, and keys the form by the scene key', () => {
    const html = form(false);
    expect(html).toContain('Edit scene #3');
    expect(html).toContain(`data-scene-key="p:${'0'.repeat(32)}"`);
    expect(html).toMatch(/data-testid="edit-scene-location"[^>]*value="RADIO ROOM"/);
    expect(html).toContain('Script: KITCHEN');
    expect(html).toContain('Script: NIGHT');
    expect(html).toContain('Day 2');
    expect(html).not.toContain('edit-scene-restore');
  });

  it('offers the script\'s heading back only once a correction exists', () => {
    expect(form(true)).toContain('data-testid="edit-scene-restore"');
  });
});
