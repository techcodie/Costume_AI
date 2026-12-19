/**
 * THE IMAGE SERVICE, AS ONE INTERFACE THAT SAYS WHY A PICTURE FAILED.
 *
 * `provider.ts` holds the calls every older picture route uses, and they
 * answer a failure with `null`: the route can only say "the image service
 * returned no picture". On live that hides the one thing an owner needs to
 * read — for example OpenAI refusing an organisation that has not yet been
 * verified for its image model, which is an ordinary first-day answer. So the
 * pictures drawn from a mood board's notes go through this instead, and its
 * answer is one of four outcomes, each with a sentence:
 *
 *   drawn        the picture, its tokens, its cost and the model that drew it
 *   refused      the service's safety system declined the words
 *   failed       anything else the service answered, with its own reason —
 *                cut to 200 characters, and any key in it masked to its last
 *                four characters
 *   unavailable  the key was refused (HTTP 401): a setting, not a picture
 *
 * Every reason here is the PLATFORM's — it can quote the service's own words
 * about the platform's account, and name the platform's variables. A route
 * logs it (`logNoPicture`) and tells a studio `noPictureSentence`, a fixed
 * sentence from the status alone; the reason itself never reaches a studio.
 *
 * No key at all is thrown, before anything is sent, as
 * `ImageProviderUnavailable` naming the variables — never their values.
 *
 * ── OPENAI ──
 *
 * `POST https://api.openai.com/v1/images/generations` with JSON
 * `{ model, prompt, size: "1024x1024", quality: "low", n: 1 }` and a Bearer
 * key; the answer carries the picture as `data[0].b64_json` and the tokens as
 * `usage` (input, output, and the input's text / image split). The model,
 * size and quality are `garment-image.ts`'s constants, the ones that were
 * measured. Tests point the address at a local stand-in through
 * IMAGE_API_BASE, which is ignored under NODE_ENV=production.
 *
 * ── PRICES CARRY THEIR DATE ──
 *
 * The cost of a picture is priced from the tokens the service reports, by
 * the table below, read on IMAGE_PRICES_VERIFIED_AT. A test fails once that
 * date is older than IMAGE_PRICE_STALE_AFTER_DAYS, as packages/llm's text
 * prices do, so a stale price is a red build rather than a quiet wrong bill.
 * A model with no row is priced NULL — unknown — never 0.
 *
 * ── THE FAKE ──
 *
 * IMAGE_PROVIDER=fake, never under production: `samplePng`, a picture that
 * says SAMPLE in its own pixels, model `fake-image`, with tokens priced
 * through the same table as the real call, so pricing is exercised too.
 */
import process from 'node:process';

