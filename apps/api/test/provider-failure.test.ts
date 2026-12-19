/**
 * WHY A PICTURE DID NOT COME BACK (provider.ts). The garment, Look studio,
 * hairstyle, brief and Pinterest-board pictures all draw through these three
 * functions. Each used to answer a failed draw with a bare null, so every
 * screen could only say "no picture". These tests stand in for OpenAI with a
 * stubbed `fetch` (nothing leaves the machine) and check the reason each
 * failure leaves behind, that the key never appears in it, and that a caller
 * passing no `DrawFailure` is answered exactly as before.
 *
 * No database, no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { imageProviderFor } from '../src/images/image-provider.js';
import {
  drawBriefImage, drawFailure, DRAW_TIMEOUT_MS, editGarmentImage, generateGarmentImage, ImageProviderUnavailable,
  ImageRefused, NO_PICTURE, noPictureSentence, REASON_MAX, REFUSED_WORDS,
} from '../src/images/provider.js';

/** Not a key: a stand-in long enough to be masked, so a leak would show. */
const STAND_IN_KEY = 'stand-in-not-a-key-0000-9z9z';
const SAVED = ['IMAGE_PROVIDER', 'IMAGE_API_KEY', 'OPENAI_API_KEY', 'NODE_ENV'] as const;
let saved: Record<string, string | undefined> = {};

type Answer = { status: number; body: string } | { throws: Error };
let answers: Answer[] = [];
let asked: { url: string; init: RequestInit | undefined }[] = [];

