/**
 * A HEADING A PERSON CORRECTED, ON EVERY SCREEN THAT NAMES A SCENE BY ITS
 * HEADING — not only Scene Studio.
 *
 * Each view's mapping is asked the same three questions:
 *   - a corrected scene shows the corrected value WITH the mark;
 *   - an uncorrected scene shows the script's value and NO mark;
 *   - a correction is on the scene that carries it and no other: two scenes
 *     under one heading are told apart by the scene, never by the heading.
 * (The orphan case — a correction whose scene a revision rewrote — is the
 * API's: it attaches to no scene, so no view here ever sees it. The API test
 * heading-correction-views.test.ts asserts that across every view.)
 *
 * Every fixture is invented: anonymised corpus names and placeholder headings.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FactWithMark, HeadingWithMark } from '../components/CorrectedMark';
import { wsHeadingText, wsPlaceText, type WsScene } from '../lib/budget-workspace';
import { placeOf as gridPlaceOf, placesOf } from '../lib/character-grid';
import { costumeSceneOptions } from '../lib/costume-scene';
import { changeWhy } from '../lib/costume-flow';
import { mapCentreView, mapDraft } from '../lib/design-mapping';
import { placeLabel, scriptTimeWords, shownIntExt, shownTime, type HeadingCorrection } from '../lib/heading-correction';
import { portalHeading, portalPlace } from '../lib/house-portal';
import { chipLine, placeShown, timeShown, type LsScene } from '../lib/look-studio';
import { callSheetCorrectable, type CallSheetScene } from '../lib/schedule';
import { barLabel, type SceneResearch, type SrScene } from '../lib/scene-research';
import { sceneLabel as tailorSceneLabel } from '../lib/tailors';
import type { CharacterAppearance } from '../lib/api';

/** A person moved scene 2 to the RADIO ROOM, by DAY. INT/EXT is the script's. */
const FIXED: HeadingCorrection = {
  seq: 4, createdAt: '2026-12-21T10:00:00.000Z',
  intExt: null,
  location: { script: 'WAR ROOM', corrected: 'RADIO ROOM - BACK', parts: ['RADIO ROOM', 'BACK'] },
  timeOfDay: { script: 'NIGHT', corrected: 'DAY' },
  heading: 'INT. RADIO ROOM - BACK - DAY',
  scriptHeading: 'INT. WAR ROOM - NIGHT',
};
const SLUG = 'INT. WAR ROOM - NIGHT';
const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('the one-line forms every label uses', () => {
  it('a place label: the corrected first segment, said corrected; the script\'s unmarked; null where none', () => {
    expect(placeLabel({ slug: SLUG, location: 'WAR ROOM', headingCorrection: FIXED })).toBe('RADIO ROOM (corrected)');
    expect(placeLabel({ slug: SLUG, location: 'WAR ROOM', headingCorrection: null })).toBe('WAR ROOM');
    expect(placeLabel({ slug: SLUG, location: 'WAR ROOM' }), 'an older payload with no field is not corrected').toBe('WAR ROOM');
    expect(placeLabel({ slug: '', location: null })).toBeNull();
  });

  it('FactWithMark draws the mark only beside a corrected value, with what the script says', () => {
    const corrected = html(createElement(FactWithMark, { shown: shownTime({ slug: SLUG, timeOfDay: 'NIGHT', headingCorrection: FIXED }), empty: '—' }));
    expect(corrected).toContain('DAY');
    expect(corrected).toContain('data-testid="corrected-mark"');
    expect(corrected).toContain('the script says NIGHT');
    const plain = html(createElement(FactWithMark, { shown: shownTime({ slug: SLUG, timeOfDay: 'NIGHT', headingCorrection: null }), empty: '—' }));
    expect(plain).toBe('NIGHT');
    expect(html(createElement(FactWithMark, { shown: shownIntExt({ slug: '', intExt: null }), empty: '—' }))).toBe('—');
  });

  it('two scenes under ONE heading: only the corrected one is drawn corrected', () => {
    const twins = [{ slug: SLUG, headingCorrection: null }, { slug: SLUG, headingCorrection: FIXED }];
    const drawn = twins.map((s) => html(createElement(HeadingWithMark, { scene: s, empty: '' })));
    expect(drawn[0]).toBe(SLUG);
    expect(drawn[1]).toContain('INT. RADIO ROOM - BACK - DAY');
    expect(drawn[1]).toContain('the script says INT. WAR ROOM - NIGHT');
  });
});

