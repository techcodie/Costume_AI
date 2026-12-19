/**
 * THE IMAGE PROVIDER INTERFACE, pinned against a local stand-in for OpenAI's
 * image API (node:http on port 0). Nothing here reaches the network, and no
 * real key exists on any machine these run on.
 *
 * Pinned:
 *   - the request: POST /v1/images/generations, Bearer key, JSON with the
 *     measured model, size and quality, n = 1;
 *   - a picture in `data[0].b64_json` is decoded and typed by its own bytes,
 *     and priced from the tokens the answer reports;
 *   - a safety refusal, a refused key and any other failure each come back
 *     with their own sentence, and a key echoed by the service is masked;
 *   - no key at all is refused before anything is sent;
 *   - the fake is deterministic, says SAMPLE in its pixels, and never runs
 *     under production;
 *   - the prices carry a date and fail this file once it is stale, and a
 *     model with no price is NULL, never free.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { imageCostUsd, imageSplitCostUsd, IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from '../src/images/garment-image.js';
import {
  DRAW_TIMEOUT_MS, IMAGE_PRICE_STALE_AFTER_DAYS, IMAGE_PRICES, IMAGE_PRICES_VERIFIED_AT, imagePriceAgeDays, imagePriceUsd,
  imageProviderFor, imageProviderNameFrom, imageServiceStatus, maskKey, openAiBase, providerWords, REASON_MAX, type DrawOutcome,
} from '../src/images/image-provider.js';
import { readPng } from '../src/images/png.js';
import { ImageProviderUnavailable } from '../src/images/provider.js';
import { isSampleInk, sampleLayout, samplePng } from '../src/images/sample-image.js';

const KEY = 'sk-test-NOT-A-REAL-KEY-7f3a9c21d4e8b6a0';

interface Seen { method: string; url: string; authorization: string | undefined; contentType: string | undefined; body: string }
type Answer = { status: number; body: string };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});

const json = (value: unknown, status = 200): Answer => ({ status, body: JSON.stringify(value) });

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', authorization: req.headers.authorization, contentType: req.headers['content-type'], body });
      const a = answers.shift() ?? json({ error: { message: 'no answer queued', code: null } }, 500);
      res.writeHead(a.status, { 'content-type': 'application/json' });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  seen.length = 0;
  answers.length = 0;
});

/** An environment for one test: never process.env, so nothing leaks between files. */
const env = (over: Record<string, string>): NodeJS.ProcessEnv => ({ NODE_ENV: 'test', IMAGE_API_BASE: base, ...over });

const PNG_1024 = Buffer.from(samplePng('a stand-in picture', 1024)).toString('base64');

function drawn(outcome: DrawOutcome) {
  if (outcome.kind !== 'drawn') throw new Error(`expected a picture, got ${outcome.kind}: ${'reason' in outcome ? outcome.reason : ''}`);
  return outcome.image;
}