beforeEach(() => {
  saved = Object.fromEntries(SAVED.map((k) => [k, process.env[k]]));
  process.env['IMAGE_PROVIDER'] = '';
  process.env['IMAGE_API_KEY'] = '';
  process.env['OPENAI_API_KEY'] = STAND_IN_KEY;
  process.env['NODE_ENV'] = 'test';
  answers = [];
  asked = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit): Promise<Response> => {
    asked.push({ url: String(url), init });
    const next = answers.shift();
    if (next === undefined) throw new Error('the test gave no answer for this request');
    if ('throws' in next) throw next.throws;
    return new Response(next.body, { status: next.status, headers: { 'content-type': 'application/json' } });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of SAVED) {
    const v = saved[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const said = (message: string, code: string | null = null): string => JSON.stringify({ error: { message, code } });
const PICTURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
const drawn = JSON.stringify({ data: [{ b64_json: PICTURE }], usage: { input_tokens: 40, output_tokens: 196 } });

describe('generateGarmentImage: the reason a garment picture did not come back', () => {
  it('a refused organisation: the service\'s own words, with its HTTP status', async () => {
    answers.push({ status: 403, body: said('Your organization must be verified to use the model `gpt-image-2`.') });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta with a band collar.', failure)).toBeNull();
    expect(failure).toEqual({
      reason: 'The image service answered HTTP 403: Your organization must be verified to use the model `gpt-image-2`.',
      status: 403, refused: false,
    });
  });

  it('a refused key names both variables and never the key, even when the service echoes it', async () => {
    answers.push({ status: 401, body: said(`Incorrect API key provided: ${STAND_IN_KEY}.`) });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure.reason).toMatch(/^The image service refused the key \(HTTP 401\): check IMAGE_API_KEY, or OPENAI_API_KEY/);
    expect(failure.reason).not.toContain(STAND_IN_KEY);
    expect(failure.reason).toContain(`****${STAND_IN_KEY.slice(-4)}`);
  });

  it('a safety refusal is marked as one, and is still a null as it always was', async () => {
    answers.push({ status: 400, body: said('Your request was rejected by the safety system.', 'moderation_blocked') });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure).toEqual({ reason: REFUSED_WORDS, status: 400, refused: true });
  });

  it('an answer that is not JSON (a proxy\'s error page) is a reason, not an exception', async () => {
    answers.push({ status: 502, body: '<html>\n<body>Bad   gateway</body>\n</html>' });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure.reason).toBe('The image service answered HTTP 502: <html> <body>Bad gateway</body> </html>');
  });

  it('a very long answer is cut to one short line', async () => {
    answers.push({ status: 500, body: said('x'.repeat(5000)) });
    const failure = drawFailure();
    await generateGarmentImage('A long kurta.', failure);
    const words = (failure.reason ?? '').replace('The image service answered HTTP 500: ', '');
    expect(words).toHaveLength(REASON_MAX);
    expect(words.endsWith('…')).toBe(true);
  });

  it('an OK answer with no picture in it says so', async () => {
    answers.push({ status: 200, body: JSON.stringify({ data: [] }) });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure).toEqual({ reason: 'The image service answered without a picture.', status: 200, refused: false });
  });

  it('a service that cannot be reached is a reason, not a thrown error', async () => {
    answers.push({ throws: new TypeError('fetch failed') });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure).toEqual({ reason: 'The image service could not be reached: fetch failed.', status: null, refused: false });
  });

  it('a service that does not answer in time is abandoned, and says how long it waited', async () => {
    const late = new Error('The operation was aborted due to timeout');
    late.name = 'TimeoutError';
    answers.push({ throws: late });
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure.reason).toBe(`The image service could not be reached: no answer within ${DRAW_TIMEOUT_MS / 1000} seconds.`);
  });

  it('every request carries the time limit, so a hung service cannot hold a request open', async () => {
    answers.push({ status: 200, body: drawn });
    await generateGarmentImage('A long kurta.');
    expect(asked).toHaveLength(1);
    expect(asked[0]?.url).toBe('https://api.openai.com/v1/images/generations');
    expect(asked[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('a picture: drawn as before, with its tokens, and the failure left empty', async () => {
    answers.push({ status: 200, body: drawn });
    const failure = drawFailure();
    const image = await generateGarmentImage('A long kurta.', failure);
    expect(image).not.toBeNull();
    expect({ input: image?.inputTokens, output: image?.outputTokens, model: image?.model, bytes: image?.bytes.length })
      .toEqual({ input: 40, output: 196, model: 'gpt-image-2', bytes: 8 });
    expect(failure).toEqual(drawFailure());
  });

  it('a caller that passes no DrawFailure is answered as before: null, nothing thrown', async () => {
    answers.push({ status: 403, body: said('verify first') }, { status: 400, body: said('no', 'moderation_blocked') }, { throws: new TypeError('fetch failed') });
    expect(await generateGarmentImage('A long kurta.')).toBeNull();
    expect(await generateGarmentImage('A long kurta.')).toBeNull();
    expect(await generateGarmentImage('A long kurta.')).toBeNull();
  });

  it('no key at all is still "not set up", before anything is sent', async () => {
    process.env['OPENAI_API_KEY'] = '   ';
    await expect(generateGarmentImage('A long kurta.', drawFailure())).rejects.toBeInstanceOf(ImageProviderUnavailable);
    expect(asked).toHaveLength(0);
  });
});

describe('drawBriefImage and editGarmentImage: the same reasons', () => {
  it('a brief picture that fails says why; a safety refusal still throws ImageRefused, as its callers expect', async () => {
    answers.push({ status: 429, body: said('Rate limit reached for images per minute.') });
    const failure = drawFailure();
    expect(await drawBriefImage({ prompt: 'A long kurta.', size: '1024x1024', reference: null, failure })).toBeNull();
    expect(failure).toEqual({ reason: 'The image service answered HTTP 429: Rate limit reached for images per minute.', status: 429, refused: false });
    answers.push({ status: 400, body: said('rejected', 'moderation_blocked') });
    await expect(drawBriefImage({ prompt: 'A long kurta.', size: '1024x1024', reference: null, failure: drawFailure() }))
      .rejects.toBeInstanceOf(ImageRefused);
  });

  it('a brief drawn from a reference goes to the edits endpoint with the time limit, and fails with a reason', async () => {
    answers.push({ status: 500, body: said('The server had an error while processing your request.') });
    const failure = drawFailure();
    const reference = { bytes: new Uint8Array([1, 2, 3]), filename: 'ref.png', contentType: 'image/png' };
    expect(await drawBriefImage({ prompt: 'A long kurta.', size: '2048x2048', reference, failure })).toBeNull();
    expect(asked[0]?.url).toBe('https://api.openai.com/v1/images/edits');
    expect(asked[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    expect(failure.reason).toBe('The image service answered HTTP 500: The server had an error while processing your request.');
  });

  it('a garment drawn from a swatch fails with a reason; a safety refusal still throws ImageRefused', async () => {
    const swatch = { bytes: new Uint8Array([1, 2, 3]), filename: 'swatch.png', contentType: 'image/png' };
    answers.push({ status: 403, body: said('verify first') });
    const failure = drawFailure();
    expect(await editGarmentImage('A long kurta.', swatch, failure)).toBeNull();
    expect(failure).toEqual({ reason: 'The image service answered HTTP 403: verify first', status: 403, refused: false });
    answers.push({ status: 400, body: said('rejected', 'moderation_blocked') });
    await expect(editGarmentImage('A long kurta.', swatch, drawFailure())).rejects.toBeInstanceOf(ImageRefused);
  });
});

/*
 * WHAT A STUDIO IS TOLD. The reason above is the PLATFORM's: it names the
 * platform's variables and quotes the image service's own words, which carry
 * the platform account's organisation id, its limits and billing, and the
 * service's own echo of the key. A studio's people can act on none of it and
 * it is not theirs to read, so every picture route answers them with
 * `noPictureSentence` — chosen from the status alone — and logs the reason.
 */
describe('what a studio is told when no picture came back', () => {
  /** The platform's words, as the service words them. None of this may reach a studio. */
  const PLATFORM_WORDS = ['IMAGE_API_KEY', 'OPENAI_API_KEY', STAND_IN_KEY.slice(-4), 'org-StandIn0000', 'Limit 5', 'verified', 'Incorrect', 'ECONNREFUSED', 'overloaded', 'Bad gateway'];
  const leaked = (sentence: string): string[] => PLATFORM_WORDS.filter((w) => sentence.includes(w));
  const CASES: [string, Answer, string][] = [
    ['a refused key', { status: 401, body: said(`Incorrect API key provided: ${STAND_IN_KEY}.`) },
      'The image service turned down the platform’s account (HTTP 401), so no picture was kept. Trying again will not help: the platform team has to fix this.'],
    ['an organisation not verified', { status: 403, body: said('Your organization org-StandIn0000 must be verified to use the model `gpt-image-2`.') },
      'The image service turned down the platform’s account (HTTP 403), so no picture was kept. Trying again will not help: the platform team has to fix this.'],
    ['a rate limit or a quota', { status: 429, body: said('Rate limit reached for gpt-image-2 in organization org-StandIn0000 on images per minute: Limit 5, Used 5.') },
      'The image service is not taking more pictures just now (HTTP 429), so no picture was kept. Try again later; if it keeps happening, tell the platform team.'],
    ['the service failing', { status: 500, body: said('The engine is currently overloaded, please try again later.') },
      'The image service failed (HTTP 500), so no picture was kept. Try again in a few minutes.'],
    ['a proxy\'s error page', { status: 502, body: '<html><body>Bad gateway</body></html>' },
      'The image service failed (HTTP 502), so no picture was kept. Try again in a few minutes.'],
    ['a request the service would not take', { status: 400, body: said('Invalid value for size in org-StandIn0000.') },
      'The image service could not make this picture (HTTP 400), so nothing was kept.'],
    ['an answer with no picture in it', { status: 200, body: JSON.stringify({ data: [] }) },
      'The image service answered without a picture, so nothing was kept. Try again.'],
    ['a service that cannot be reached', { throws: new TypeError('connect ECONNREFUSED 10.0.0.1:443') },
      'The image service could not be reached, so no picture was kept. Try again in a few minutes.'],
  ];

  it.each(CASES)('%s: a fixed sentence, with none of the platform\'s words, while the reason is still kept for the log', async (_what, answer, sentence) => {
    answers.push(answer);
    const failure = drawFailure();
    expect(await generateGarmentImage('A long kurta.', failure)).toBeNull();
    expect(failure.reason, 'the platform\'s reason is still written, for the server\'s log').not.toBeNull();
    const told = noPictureSentence(failure);
    expect(told).toBe(sentence);
    expect(leaked(told)).toEqual([]);
  });

  it('the board\'s provider: the same sentence for the same answer', async () => {
    answers.push({ status: 429, body: said('Rate limit reached for gpt-image-2 in organization org-StandIn0000 on images per minute: Limit 5, Used 5.') });
    const outcome = await imageProviderFor().draw('words');
    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.reason).toContain('org-StandIn0000');
    const told = noPictureSentence({ reason: outcome.reason, status: outcome.status, refused: false });
    expect(told).toBe(CASES[2]?.[2]);
    expect(leaked(told)).toEqual([]);
  });

  it('a safety refusal keeps its own fixed words, and a draw that noted nothing says only that no picture came back', () => {
    expect(noPictureSentence({ reason: REFUSED_WORDS, status: 400, refused: true })).toBe(REFUSED_WORDS);
    expect(noPictureSentence(drawFailure())).toBe(NO_PICTURE);
    expect(NO_PICTURE).toBe('The image service returned no picture, so nothing was kept.');
  });
});