describe('call sheets', () => {
  const row = (over: Partial<CallSheetScene>): CallSheetScene => ({
    key: 'p:1', label: SLUG, resolved: true, displayNumber: null, slug: SLUG, intExt: 'INT', timeOfDay: 'NIGHT',
    eighths: 8, pageStart: 1, ...over,
  });
  it('a corrected time is shown corrected, with the script\'s words; INT/EXT nobody corrected is the script\'s', () => {
    const s = callSheetCorrectable(row({ headingCorrection: FIXED }));
    expect(shownTime(s)).toEqual({ value: 'DAY', corrected: true, script: 'NIGHT' });
    expect(shownIntExt(s)).toEqual({ value: 'INT', corrected: false, script: 'INT' });
  });
  it('a time the heading only carried is said to be carried, not put in the script\'s mouth', () => {
    const s = callSheetCorrectable(row({ headingCorrection: FIXED, timeOfDayRaw: 'CONTINUOUS', timeOfDayInherited: true }));
    expect(scriptTimeWords(s)).toBe('CONTINUOUS, read as NIGHT from the scene before');
  });
  it('a scene no longer in the draft has no slug and no correction, and reads as not corrected', () => {
    const s = callSheetCorrectable(row({ resolved: false, slug: null, intExt: null, timeOfDay: null }));
    expect(s.slug).toBe('');
    expect(shownTime(s).corrected).toBe(false);
  });
});

describe('a character\'s appearances and the costume field', () => {
  const appearance = (key: string, over: Partial<CharacterAppearance> = {}): CharacterAppearance => ({
    sceneId: `row-${key}`, sceneKey: key, scriptId: 's', index: 0, displayNumber: null, slug: SLUG,
    speaking: true, physicallyPresent: true, scriptNumbersScenes: false, ...over,
  });
  it('offers the corrected scene as corrected, and its twin under the same heading as the script prints it', () => {
    const options = costumeSceneOptions([appearance('p:1'), appearance('p:2', { index: 1, headingCorrection: FIXED })], null);
    expect(options.map((o) => [o.key, o.label])).toEqual([
      ['p:1', `#1 · ${SLUG}`],
      ['p:2', '#2 · INT. RADIO ROOM - BACK - DAY (corrected)'],
    ]);
  });
});

describe('the tailor\'s scene labels and the portals', () => {
  it('a tailor label names a corrected heading as corrected', () => {
    expect(tailorSceneLabel({ number: '12', numberIsPrinted: true, slug: SLUG, headingCorrection: FIXED }, true))
      .toBe('12 · INT. RADIO ROOM - BACK - DAY (corrected)');
    expect(tailorSceneLabel({ number: '12', numberIsPrinted: true, slug: SLUG }, true)).toBe(`12 · ${SLUG}`);
  });
  it('a portal scene reads its `heading` as the script\'s slug, and its place from the corrected heading', () => {
    expect(portalHeading({ heading: SLUG, headingCorrection: FIXED })).toEqual({ slug: SLUG, headingCorrection: FIXED });
    expect(portalPlace({ heading: SLUG, headingCorrection: FIXED })).toBe('RADIO ROOM - BACK - DAY (corrected)');
    expect(portalPlace({ heading: SLUG })).toBe('WAR ROOM - NIGHT');
  });
});

describe('the budget workspace', () => {
  const ws = (over: Partial<WsScene>): WsScene => ({ key: 'p:1', displayNumber: null, index: 0, slug: SLUG, location: 'WAR ROOM', ...over });
  it('a chart label and a money group name a corrected scene as corrected', () => {
    expect(wsHeadingText(ws({ headingCorrection: FIXED }))).toBe('INT. RADIO ROOM - BACK - DAY (corrected)');
    expect(wsPlaceText(ws({ headingCorrection: FIXED }))).toBe('RADIO ROOM (corrected)');
  });
  it('an uncorrected scene is grouped under the script\'s place, so a corrected one is never folded into it', () => {
    expect(wsHeadingText(ws({}))).toBe(SLUG);
    expect(wsPlaceText(ws({}))).toBe('WAR ROOM');
    expect(wsPlaceText(ws({ headingCorrection: FIXED }))).not.toBe(wsPlaceText(ws({})));
    expect(wsPlaceText(ws({ location: null, slug: '' }))).toBe('Location not read');
  });
});

