/**
 * IMAGE_PROVIDER=cloudflare — pictures from Cloudflare Workers AI, pinned
 * against a local stand-in (node:http on port 0). Nothing here reaches the
 * network, and no real token exists on any machine these run on.
 *
 * Pinned:
 *   - the request: POST /accounts/<account>/ai/run/<model>, Bearer token,
 *     JSON `{ prompt }`, the documented default model unless one is set;
 *   - FLUX's documented answer (`result.image`, base64 JPEG) and raw image
 *     bytes are both kept, typed by their own signature, never assumed PNG;
 *   - the cost is NULL (unknown) with no price set, and the declared price
 *     when one is — 0 included, which declares the free allocation;
 *   - a reference picture, a 2048 picture and an over-long prompt are refused
 *     before anything is sent;
 *   - a refused token names the variables, never the token;
 *   - a missing variable is named, and an unknown IMAGE_PROVIDER fails closed.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CLOUDFLARE_DEFAULT_IMAGE_MODEL, CLOUDFLARE_MAX_PROMPT, drawBriefImage, editGarmentImage, generateGarmentImage,
  ImageCapabilityMissing, ImageProviderUnavailable, imageProviderName,
} from '../src/images/provider.js';
import { pictureSize, pictureType } from '../src/images/picture-type.js';

const TOKEN = 'cf-test-token-NOT-REAL-4d8e2a91c7b3';
const ACCOUNT = 'acct-0123456789abcdef';

/** The smallest bytes `jpegSize` reads as a JPEG of `px` square: SOI, one SOF0, EOI. */
function jpegOf(px: number): Buffer {
  const hi = (px >> 8) & 0xff; const lo = px & 0xff;
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08, hi, lo, hi, lo, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
}

interface Seen { method: string; url: string; authorization: string | undefined; body: string }
type Answer = { status: number; type: string; body: Buffer | string };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});

const json = (value: unknown, status = 200): Answer => ({ status, type: 'application/json', body: JSON.stringify(value) });