describe('OpenAI, against a local stand-in', () => {
  it('sends the documented request: POST /v1/images/generations, Bearer key, the measured model, size and quality', async () => {
    answers.push(json({ created: 1, data: [{ b64_json: PNG_1024 }], usage: { input_tokens: 120, output_tokens: 196, input_tokens_details: { text_tokens: 120, image_tokens: 0 } } }));
    const provider = imageProviderFor(env({ IMAGE_API_KEY: KEY }));
    expect(provider.name).toBe('openai');
    expect(provider.model).toBe(IMAGE_MODEL);
    const image = drawn(await provider.draw('A real photograph of a waistcoat'));
    expect(seen).toHaveLength(1);
    const req = seen[0];
    expect(req?.method).toBe('POST');
    expect(req?.url).toBe('/v1/images/generations');
    expect(req?.authorization).toBe(`Bearer ${KEY}`);
    expect(req?.contentType).toBe('application/json');
    expect(JSON.parse(req?.body ?? '{}')).toEqual({ model: IMAGE_MODEL, prompt: 'A real photograph of a waistcoat', size: IMAGE_SIZE, quality: IMAGE_QUALITY, n: 1 });
    expect(image.provider).toBe('openai');
    expect(image.model).toBe(IMAGE_MODEL);
    expect(image.contentType).toBe('image/png');
    expect(Buffer.from(image.bytes).toString('base64')).toBe(PNG_1024);
    expect(image.inputTokens).toBe(120);
    expect(image.outputTokens).toBe(196);
    expect(image.costUsd).toBeCloseTo((120 * 5 + 196 * 30) / 1e6, 12);
  });

  it('falls back to OPENAI_API_KEY when IMAGE_API_KEY is blank', async () => {
    answers.push(json({ data: [{ b64_json: PNG_1024 }], usage: { input_tokens: 10, output_tokens: 196 } }));
    const provider = imageProviderFor(env({ IMAGE_API_KEY: '  ', OPENAI_API_KEY: KEY }));
    drawn(await provider.draw('words'));
    expect(seen[0]?.authorization).toBe(`Bearer ${KEY}`);
  });

  it('with no input split reported, a words-only call is priced as text', async () => {
    answers.push(json({ data: [{ b64_json: PNG_1024 }], usage: { input_tokens: 400, output_tokens: 196 } }));
    const image = drawn(await imageProviderFor(env({ IMAGE_API_KEY: KEY })).draw('words'));
    expect(image.costUsd).toBeCloseTo(imageCostUsd(400, 196), 12);
  });

  it('a safety refusal is refused, with a sentence', async () => {
    answers.push(json({ error: { message: 'Your request was rejected by the safety system.', type: 'image_generation_user_error', code: 'moderation_blocked' } }, 400));
    const outcome = await imageProviderFor(env({ IMAGE_API_KEY: KEY })).draw('words');
    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' ? outcome.reason : '').toMatch(/declined/);
  });

  it('a refused key (401) names the variables and masks the key the service echoed', async () => {
    answers.push(json({ error: { message: `Incorrect API key provided: ${KEY}. You can find your API key in your account.`, code: 'invalid_api_key' } }, 401));
    const outcome = await imageProviderFor(env({ IMAGE_API_KEY: KEY })).draw('words');
    expect(outcome.kind).toBe('unavailable');
    const reason = outcome.kind === 'unavailable' ? outcome.reason : '';
    expect(reason).toContain('IMAGE_API_KEY');
    expect(reason).toContain('OPENAI_API_KEY');
    expect(reason).not.toContain(KEY);
    expect(reason).toContain(`****${KEY.slice(-4)}`);
  });

  it('any other failure carries the service\'s own reason and status — an unverified organisation is readable, not "no picture"', async () => {
    const said = 'Your organization must be verified to use the model `gpt-image-2`. Please go to the organization settings and click Verify Organization.';
    answers.push(json({ error: { message: said, type: 'invalid_request_error', code: null } }, 403));
    const outcome = await imageProviderFor(env({ IMAGE_API_KEY: KEY })).draw('words');
    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.status).toBe(403);
    expect(outcome.reason).toContain('HTTP 403');
    expect(outcome.reason).toContain('must be verified');
  });

  it('a 400 with a long reason is cut to the limit and still masks the key', async () => {
    answers.push(json({ error: { message: `${'Bad request. '.repeat(40)} key ${KEY}`, code: 'invalid_value' } }, 400));
    const outcome = await imageProviderFor(env({ IMAGE_API_KEY: KEY })).draw('words');
    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.reason).not.toContain(KEY);
    expect(outcome.reason.length).toBeLessThanOrEqual('The image service answered HTTP 400: '.length + REASON_MAX);
  });

  it('a success with no picture, or with bytes that are not a picture, is a failure with a reason', async () => {
    answers.push(json({ data: [], usage: { input_tokens: 1, output_tokens: 0 } }));
    answers.push(json({ data: [{ b64_json: Buffer.from('not a picture').toString('base64') }] }));
    const provider = imageProviderFor(env({ IMAGE_API_KEY: KEY }));
    const none = await provider.draw('words');
    const junk = await provider.draw('words');
    expect(none.kind === 'failed' ? none.reason : '').toMatch(/without a picture/);
    expect(junk.kind === 'failed' ? junk.reason : '').toMatch(/not a PNG or a JPEG/);
  });

  it('an unreachable service is a failure that says so', async () => {
    const outcome = await imageProviderFor({ NODE_ENV: 'test', IMAGE_API_BASE: 'http://127.0.0.1:9', IMAGE_API_KEY: KEY }).draw('words');
    expect(outcome.kind).toBe('failed');
    expect(outcome.kind === 'failed' ? outcome.reason : '').toMatch(/could not be reached/);
    expect(DRAW_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it('no key: refused before anything is sent, naming the variables and never a value', () => {
    expect(() => imageProviderFor(env({}))).toThrow(ImageProviderUnavailable);
    expect(() => imageProviderFor(env({ IMAGE_API_KEY: ' ', OPENAI_API_KEY: '' }))).toThrow(/IMAGE_API_KEY/);
    expect(seen).toHaveLength(0);
    const status = imageServiceStatus(env({}));
    expect(status.ready).toBe(false);
    expect(status.missing).toContain('IMAGE_API_KEY');
  });

  it('the stand-in address is ignored under production — production always talks to OpenAI itself', () => {
    expect(openAiBase({ NODE_ENV: 'production', IMAGE_API_BASE: base })).toBe('https://api.openai.com');
    expect(openAiBase({ NODE_ENV: 'test', IMAGE_API_BASE: `${base}/` })).toBe(base);
    expect(openAiBase({ NODE_ENV: 'test' })).toBe('https://api.openai.com');
  });
});

describe('the fake: a picture that says SAMPLE', () => {
  it('is installed by IMAGE_PROVIDER=fake, and never under production', () => {
    expect(imageProviderNameFrom({ NODE_ENV: 'test', IMAGE_PROVIDER: 'fake' })).toBe('fake');
    expect(imageProviderNameFrom({ NODE_ENV: 'production', IMAGE_PROVIDER: 'fake' })).toBe('openai');
    expect(() => imageProviderFor({ NODE_ENV: 'production', IMAGE_PROVIDER: 'fake' })).toThrow(ImageProviderUnavailable);
    expect(() => imageProviderNameFrom({ IMAGE_PROVIDER: 'dall-e' })).toThrow(/does not know/);
    const status = imageServiceStatus({ NODE_ENV: 'test', IMAGE_PROVIDER: 'fake' });
    expect(status).toMatchObject({ ready: true, fake: true, provider: 'fake', model: 'fake-image' });
    expect(status.label).toMatch(/no model runs/);
  });

  it('is deterministic per prompt, and different prompts give different pictures', async () => {
    const fake = imageProviderFor({ NODE_ENV: 'test', IMAGE_PROVIDER: 'fake' });
    const a1 = drawn(await fake.draw('first prompt'));
    const a2 = drawn(await fake.draw('first prompt'));
    const b = drawn(await fake.draw('second prompt'));
    expect(Buffer.from(a1.bytes).equals(Buffer.from(a2.bytes))).toBe(true);
    expect(Buffer.from(a1.bytes).equals(Buffer.from(b.bytes))).toBe(false);
    expect(a1).toMatchObject({ model: 'fake-image', provider: 'fake', contentType: 'image/png', outputTokens: 196 });
    expect(a1.costUsd).toBeCloseTo(imageCostUsd(a1.inputTokens, 196), 12);
  });

  it('decodes to 1024 × 1024 with the word SAMPLE inked exactly where the glyph table says', async () => {
    const fake = imageProviderFor({ NODE_ENV: 'test', IMAGE_PROVIDER: 'fake' });
    const image = drawn(await fake.draw('a prompt for the mark'));
    const png = readPng(image.bytes);
    expect([png.width, png.height]).toEqual([1024, 1024]);
    const { cell, x, y, panel } = sampleLayout(1024);
    const pixel = (px: number, py: number): [number, number, number] => {
      const at = (py * png.width + px) * 4;
      return [png.data[at] ?? -1, png.data[at + 1] ?? -1, png.data[at + 2] ?? -1];
    };
    let inked = 0; let blank = 0;
    // The centre of every cell of the word: ink where the table says ink, panel white elsewhere.
    for (let cy = 0; cy < 7; cy += 1) {
      for (let cx = 0; cx < 35; cx += 1) {
        const px = x + cx * cell + Math.floor(cell / 2);
        const py = y + cy * cell + Math.floor(cell / 2);
        if (isSampleInk(1024, px, py)) { expect(pixel(px, py)).toEqual([17, 17, 17]); inked += 1; }
        else { expect(pixel(px, py)).toEqual([255, 255, 255]); blank += 1; }
      }
    }
    // Not vacuous: the word has ink and gaps.
    expect(inked).toBeGreaterThan(60);
    expect(blank).toBeGreaterThan(60);
    // Outside the panel it is the banded colour, never the panel's white.
    expect(pixel(2, 2)).not.toEqual([255, 255, 255]);
    expect(pixel(panel.x0 - 1, panel.y0 - 1)).not.toEqual([255, 255, 255]);
  });

  it('refuses an empty prompt as a caller mistake', async () => {
    const fake = imageProviderFor({ NODE_ENV: 'test', IMAGE_PROVIDER: 'fake' });
    await expect(fake.draw('   ')).rejects.toThrow(/caller mistake/);
  });
});

describe('prices carry their date', () => {
  it(`were read no more than ${IMAGE_PRICE_STALE_AFTER_DAYS} days ago — re-read the provider's price page and move IMAGE_PRICES_VERIFIED_AT`, () => {
    expect(IMAGE_PRICES_VERIFIED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const age = imagePriceAgeDays();
    expect(age).toBeGreaterThanOrEqual(0);
    expect(age).toBeLessThanOrEqual(IMAGE_PRICE_STALE_AFTER_DAYS);
  });

  it('agree with the figures every older picture route prices with', () => {
    const usage = { inputTokens: 300, textTokens: 120, imageTokens: 180, outputTokens: 196 };
    expect(imagePriceUsd(IMAGE_MODEL, usage, true)).toBeCloseTo(imageSplitCostUsd(usage), 12);
    expect(imagePriceUsd(IMAGE_MODEL, { inputTokens: 300, textTokens: null, imageTokens: null, outputTokens: 196 }, true))
      .toBeCloseTo(imageSplitCostUsd({ inputTokens: 300, textTokens: null, imageTokens: null, outputTokens: 196 }), 12);
    expect(imagePriceUsd(IMAGE_MODEL, { inputTokens: 300, textTokens: null, imageTokens: null, outputTokens: 196 }, false))
      .toBeCloseTo(imageCostUsd(300, 196), 12);
    expect(Object.keys(IMAGE_PRICES)).toContain(IMAGE_MODEL);
  });

  it('a model with no price on file is NULL — unknown — never free', () => {
    expect(imagePriceUsd('some-future-image-model', { inputTokens: 100, textTokens: 100, imageTokens: 0, outputTokens: 196 }, false)).toBeNull();
    expect(imagePriceUsd('fake-image', { inputTokens: 100, textTokens: 100, imageTokens: 0, outputTokens: 196 }, false)).toBeNull();
  });
});

describe('a key never leaves the process', () => {
  it('is masked to its last four characters wherever it appears', () => {
    expect(maskKey(`a ${KEY} b ${KEY}`, KEY)).toBe(`a ****${KEY.slice(-4)} b ****${KEY.slice(-4)}`);
    expect(providerWords(`line one\n${KEY}\nline three`, KEY)).toBe(`line one ****${KEY.slice(-4)} line three`);
  });
});