describe('the Look studio', () => {
  const ls = (over: Partial<LsScene>): LsScene => ({
    key: 'p:1', number: null, position: 1, slug: SLUG, intExt: 'INT', location: 'WAR ROOM', timeOfDay: 'NIGHT',
    mood: null, brief: null, story: { happens: null, matters: null, light: null, emotion: null, intent: null },
    excerpt: [], excerptMore: 0, cast: [], ...over,
  });
  it('the place and time a person corrected, each with its mark; the script\'s otherwise', () => {
    expect(placeShown(ls({ headingCorrection: FIXED, locationParts: ['WAR ROOM'] }))).toEqual({ value: 'RADIO ROOM', parts: ['RADIO ROOM', 'BACK'], corrected: true, script: 'WAR ROOM' });
    expect(timeShown(ls({ headingCorrection: FIXED }))).toEqual({ value: 'Day', corrected: true, script: 'NIGHT' });
    expect(placeShown(ls({}))).toEqual({ value: 'WAR ROOM', corrected: false, script: 'WAR ROOM' });
    expect(timeShown(ls({}))).toEqual({ value: 'Night', corrected: false, script: 'Night' });
  });
  it('a scene chip, as text, says corrected for each corrected fact and nothing for an uncorrected scene', () => {
    expect(chipLine(ls({ headingCorrection: FIXED }))).toBe('RADIO ROOM (corrected; the script says WAR ROOM) · Day (corrected; the script says NIGHT)');
    expect(chipLine(ls({}))).toBe('WAR ROOM · Night');
  });
});

describe('Scene research and the design map', () => {
  const sr = (n: number, over: Partial<SrScene> = {}): SrScene => ({
    key: `p:${String(n).repeat(32)}`, label: `Sc ${n} · ${SLUG}`, slug: SLUG, intExt: 'INT', timeOfDay: 'NIGHT', eighths: 8,
    characters: [], looks: [], dialogueLines: 0, dialogueFromScript: 'silent', mood: null,
    input: {
      light: null, setColour: null, tension: null, action: null, dialogue: null, emotion: null, intent: null,
      focalCharacterId: null, drama: null, takeaway: null, pixarStage: null, statement: { who: null, what: null, why: null },
    },
    ...over,
  } as SrScene);

  it('a bar still finds a corrected scene\'s printed number in its corrected label', () => {
    expect(barLabel(sr(12, { label: 'Sc 12 · INT. RADIO ROOM - BACK - DAY (corrected)', headingCorrection: FIXED }))).toBe('12');
    expect(barLabel(sr(12))).toBe('12');
  });

  it('the map\'s Location ray and its centre name a corrected heading as corrected — and only that scene\'s', () => {
    const fixed = sr(2, { label: 'Sc 2 · INT. RADIO ROOM - BACK - DAY (corrected)', headingCorrection: FIXED });
    const twin = sr(1);
    const data = { characters: [], costumes: [], scenes: [twin, fixed], analysis: { scenes: {}, film: {} }, vocab: { emotions: [], intents: [], skinTones: [] } } as unknown as SceneResearch;
    const location = (key: string): string | undefined => mapDraft({ kind: 'scene', key }, data).find((r) => r.idea === 'Location')?.note;
    expect(location(fixed.key)).toBe('INT. RADIO ROOM - BACK - DAY (corrected)');
    expect(location(twin.key)).toBe(SLUG);
    expect(mapCentreView({ kind: 'scene', key: fixed.key }, data, fixed).sub).toBe('INT. RADIO ROOM - BACK - DAY (corrected)');
    expect(mapCentreView({ kind: 'scene', key: twin.key }, data, twin).sub).toBe(SLUG);
  });
});

describe('a character\'s places', () => {
  it('a corrected place is its own place, said corrected — never folded into the script\'s', () => {
    const script = { location: 'WAR ROOM', locationParts: ['WAR ROOM'] };
    expect(gridPlaceOf({ ...script, headingCorrection: FIXED })).toBe('RADIO ROOM › BACK (corrected)');
    expect(gridPlaceOf(script)).toBe('WAR ROOM');
    expect(placesOf([script, { ...script, headingCorrection: FIXED }, script])).toEqual(['WAR ROOM', 'RADIO ROOM › BACK (corrected)']);
  });
});

describe('a costume change\'s reason, beside a corrected time', () => {
  /* The time rule compared the SCRIPT's two times. Where the column above shows
     "DAY (corrected)", a bare "NIGHT → DAY" would read as the corrected value. */
  const change = { rule: 'costume.split.time_break.v1', movedFrom: 'DUSK', timeOfDay: 'NIGHT' };

  it('says the times are the script\'s where either scene was corrected', () => {
    const why = changeWhy({ ...change, timesCorrected: true });
    expect(why.short).toBe('DUSK → NIGHT in the script, assumed');
    expect(why.sentence).toBe('In the script, their last scene was DUSK; this one is NIGHT. A change is assumed, not described.');
  });

  it('reads as before where neither was', () => {
    const why = changeWhy({ ...change, timesCorrected: false });
    expect(why.short).toBe('DUSK → NIGHT, assumed');
    expect(why.sentence).toBe('Their last scene was DUSK; this one is NIGHT. A change is assumed, not described.');
  });
});