const VARS = ['IMAGE_PROVIDER', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN', 'CLOUDFLARE_IMAGE_MODEL', 'CLOUDFLARE_IMAGE_PRICE_USD', 'CLOUDFLARE_API_BASE'] as const;
const saved = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', authorization: req.headers.authorization, body });
      const a = answers.shift() ?? json({ success: false, errors: [{ message: 'no answer queued' }] }, 500);
      res.writeHead(a.status, { 'content-type': a.type });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/client/v4`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  for (const k of VARS) {
    const was = saved[k];
    if (was === undefined) delete process.env[k];
    else process.env[k] = was;
  }
});

beforeEach(() => {
  seen.length = 0;
  answers.length = 0;
  for (const k of VARS) delete process.env[k];
  process.env['IMAGE_PROVIDER'] = 'cloudflare';
  process.env['CLOUDFLARE_ACCOUNT_ID'] = ACCOUNT;
  process.env['CLOUDFLARE_AI_TOKEN'] = TOKEN;
  process.env['CLOUDFLARE_API_BASE'] = base;
});

afterEach(() => { expect(answers).toEqual([]); });

describe('drawing on Cloudflare Workers AI', () => {
  it('posts the prompt to the account’s model with the token as Bearer, and keeps FLUX’s base64 JPEG as a JPEG', async () => {
    answers.push(json({ result: { image: jpegOf(1024).toString('base64') }, success: true, errors: [], messages: [] }));
    const image = await generateGarmentImage('A black achkan with gold buttons');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `/client/v4/accounts/${ACCOUNT}/ai/run/${CLOUDFLARE_DEFAULT_IMAGE_MODEL}`,
      authorization: `Bearer ${TOKEN}`,
    });
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ prompt: 'A black achkan with gold buttons' });
    expect(image).not.toBeNull();
    expect(image).toMatchObject({ provider: 'cloudflare', model: CLOUDFLARE_DEFAULT_IMAGE_MODEL, contentType: 'image/jpeg', inputTokens: 0, outputTokens: 0 });
    expect(pictureType(image?.bytes ?? new Uint8Array())).toBe('image/jpeg');
    expect(pictureSize(image?.bytes ?? new Uint8Array())).toEqual({ width: 1024, height: 1024 });
  });

  it('records the cost as UNKNOWN (null) with no price set — never 0', async () => {
    answers.push(json({ result: { image: jpegOf(1024).toString('base64') }, success: true }));
    const image = await generateGarmentImage('A red lehenga');
    expect(image?.costUsd).toBeNull();
  });

  it('records the declared price, and 0 when the free allocation is declared', async () => {
    process.env['CLOUDFLARE_IMAGE_PRICE_USD'] = '0.0011';
    answers.push(json({ result: { image: jpegOf(1024).toString('base64') }, success: true }));
    expect((await generateGarmentImage('A red lehenga'))?.costUsd).toBe(0.0011);
    process.env['CLOUDFLARE_IMAGE_PRICE_USD'] = '0';
    answers.push(json({ result: { image: jpegOf(1024).toString('base64') }, success: true }));
    expect((await generateGarmentImage('A red lehenga'))?.costUsd).toBe(0);
  });

  it('refuses a price that is not a number of dollars, before anything is sent', async () => {
    process.env['CLOUDFLARE_IMAGE_PRICE_USD'] = 'free';
    await expect(generateGarmentImage('A red lehenga')).rejects.toThrow(/CLOUDFLARE_IMAGE_PRICE_USD/);
    expect(seen).toHaveLength(0);
  });

  it('uses CLOUDFLARE_IMAGE_MODEL when set, and keeps raw image bytes typed by their own signature', async () => {
    process.env['CLOUDFLARE_IMAGE_MODEL'] = '@cf/some-vendor/another-model';
    answers.push({ status: 200, type: 'image/png', body: jpegOf(1024) });
    const image = await generateGarmentImage('A green sherwani');
    expect(seen[0]?.url).toBe(`/client/v4/accounts/${ACCOUNT}/ai/run/@cf/some-vendor/another-model`);
    // Sent as image/png, but the bytes are a JPEG: the bytes win.
    expect(image).toMatchObject({ model: '@cf/some-vendor/another-model', contentType: 'image/jpeg' });
  });

  it('answers null — no picture, nothing to keep — for a failed call or a body with no picture in it', async () => {
    answers.push(json({ success: false, errors: [{ message: 'capacity' }] }, 500));
    expect(await generateGarmentImage('A grey kurta')).toBeNull();
    answers.push(json({ result: {}, success: true }));
    expect(await generateGarmentImage('A grey kurta')).toBeNull();
    answers.push(json({ result: { image: Buffer.from('not a picture').toString('base64') }, success: true }));
    expect(await generateGarmentImage('A grey kurta')).toBeNull();
  });

  it('a refused token names the variables to check and never carries the token', async () => {
    answers.push({ status: 401, type: 'application/json', body: JSON.stringify({ errors: [{ message: `bad token ${TOKEN}` }] }) });
    const error = await generateGarmentImage('A grey kurta').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImageProviderUnavailable);
    const message = (error as Error).message;
    expect(message).toMatch(/CLOUDFLARE_AI_TOKEN/);
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain(TOKEN.slice(0, 12));
  });
});

describe('what Cloudflare cannot do is refused before anything is sent', () => {
  it('an edit from a reference picture', async () => {
    const error = await editGarmentImage('Match this swatch', { bytes: jpegOf(64), filename: 'swatch.png', contentType: 'image/png' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImageCapabilityMissing);
    expect((error as Error).message).toMatch(/cannot take a reference picture/);
    expect(seen).toHaveLength(0);
  });

  it('a brief with a reference picture, and a 2048 picture', async () => {
    const ref = { bytes: jpegOf(64), filename: 'marked.png', contentType: 'image/png' };
    await expect(drawBriefImage({ prompt: 'A coat', size: '1024x1024', reference: ref })).rejects.toBeInstanceOf(ImageCapabilityMissing);
    await expect(drawBriefImage({ prompt: 'A coat', size: '2048x2048', reference: null })).rejects.toThrow(/draws 1024 px pictures only/);
    expect(seen).toHaveLength(0);
  });

  it('a prompt over the model’s documented limit', async () => {
    await expect(generateGarmentImage('a'.repeat(CLOUDFLARE_MAX_PROMPT + 1))).rejects.toBeInstanceOf(ImageCapabilityMissing);
    expect(seen).toHaveLength(0);
  });
});

describe('configuration', () => {
  it('names a missing variable, by name only', async () => {
    delete process.env['CLOUDFLARE_ACCOUNT_ID'];
    await expect(generateGarmentImage('A coat')).rejects.toThrow(/IMAGE_PROVIDER=cloudflare needs CLOUDFLARE_ACCOUNT_ID, which is not set/);
    process.env['CLOUDFLARE_ACCOUNT_ID'] = ACCOUNT;
    delete process.env['CLOUDFLARE_AI_TOKEN'];
    await expect(generateGarmentImage('A coat')).rejects.toThrow(/CLOUDFLARE_AI_TOKEN/);
    expect(seen).toHaveLength(0);
  });

  it('an unknown IMAGE_PROVIDER fails closed rather than falling through to OpenAI', () => {
    process.env['IMAGE_PROVIDER'] = 'cloudflair';
    expect(() => imageProviderName()).toThrow(ImageProviderUnavailable);
    process.env['IMAGE_PROVIDER'] = '';
    expect(imageProviderName()).toBe('openai');
  });
});
