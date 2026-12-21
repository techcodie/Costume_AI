import { describe, expect, it } from 'vitest';

import {
  captionFor, changedPointsLine, CHOSEN_BY_THE_SERVICE, clickSummary, DEFAULT_PER_CLICK, failureOf, FRAMINGS, framingsFor, helpLine,
  isChanged, isSample, keptTotalOf, kindBadge,
  madeLine, madeOn, MAX_PER_CLICK, mergePictures, NO_ANSWER, notesSummary, perClickLabel, pictureNote, pointEdits, pointLabel, pointProblem,
  progressSentence, promptSummary, SAMPLE_NOTE, serviceLine, shownTotal, tidyPoint,
  type GeneratedPicture,
} from '../lib/board-generations';

const picture = (over: Partial<GeneratedPicture>): GeneratedPicture => ({
  generationId: 'g-1', fileId: 'f-1', model: 'gpt-image-2', modelLabel: 'OpenAI gpt-image-2', framing: 'whole', framingLabel: 'whole costume',
  prompt: 'A real photograph…', createdAt: '2026-12-19T03:30:00.000Z', notesUsed: 4, notesOmitted: 0, notesRepeated: 0, costUsd: 0.0064, ...over,
});

describe('a click', () => {
  it('makes 1 to 4 pictures, 2 unless chosen otherwise, in the framings\' order', () => {
    expect(DEFAULT_PER_CLICK).toBe(2);
    expect(MAX_PER_CLICK).toBe(4);
    expect(framingsFor(2)).toEqual(['whole', 'detail']);
    expect(framingsFor(4)).toEqual([...FRAMINGS]);
    expect(framingsFor(0)).toEqual(['whole']);
    expect(framingsFor(9)).toEqual([...FRAMINGS]);
    expect(framingsFor(Number.NaN)).toEqual(['whole', 'detail']);
    expect(perClickLabel(2)).toBe('2 pictures per click');
    expect(perClickLabel(1)).toBe('1 picture per click');
    expect(progressSentence(1, 2)).toBe('Generating 1 of 2…');
  });

  it('says how many were kept of how many asked, and why it stopped', () => {
    expect(clickSummary(2, 2, null)).toBe('2 of 2 pictures made');
    expect(clickSummary(1, 2, { kind: 'failed', message: 'The image service turned down the platform’s account (HTTP 403), so no picture was kept. Trying again will not help: the platform team has to fix this.' }))
      .toBe('1 of 2 pictures made. Then: The image service turned down the platform’s account (HTTP 403), so no picture was kept. Trying again will not help: the platform team has to fix this.');
    expect(clickSummary(0, 2, { kind: 'off', feature: 'aiBoardImages' })).toBe('This is turned off for now.');
  });
});

