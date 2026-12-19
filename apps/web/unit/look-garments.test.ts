/**
 * The Look studio's garments (lib/look-studio.ts): the caption a garment picture carries, which is also its alt
 * text, the button's words, and the sentence shown when the costume page's route refuses a garment.
 */
import { describe, expect, it } from 'vitest';

import { drawGarment, GARMENT_NO_ANSWER, garmentAction, garmentCaption, garmentRefusal } from '../lib/look-studio';

describe('a garment picture says what it is', () => {
  it('a model\'s picture is AI-generated, with the garment and the day it was made in India', () => {
    // 20:00 UTC on 18 December is 01:30 on 19 December in India.
    expect(garmentCaption('long oilskin coat', { model: 'gpt-image-2', createdAt: '2026-12-18T20:00:00.000Z' }))
      .toBe('AI-generated · long oilskin coat · 19 Dec 2026');
  });

  it('the fake\'s picture is a sample, never AI-generated', () => {
    expect(garmentCaption('grey rib knit', { model: 'fake-image', createdAt: '2026-12-19T06:00:00.000Z' }))
      .toBe('Sample picture · grey rib knit · 19 Dec 2026');
  });

  it('an unreadable date leaves the date out rather than printing a wrong one', () => {
    expect(garmentCaption('rubber boots', { model: 'gpt-image-2', createdAt: 'not a date' })).toBe('AI-generated · rubber boots');
  });
});

describe('the garment button', () => {
  it('says draw, draw again, or drawing', () => {
    expect(garmentAction(false, false)).toBe('Draw this garment');
    expect(garmentAction(true, false)).toBe('Draw it again');
    expect(garmentAction(true, true)).toBe('Drawing…');
    expect(garmentAction(false, true)).toBe('Drawing…');
  });
});

describe('a refused garment is said in the server\'s own words', () => {
  it('the message first: the API\'s sentence reaches the page (the service\'s own words stay on the server)', () => {
    expect(garmentRefusal(502, {
      error: 'image_provider_failed',
      message: 'The image service turned down the platform’s account (HTTP 403), so no picture was kept. Trying again will not help: the platform team has to fix this.',
      detail: 'The provider returned no image.',
    })).toBe('The image service turned down the platform’s account (HTTP 403), so no picture was kept. Trying again will not help: the platform team has to fix this.');
  });

  it('then the detail, then the error, as the costume page\'s route words its refusals', () => {
    expect(garmentRefusal(400, { error: 'no such garment in this costume', detail: 'Images are generated only for garments the extraction returned.' }))
      .toBe('Images are generated only for garments the extraction returned.');
    expect(garmentRefusal(503, { error: 'This is turned off for now by the CostumeAI team — your work is safe.', feature: 'aiImages' }))
      .toBe('This is turned off for now by the CostumeAI team — your work is safe.');
  });

  it('a body with no words, or none at all, still says what happened', () => {
    expect(garmentRefusal(400, null)).toBe('The picture could not be made (the server answered 400).');
    expect(garmentRefusal(409, { message: '   ', error: 42 })).toBe('The picture could not be made (the server answered 409).');
  });

  it('a gateway\'s 5xx with none of the API\'s words is not known: the picture may have been kept', () => {
    expect(garmentRefusal(504, null)).toBe(GARMENT_NO_ANSWER);
    expect(garmentRefusal(502, { message: '   ', error: 42 })).toBe(GARMENT_NO_ANSWER);
    expect(garmentRefusal(502, { error: 'image_provider_failed', message: 'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.' }))
      .toBe('The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.');
  });
});

describe('when no answer comes back', () => {
  it('a lost answer is never reported as nothing drawn: the picture may have been kept', async () => {
    const real = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = (() => { asked += 1; return Promise.reject(new TypeError('network connection was lost')); }) as typeof fetch;
    try {
      expect(await drawGarment('s-1', 'c:VESNA:p:0001', 'oilskin coat')).toEqual({ ok: false, error: GARMENT_NO_ANSWER });
    } finally {
      globalThis.fetch = real;
    }
    expect(asked).toBe(1);
    expect(GARMENT_NO_ANSWER).not.toMatch(/nothing was (drawn|made)|did not reach/i);
    expect(GARMENT_NO_ANSWER).toContain('not known');
  });
});