import { FAKE_IMAGE_MODEL } from './fake-image.js';
import { IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from './garment-image.js';
import { pictureType } from './picture-type.js';
import {
  CLOUDFLARE_DEFAULT_IMAGE_MODEL, CLOUDFLARE_MAX_PROMPT, DRAW_TIMEOUT_MS, drawBriefImage, ImageCapabilityMissing,
  ImageProviderUnavailable, ImageRefused, providerWords, REFUSED_WORDS, type GeneratedImage, type ImageProviderName,
} from './provider.js';
import { samplePng } from './sample-image.js';
import { BOARD_PROMPT_MAX } from './board-prompt.js';

/* ── prices, with their date ────────────────────────────────────────────── */

/** The day the prices below were read (developers.openai.com pricing and image guide, as garment-image.ts records). */
export const IMAGE_PRICES_VERIFIED_AT = '2026-11-22';
/** After this many days the price test fails until somebody reads the price page again. */
export const IMAGE_PRICE_STALE_AFTER_DAYS = 90;

export interface ImagePrice {
  /** US dollars per million text input tokens. */
  textInputPerMillion: number;
  /** US dollars per million image input tokens (a reference picture sent with the words). */
  imageInputPerMillion: number;
  /** US dollars per million output tokens (the picture). */
  outputPerMillion: number;
}

/** Per model id. The same figures `imageCostUsd` and `imageSplitCostUsd` use; a test holds them equal. */
export const IMAGE_PRICES: Readonly<Record<string, ImagePrice>> = {
  'gpt-image-2': { textInputPerMillion: 5, imageInputPerMillion: 8, outputPerMillion: 30 },
};

export interface ImageUsage {
  inputTokens: number;
  /** The input's split, when the service reports it; null when it does not. */
  textTokens: number | null;
  imageTokens: number | null;
  outputTokens: number;
}

/**
 * The cost of one call in US dollars, or NULL when the model has no price on
 * file. `withPicture` says whether a picture was sent with the words: when it
 * was and the split is missing, every input token is priced as image input
 * (an over-count, visible and safe); when it was not, the input can only be
 * words and is priced as text.
 */
export function imagePriceUsd(model: string, usage: ImageUsage, withPicture: boolean): number | null {
  const price = IMAGE_PRICES[model];
  if (price === undefined) return null;
  const known = usage.textTokens !== null && usage.imageTokens !== null;
  const text = known ? usage.textTokens ?? 0 : withPicture ? 0 : usage.inputTokens;
  const image = known ? usage.imageTokens ?? 0 : withPicture ? usage.inputTokens : 0;
  return (text * price.textInputPerMillion + image * price.imageInputPerMillion + usage.outputTokens * price.outputPerMillion) / 1e6;
}

/** Whole days from the price reading to `now`. */
export function imagePriceAgeDays(now: Date = new Date()): number {
  return Math.floor((now.getTime() - Date.parse(`${IMAGE_PRICES_VERIFIED_AT}T00:00:00Z`)) / 86_400_000);
}

/* ── the interface ──────────────────────────────────────────────────────── */

export type DrawOutcome =
  | { kind: 'drawn'; image: GeneratedImage }
  | { kind: 'refused'; reason: string }
  | { kind: 'failed'; reason: string; status: number | null }
  | { kind: 'unavailable'; reason: string };

export interface ImageProvider {
  readonly name: ImageProviderName;
  /** The model it draws with, for a label before anything is drawn. */
  readonly model: string;
  /** The longest prompt it takes, in characters. */
  readonly maxPromptChars: number;
  /** One 1024 × 1024 picture from words alone. */
  draw(prompt: string): Promise<DrawOutcome>;
}

/* The time limit, the reason's length and the key's mask live in provider.ts, which every picture route draws through. */
export { DRAW_TIMEOUT_MS, maskKey, providerWords, REASON_MAX } from './provider.js';

/* ── which provider ─────────────────────────────────────────────────────── */

/** IMAGE_PROVIDER, read from `env`: the same rules as provider.ts `imageProviderName`, the fake never under production. */
export function imageProviderNameFrom(env: NodeJS.ProcessEnv): ImageProviderName {
  const raw = (env['IMAGE_PROVIDER'] ?? '').trim().toLowerCase();
  if (raw === 'fake' && env['NODE_ENV'] !== 'production') return 'fake';
  if (raw === '' || raw === 'openai' || raw === 'fake') return 'openai';
  if (raw === 'cloudflare') return 'cloudflare';
  throw new ImageProviderUnavailable('IMAGE_PROVIDER is set to a provider this app does not know. Use openai or cloudflare (or fake, for tests).');
}

/** IMAGE_API_KEY, else OPENAI_API_KEY; blank is unset. Read by name; the value goes only into the request header. */
function openAiKey(env: NodeJS.ProcessEnv): string {
  return (env['IMAGE_API_KEY'] ?? '').trim() || (env['OPENAI_API_KEY'] ?? '').trim();
}

/** Where OpenAI's image API is: always OpenAI itself under production; a test's stand-in otherwise, when one is named. */
export function openAiBase(env: NodeJS.ProcessEnv): string {
  const override = (env['IMAGE_API_BASE'] ?? '').trim();
  // A test's stand-in only: production always talks to OpenAI itself.
  if (override !== '' && env['NODE_ENV'] !== 'production') return override.replace(/\/+$/, '');
  return 'https://api.openai.com';
}

interface OpenAiImageBody {
  data?: { b64_json?: unknown }[];
  usage?: { input_tokens?: unknown; output_tokens?: unknown; input_tokens_details?: { text_tokens?: unknown; image_tokens?: unknown } };
  error?: { message?: unknown; code?: unknown; type?: unknown };
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
const countOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

function openAiProvider(env: NodeJS.ProcessEnv): ImageProvider {
  const key = openAiKey(env);
  if (key === '') throw new ImageProviderUnavailable();
  const base = openAiBase(env);
  const model = IMAGE_MODEL;
  return {
    name: 'openai',
    model,
    maxPromptChars: BOARD_PROMPT_MAX,
    async draw(prompt: string): Promise<DrawOutcome> {
      if (prompt.trim() === '') throw new Error('an empty prompt is a caller mistake, not a picture of nothing');
      let response: Response;
      try {
        response = await fetch(`${base}/v1/images/generations`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, prompt, size: IMAGE_SIZE, quality: IMAGE_QUALITY, n: 1 }),
          signal: AbortSignal.timeout(DRAW_TIMEOUT_MS),
        });
      } catch (error) {
        const why = error instanceof Error && error.name === 'TimeoutError'
          ? `no answer within ${DRAW_TIMEOUT_MS / 1000} seconds`
          : providerWords(error instanceof Error ? error.message : String(error), key);
        return { kind: 'failed', status: null, reason: `The image service could not be reached: ${why}.` };
      }
      const raw = await response.text().catch(() => '');
      let body: OpenAiImageBody = {};
      try { body = JSON.parse(raw) as OpenAiImageBody; } catch { body = {}; }
      const said = typeof body.error?.message === 'string' ? body.error.message : raw;
      if (body.error?.code === 'moderation_blocked') {
        return { kind: 'refused', reason: REFUSED_WORDS };
      }
      if (response.status === 401) {
        return {
          kind: 'unavailable',
          reason: `The image service refused the key (HTTP 401): check IMAGE_API_KEY, or OPENAI_API_KEY when IMAGE_API_KEY is not set. It said: ${providerWords(said, key)}`,
        };
      }
      if (!response.ok) {
        return { kind: 'failed', status: response.status, reason: `The image service answered HTTP ${response.status}: ${providerWords(said, key) || 'with no reason given'}` };
      }
      const encoded = body.data?.[0]?.b64_json;
      if (typeof encoded !== 'string' || encoded === '') {
        return { kind: 'failed', status: response.status, reason: 'The image service answered without a picture.' };
      }
      const bytes = new Uint8Array(Buffer.from(encoded, 'base64'));
      const contentType = pictureType(bytes);
      if (contentType === null) {
        return { kind: 'failed', status: response.status, reason: 'The image service answered with something that is not a PNG or a JPEG.' };
      }
      const usage: ImageUsage = {
        inputTokens: count(body.usage?.input_tokens),
        textTokens: countOrNull(body.usage?.input_tokens_details?.text_tokens),
        imageTokens: countOrNull(body.usage?.input_tokens_details?.image_tokens),
        outputTokens: count(body.usage?.output_tokens),
      };
      return {
        kind: 'drawn',
        image: {
          bytes, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
          // Priced from the tokens the service reported, never from a per-picture table.
          costUsd: imagePriceUsd(model, usage, false),
          model, provider: 'openai', contentType,
        },
      };
    },
  };
}