describe('a refusal, as a sentence', () => {
  it('a switch that is off is named, so the screen shows the switch sentence', () => {
    expect(failureOf(503, { error: 'This is turned off…', feature: 'aiBoardImages' })).toEqual({ kind: 'off', feature: 'aiBoardImages' });
    expect(failureOf(503, { error: 'This is turned off…', feature: 'aiImages' })).toEqual({ kind: 'off', feature: 'aiImages' });
  });

  it('no image service set up says the API\'s sentence and never the platform\'s reason, even if a server sends one', () => {
    expect(failureOf(503, { error: 'image_provider_unavailable', message: 'Image generation is not set up for this studio yet, so no picture can be generated.' }))
      .toEqual({ kind: 'not_set_up', message: 'Image generation is not set up for this studio yet, so no picture can be generated.' });
    // The service's own words name the platform's variables and its account: they are not a studio's to read.
    const platforms = 'The image service refused the key (HTTP 401): check IMAGE_API_KEY, or OPENAI_API_KEY when IMAGE_API_KEY is not set. It said: sk-****9z9z';
    const shown = failureOf(503, { error: 'image_provider_unavailable', message: 'Not set up.', reason: platforms });
    expect(shown).toEqual({ kind: 'not_set_up', message: 'Not set up.' });
    expect(clickSummary(0, 2, shown)).toBe('Not set up.');
  });

  it('a failure keeps the API\'s sentence, and a body with none still says what happened', () => {
    expect(failureOf(502, { error: 'image_provider_failed', message: 'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.' }))
      .toEqual({ kind: 'failed', message: 'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.' });
    expect(failureOf(400, null)).toEqual({ kind: 'failed', message: 'The picture could not be made (the server answered 400).' });
    expect(failureOf(409, {}).kind).toBe('failed');
    expect(failureOf(403, {})).toEqual({ kind: 'failed', message: 'Only the studio’s team can generate pictures here.' });
    expect(failureOf(400, { error: 'nothing_to_draw', message: 'Write a note first.' })).toEqual({ kind: 'failed', message: 'Write a note first.' });
  });

  it('a lost answer says the picture may have been made, never that the request did not arrive', () => {
    expect(NO_ANSWER).not.toMatch(/did not reach|nothing was (drawn|made|kept)/i);
    expect(NO_ANSWER).toContain('not known');
    expect(clickSummary(1, 2, { kind: 'unknown', message: NO_ANSWER })).toBe(`1 of 2 pictures made. Then: ${NO_ANSWER}`);
  });

  it('a gateway\'s 5xx with none of the API\'s words is not known, not "could not be made"', () => {
    // nginx giving up on a slow picture, or the web app failing to reach the API: the API may still have kept it.
    expect(failureOf(504, {})).toEqual({ kind: 'unknown', message: NO_ANSWER });
    expect(failureOf(500, null)).toEqual({ kind: 'unknown', message: NO_ANSWER });
    expect(failureOf(502, { message: '  ', error: 42 })).toEqual({ kind: 'unknown', message: NO_ANSWER });
    // The API's own 5xx says what happened, and that is what is shown.
    expect(failureOf(502, { error: 'image_provider_failed', message: 'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.' }))
      .toEqual({ kind: 'failed', message: 'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.' });
  });

  it('a 409 is "busy" only when the API says busy: an archived production keeps its own sentence', () => {
    const archived = 'This production is archived — restore it to change it.';
    expect(failureOf(409, { error: archived })).toEqual({ kind: 'failed', message: archived });
    expect(failureOf(409, { error: 'generation_in_progress' }))
      .toEqual({ kind: 'failed', message: 'A picture for this board is already being drawn. Try again when it finishes.' });
    expect(failureOf(409, { error: 'generation_in_progress', message: 'Busy, try again.' })).toEqual({ kind: 'failed', message: 'Busy, try again.' });
    expect(failureOf(409, {})).toEqual({ kind: 'failed', message: 'The picture could not be made (the server answered 409).' });
  });
});

describe('a picture\'s label', () => {
  it('says AI-generated and what made it, when and how it is framed — and the alt text is the same words', () => {
    const p = picture({});
    expect(kindBadge(p)).toBe('AI-generated');
    expect(madeOn(p.createdAt)).toBe('19 Dec 2026');
    expect(madeLine(p)).toBe('made by OpenAI gpt-image-2 · 19 Dec 2026 · whole costume');
    expect(captionFor(p)).toBe('AI-generated · made by OpenAI gpt-image-2 · 19 Dec 2026 · whole costume');
    // The screen renders the badge, ' · ', then the line: the same string the alt text carries.
    expect(`${kindBadge(p)} · ${madeLine(p)}`).toBe(captionFor(p));
  });

  it('a picture from the fake is a sample, and says no model ran', () => {
    const p = picture({ model: 'fake-image', modelLabel: 'the FAKE image provider (no model ran)' });
    expect(isSample(p)).toBe(true);
    expect(kindBadge(p)).toBe('Sample picture');
    expect(captionFor(p)).toContain('no model ran');
    expect(captionFor(p)).not.toContain('AI-generated');
  });

  it('the day is India\'s: a picture made at 23:30 UTC is the next day there', () => {
    expect(madeOn('2026-12-18T23:30:00.000Z')).toBe('19 Dec 2026');
    expect(madeOn('not a date')).toBe('');
  });

  it('a model\'s picture says the service chose what the notes did not; a sample says nothing was chosen', () => {
    expect(pictureNote(picture({ model: 'gpt-image-2' }))).toBe(CHOSEN_BY_THE_SERVICE);
    expect(pictureNote(picture({ model: 'fake-image' }))).toBe(SAMPLE_NOTE);
    expect(SAMPLE_NOTE).not.toContain('chosen by the image service');
    expect(helpLine(true)).toContain('sample');
    expect(helpLine(true)).not.toMatch(/asks the image service/);
    expect(helpLine(false)).toBe('Each click asks the image service for photographs, not graphics.');
  });

  it('under the prompt: who draws, a sample server said as one, and no service said in the API\'s words', () => {
    const service = { ready: true, fake: false, model: 'gpt-image-2', label: 'OpenAI gpt-image-2', message: null };
    expect(serviceLine(service)).toBe('Pictures are drawn by OpenAI gpt-image-2.');
    expect(serviceLine({ ...service, fake: true, model: 'fake-image', label: 'Sample pictures — no model runs' }))
      .toBe('No model runs here: each picture is a labelled sample.');
    expect(serviceLine({ ready: false, fake: false, model: null, label: null, message: 'Not set up here.' })).toBe('Not set up here.');
  });

  it('says what the service chose, and what the picture was built from, with counts from the API', () => {
    expect(CHOSEN_BY_THE_SERVICE).toContain('chosen by the image service');
    expect(notesSummary(picture({}))).toBe('From 4 notes');
    expect(notesSummary(picture({ notesUsed: 1, notesOmitted: 2, notesRepeated: 1 }))).toBe('From 1 note · 2 left out (too long to send) · 1 repeated, sent once');
    expect(promptSummary({ lines: [1, 2, 3], omitted: 1, repeated: 0 }))
      .toBe('Built from your notes — no model wrote these points · 3 notes used · 1 left out (too long to send)');
    // How many points a person changed, said under the picture; none says nothing, and an older answer has no count.
    expect(notesSummary(picture({ pointsChanged: 1 }))).toBe('From 4 notes · 1 changed by hand');
    expect(notesSummary(picture({ pointsChanged: 0 }))).toBe('From 4 notes');
    expect(notesSummary(picture({ notesUsed: 60, pointsChanged: 3, notesOmitted: 2 }))).toBe('From 60 notes · 3 changed by hand · 2 left out (too long to send)');
  });
});

describe('points a person may change (sir, 20 December)', () => {
  const lines = [
    { key: 'note:a1', suggested: 'For the wedding night' },
    { key: 'pin:p1', suggested: 'Sleeve: Add a cuff with three buttons' },
    { key: 'change:a2', suggested: 'Higher collar' },
  ];

  it('labels each point by where its words came from — never as a model\'s', () => {
    expect(pointLabel({ source: 'note' })).toBe('From a note');
    expect(pointLabel({ source: 'change' })).toBe('From a “what needs to change” note');
    expect(pointLabel({ source: 'pin' })).toBe('From a pin');
    for (const source of ['note', 'change', 'pin'] as const) expect(pointLabel({ source })).not.toMatch(/\bAI\b|model/i);
  });

  it('a draft that only adds spaces is not a change; an untouched point is not one either', () => {
    expect(tidyPoint('  Higher \n  collar ')).toBe('Higher collar');
    expect(isChanged('Higher collar', undefined)).toBe(false);
    expect(isChanged('Higher collar', ' Higher   collar ')).toBe(false);
    expect(isChanged('Higher collar', 'Mandarin collar')).toBe(true);
  });

  it('sends only the changed points, by key, tidied, in the order the points are listed', () => {
    const drafts = { 'change:a2': '  Mandarin   collar ', 'note:a1': 'For the wedding night', 'pin:p1': 'Sleeve: a cuff with five buttons' };
    expect(pointEdits(lines, drafts)).toEqual([
      { key: 'pin:p1', text: 'Sleeve: a cuff with five buttons' },
      { key: 'change:a2', text: 'Mandarin collar' },
    ]);
    expect(pointEdits(lines, {})).toEqual([]);
    // A draft for a point the board no longer has is not sent.
    expect(pointEdits(lines, { 'note:gone': 'old words' })).toEqual([]);
  });

  it('says what is wrong with a point before it is sent: empty, or how far past the limit', () => {
    expect(pointProblem(undefined, 500)).toBeNull();
    expect(pointProblem('Mandarin collar', 500)).toBeNull();
    expect(pointProblem(' \n ', 500)).toBe('This point is empty. Write what you want, or press “Back to suggested”.');
    expect(pointProblem('x'.repeat(500), 500)).toBeNull();
    expect(pointProblem('x'.repeat(1_612), 500)).toBe('Too long by 1,112 characters (a point holds 500).');
  });

  it('beside the button, how many changed points the click uses', () => {
    expect(changedPointsLine(1)).toBe('Uses the 1 point you changed.');
    expect(changedPointsLine(3)).toBe('Uses the 3 points you changed.');
  });
});