function fakeProvider(): ImageProvider {
  return {
    name: 'fake',
    model: FAKE_IMAGE_MODEL,
    maxPromptChars: BOARD_PROMPT_MAX,
    async draw(prompt: string): Promise<DrawOutcome> {
      if (prompt.trim() === '') throw new Error('an empty prompt is a caller mistake, not a picture of nothing');
      const inputTokens = Math.max(1, Math.round(prompt.length / 4));
      const outputTokens = 196;
      return {
        kind: 'drawn',
        image: {
          bytes: samplePng(prompt, 1024), inputTokens, outputTokens,
          // The real model's price, through the same table, so pricing is driven too.
          costUsd: imagePriceUsd(IMAGE_MODEL, { inputTokens, textTokens: inputTokens, imageTokens: 0, outputTokens }, false),
          model: FAKE_IMAGE_MODEL, provider: 'fake', contentType: 'image/png',
        },
      };
    },
  };
}

function cloudflareProvider(env: NodeJS.ProcessEnv): ImageProvider {
  const missing = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN'].filter((n) => (env[n] ?? '').trim() === '');
  if (missing.length > 0) throw new ImageProviderUnavailable(`IMAGE_PROVIDER=cloudflare needs ${missing.join(' and ')}, which ${missing.length === 1 ? 'is' : 'are'} not set.`);
  const model = (env['CLOUDFLARE_IMAGE_MODEL'] ?? '').trim() || CLOUDFLARE_DEFAULT_IMAGE_MODEL;
  return {
    name: 'cloudflare',
    model,
    maxPromptChars: CLOUDFLARE_MAX_PROMPT,
    async draw(prompt: string): Promise<DrawOutcome> {
      try {
        const image = await drawBriefImage({ prompt, size: '1024x1024', reference: null });
        return image === null
          ? { kind: 'failed', status: null, reason: 'The image service (Cloudflare) returned no picture.' }
          : { kind: 'drawn', image };
      } catch (error) {
        if (error instanceof ImageRefused) return { kind: 'refused', reason: 'The image service declined these words, so nothing was drawn.' };
        if (error instanceof ImageCapabilityMissing) return { kind: 'failed', status: null, reason: error.message };
        if (error instanceof ImageProviderUnavailable) return { kind: 'unavailable', reason: error.message };
        throw error;
      }
    },
  };
}

/**
 * The provider IMAGE_PROVIDER names, ready to draw. Throws
 * `ImageProviderUnavailable` naming what is missing; nothing is sent.
 */
export function imageProviderFor(env: NodeJS.ProcessEnv = process.env): ImageProvider {
  switch (imageProviderNameFrom(env)) {
    case 'fake': return fakeProvider();
    case 'cloudflare': return cloudflareProvider(env);
    case 'openai': return openAiProvider(env);
  }
}

export interface ImageServiceStatus {
  ready: boolean;
  /** The fake is installed: pictures say SAMPLE and no model runs. */
  fake: boolean;
  provider: ImageProviderName | null;
  model: string | null;
  /** For a person: what draws, before anything is drawn. */
  label: string | null;
  /** Why it is not ready, for whoever sets it up — names a variable, never a value. */
  missing: string | null;
}

/** Whether a picture could be drawn now, checked by NAME only. */
export function imageServiceStatus(env: NodeJS.ProcessEnv = process.env): ImageServiceStatus {
  try {
    const p = imageProviderFor(env);
    return {
      ready: true, fake: p.name === 'fake', provider: p.name, model: p.model,
      label: p.name === 'fake' ? 'Sample pictures — no model runs' : p.name === 'cloudflare' ? `Cloudflare ${p.model}` : `OpenAI ${p.model}`,
      missing: null,
    };
  } catch (error) {
    if (!(error instanceof ImageProviderUnavailable)) throw error;
    return { ready: false, fake: false, provider: null, model: null, label: null, missing: error.message };
  }
}