describe('the pictures shown, by identity', () => {
  it('this click\'s first, then the board\'s, each once by its generation id', () => {
    const a = picture({ generationId: 'a' });
    const b = picture({ generationId: 'b' });
    const c = picture({ generationId: 'c' });
    expect(mergePictures([c], [c, b, a]).map((p) => p.generationId)).toEqual(['c', 'b', 'a']);
    expect(mergePictures([c, b], [a]).map((p) => p.generationId)).toEqual(['c', 'b', 'a']);
  });

  it('the count is the server\'s, plus only the new pictures its list has not caught up with', () => {
    const listed = [picture({ generationId: 'a' })];
    expect(shownTotal(20, [], listed)).toBe(20);
    expect(shownTotal(20, [picture({ generationId: 'n1' }), picture({ generationId: 'n2' })], listed, 22)).toBe(22);
    expect(shownTotal(21, [picture({ generationId: 'a' })], listed)).toBe(21);
  });

  it('a visit\'s pictures that have dropped off the list\'s newest 12 are not counted twice', () => {
    // Seven clicks of two on an empty board: fourteen pictures, all made in this visit, newest first.
    const fresh = Array.from({ length: 14 }, (_, i) => picture({ generationId: `n${14 - i}` }));
    // The list, re-read after the seventh click, carries the newest 12 and counts all 14.
    const newest12 = fresh.slice(0, 12);
    expect(mergePictures(fresh, newest12)).toHaveLength(14);
    expect(shownTotal(14, fresh, newest12)).toBe(14);
    expect(shownTotal(14, fresh, newest12, 14)).toBe(14);
  });

  it('the newest count wins, whichever answer arrived last; and never fewer than the pictures on screen', () => {
    const fresh = [picture({ generationId: 'n2' }), picture({ generationId: 'n1' })];
    const listed = [picture({ generationId: 'a' })];
    // The picture's own answer counted 14; a list read before it was kept still says 12.
    expect(shownTotal(12, fresh, listed, 14)).toBe(14);
    // Somebody else drew three since: the list read after counts 17.
    expect(shownTotal(17, fresh, listed, 14)).toBe(17);
    // An answer with no count, on a board the list has not yet counted: the pictures on screen are there.
    expect(shownTotal(0, fresh, [], null)).toBe(2);
  });

  it('the count in a kept picture\'s answer is read only when it is a whole number', () => {
    expect(keptTotalOf({ generation: {}, generatedTotal: 14 })).toBe(14);
    expect(keptTotalOf({ generatedTotal: 0 })).toBe(0);
    for (const body of [{}, null, 'x', { generatedTotal: '14' }, { generatedTotal: -1 }, { generatedTotal: 1.5 }, { generatedTotal: Number.NaN }]) {
      expect(keptTotalOf(body)).toBeNull();
    }
  });
});
