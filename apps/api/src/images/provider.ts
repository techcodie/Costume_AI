/**
 * The image provider call. ONE PLACE, so the key is read once and the cost
 * arithmetic has one home.
 *
 * ── WHY THIS IS NOT IN @costume/llm ──
 *
 * That package is the TEXT contract: one schema generated outward to several
 * providers, a prompt version, a spend ledger built around per-scene batches.
 * None of it applies here. Anthropic does not generate images at all, so text
 * and images are different providers by necessity — a separate key, a separate
 * cost line, a separate ceiling. Folding images into the text package would
 * make one meter out of two, and a shared meter is harder to control than two
 * plain ones.
 *
 * ── THERE IS A FAKE NOW, AND THE OLD REASONING WAS HALF RIGHT ──
 *
 * This used to say nothing falls back to a fake, "because a placeholder image
 * is worse than none: it looks like an answer." That is true of a SCREEN and
 * false of a TEST. A fake cannot validate pixels and does not try; it
 * validates the plumbing, which is where the byte-identity guarantee lives.
 * See `fake-image.ts`. It is unreachable under NODE_ENV=production.
 *
 * ── AND IT RETURNS NULL RATHER THAN THROWING ON A REFUSAL ──
 *
 * A provider that declines to draw a garment is an ordinary outcome for
 * screenplay material — period military dress, a bloodied costume — and the
 * route answers 502 with a remedy. Measured in the spike: 0 refusals in 20, so
 * this path is rare rather than theoretical, and rare paths are the ones that
 * are wrong when they finally run.
 */
import process from 'node:process';

import { imageCostUsd, imageSplitCostUsd, IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from './garment-image.js';
import { fakeBriefImage, fakeGarmentImage, fakeImagesInstalled, FakeImageRefused } from './fake-image.js';
import { pictureType } from './picture-type.js';

/** Who draws: OpenAI's image API, Cloudflare Workers AI, or the fake (never under production). */
export type ImageProviderName = 'openai' | 'cloudflare' | 'fake';

export interface GeneratedImage {
  bytes: Uint8Array;
  inputTokens: number;
  outputTokens: number;
  /** NULL is UNKNOWN — a model with no price on file. Never zero. */
  costUsd: number | null;
  /** The model that drew it, as recorded and labelled: `gpt-image-2`, `@cf/black-forest-labs/flux-1-schnell`, `fake-image`. */
  model: string;
  provider: ImageProviderName;
  /** What the bytes ARE, read from them: OpenAI sends PNG, Cloudflare's FLUX sends JPEG. */
  contentType: 'image/png' | 'image/jpeg';
}

export class ImageProviderUnavailable extends Error {
  constructor(message?: string) {
    super(
      message
      ?? 'No image provider key is configured. Set IMAGE_API_KEY (or OPENAI_API_KEY), or '
      + 'IMAGE_PROVIDER=cloudflare with CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN. '
      + 'For tests, IMAGE_PROVIDER=fake answers the same shape without spending — '
      + 'it validates the plumbing, never the picture, and refuses to run under '
      + 'NODE_ENV=production.',
    );
    this.name = 'ImageProviderUnavailable';
  }
}

/**
 * The provider in use CANNOT do what was asked — draw from a reference
 * picture, or draw at a size it does not draw. Said in words, before anything
 * is sent or spent: an honest "this service cannot" beats a picture that
 * ignored the reference and looks like it honoured it.
 */
export class ImageCapabilityMissing extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageCapabilityMissing';
  }
}

/* ── which provider ──────────────────────────────────────────────────────── */

/**
 * IMAGE_PROVIDER, read each call: `fake` (never under production), `cloudflare`,
 * or `openai` (the default, and what an empty value means).
 *
 * AN UNKNOWN VALUE IS REFUSED, not read as the default. A typo of `cloudflare`
 * that fell through to OpenAI would bill the OpenAI key somebody set for
 * something else — failing closed on money, as LLM_PROVIDER does.
 */
export function imageProviderName(env: NodeJS.ProcessEnv = process.env): ImageProviderName {
  if (fakeImagesInstalled()) return 'fake';
  const raw = (env['IMAGE_PROVIDER'] ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'openai' || raw === 'fake') return 'openai';
  if (raw === 'cloudflare') return 'cloudflare';
  throw new ImageProviderUnavailable(`IMAGE_PROVIDER is set to a provider this app does not know. Use openai or cloudflare (or fake, for tests).`);
}

/** The model a provider draws with, for a label before anything is drawn (settings). */
export function imageModelFor(name: ImageProviderName, env: NodeJS.ProcessEnv = process.env): string {
  switch (name) {
    case 'fake': return 'fake-image';
    case 'openai': return IMAGE_MODEL;
    case 'cloudflare': return (env['CLOUDFLARE_IMAGE_MODEL'] ?? '').trim() || CLOUDFLARE_DEFAULT_IMAGE_MODEL;
  }
}

/* ── Cloudflare Workers AI ───────────────────────────────────────────────── */

/**
 * FLUX.1 [schnell] on Workers AI. Its documented output is
 * `{ result: { image: <base64 JPEG> } }`; its input `prompt` (at most 2,048
 * characters) and `steps` (default 4, at most 8). It takes no reference
 * picture and no size, so an edit and a 2048 picture are refused before the
 * call ({@link ImageCapabilityMissing}).
 *
 * Read from Cloudflare's model page, not from a live call: no token exists on
 * the machine this was written on. The response is therefore parsed by what
 * it IS rather than trusted to be what was documented — a JSON body with a
 * base64 `result.image`, or the raw bytes some other Workers AI image models
 * send — and the bytes' own signature says PNG or JPEG.
 */
export const CLOUDFLARE_DEFAULT_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
/** FLUX.1 [schnell]'s documented prompt limit. */
export const CLOUDFLARE_MAX_PROMPT = 2_048;
/** What it draws, measured off the bytes it returns rather than assumed — the callers check. */
export const CLOUDFLARE_DRAWS_PX = 1024;

interface CloudflareConfig { accountId: string; token: string; model: string; base: string; priceUsd: number | null }

function cloudflareConfig(env: NodeJS.ProcessEnv = process.env): CloudflareConfig {
  const missing = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN'].filter((n) => (env[n] ?? '').trim() === '');
  if (missing.length > 0) {
    throw new ImageProviderUnavailable(`IMAGE_PROVIDER=cloudflare needs ${missing.join(' and ')}, which ${missing.length === 1 ? 'is' : 'are'} not set.`);
  }
  /*
   * A PRICE PER PICTURE, OR UNKNOWN. Workers AI bills in "neurons" against a
   * daily free allocation, and what one picture costs depends on the model and
   * its steps; this app holds no table for it. So with no price set, every
   * picture's cost is NULL ("cost unknown"), never 0. A free allocation is
   * DECLARED with CLOUDFLARE_IMAGE_PRICE_USD=0.
   */
  const rawPrice = (env['CLOUDFLARE_IMAGE_PRICE_USD'] ?? '').trim();
  let priceUsd: number | null = null;
  if (rawPrice !== '') {
    priceUsd = Number(rawPrice);
    if (!Number.isFinite(priceUsd) || priceUsd < 0) {
      throw new ImageProviderUnavailable('CLOUDFLARE_IMAGE_PRICE_USD is not a number of US dollars a picture (0 or more).');
    }
  }
  return {
    accountId: (env['CLOUDFLARE_ACCOUNT_ID'] ?? '').trim(),
    token: (env['CLOUDFLARE_AI_TOKEN'] ?? '').trim(),
    model: imageModelFor('cloudflare', env),
    // Tests point this at a local stand-in; production never sets it.
    base: ((env['CLOUDFLARE_API_BASE'] ?? '').trim() || 'https://api.cloudflare.com/client/v4').replace(/\/+$/, ''),
    priceUsd,
  };
}

/** Never print a token: a body that echoes it back has it masked before it is kept anywhere. */
const mask = (text: string, token: string): string => (token.length >= 8 ? text.split(token).join(`****${token.slice(-4)}`) : text);

/**
 * One picture from Workers AI, or NULL when the service returned none.
 * A refused token is `ImageProviderUnavailable` (it is a setting, not a bad
 * picture); a prompt over the model's limit is `ImageCapabilityMissing`.
 */
async function drawCloudflare(prompt: string): Promise<GeneratedImage | null> {
  const c = cloudflareConfig();
  if (prompt.length > CLOUDFLARE_MAX_PROMPT) {
    throw new ImageCapabilityMissing(`Cloudflare's image model reads at most ${CLOUDFLARE_MAX_PROMPT.toLocaleString('en-GB')} characters of description; this one is ${prompt.length.toLocaleString('en-GB')}. Shorten it.`);
  }
  const response = await fetch(`${c.base}/accounts/${encodeURIComponent(c.accountId)}/ai/run/${c.model}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` },
    body: JSON.stringify({ prompt }),
  });
  if (response.status === 401 || response.status === 403) {
    await response.text().catch(() => '');
    throw new ImageProviderUnavailable(mask(`Cloudflare refused the token (HTTP ${response.status}): check CLOUDFLARE_AI_TOKEN and CLOUDFLARE_ACCOUNT_ID.`, c.token));
  }
  if (!response.ok) {
    await response.text().catch(() => '');
    return null;
  }
  let bytes: Uint8Array | null = null;
  if ((response.headers.get('content-type') ?? '').startsWith('image/')) {
    bytes = new Uint8Array(await response.arrayBuffer());
  } else {
    const body = await response.json().catch(() => null) as { result?: { image?: unknown }; success?: unknown } | null;
    const encoded = body?.result?.image;
    if (body?.success !== false && typeof encoded === 'string' && encoded !== '') bytes = new Uint8Array(Buffer.from(encoded, 'base64'));
  }
  if (bytes === null) return null;
  const contentType = pictureType(bytes);
  if (contentType === null) return null;
  return { bytes, inputTokens: 0, outputTokens: 0, costUsd: c.priceUsd, model: c.model, provider: 'cloudflare', contentType };
}

/** Refuse a reference picture on Cloudflare, before anything is sent. */
function noEditsOnCloudflare(model: string): never {
  throw new ImageCapabilityMissing(
    `The image service set up here (Cloudflare, ${model}) draws from words only and cannot take a reference picture, so nothing was drawn or spent. `
    + 'Draw from the words alone, or use OpenAI images (IMAGE_PROVIDER=openai) for pictures that follow a reference.',
  );
}

/** The provider's safety system refused the request (OpenAI `moderation_blocked`); no picture, nothing to retry as-is. */
export class ImageRefused extends Error {
  constructor() {
    super('The image provider refused this request.');
    this.name = 'ImageRefused';
  }
}

/**
 * WHY NO PICTURE CAME BACK (0234). The three OpenAI draws below return null
 * when the service answers without a picture. A caller that passes a
 * `DrawFailure` gets the reason written into it: the service's own words in
 * one line, with any echo of the key masked to its last four characters, so a
 * screen can say why instead of "no picture". A caller that passes none is
 * answered exactly as before.
 */
export interface DrawFailure { reason: string | null; status: number | null; refused: boolean }

/** A fresh, empty `DrawFailure` for one draw. */
export const drawFailure = (): DrawFailure => ({ reason: null, status: null, refused: false });

/**
 * How long one picture may take before the call is abandoned: a hung service must not hold a request, and its locks.
 * Three minutes: generous for one picture at the low quality every route here asks for, and under the five minutes
 * after which Node's own fetch stops waiting for an answer, with no reason a person can read.
 */
export const DRAW_TIMEOUT_MS = 180_000;
/** The longest a provider's own words are kept in a reason. */
export const REASON_MAX = 200;
/** What a safety refusal is called, wherever it is said. */
export const REFUSED_WORDS = 'The image service\'s safety system declined these words, so nothing was drawn.';

/** A key never leaves this process: any echo of it is masked to its last four characters. */
export function maskKey(text: string, key: string): string {
  return key.length >= 8 ? text.split(key).join(`****${key.slice(-4)}`) : text;
}

/** A provider's own words, one line, masked and cut. */
export function providerWords(raw: string, key: string): string {
  const one = maskKey(raw, key).replace(/\s+/g, ' ').trim();
  return one.length > REASON_MAX ? `${one.slice(0, REASON_MAX - 1)}…` : one;
}

/** What a studio is told when a draw noted no reason at all. */
export const NO_PICTURE = 'The image service returned no picture, so nothing was kept.';

/**
 * WHAT A STUDIO IS TOLD WHEN NO PICTURE CAME BACK. A `DrawFailure`'s reason is
 * the PLATFORM's: it names the platform's variables and quotes the image
 * service's own words, which carry the platform account's organisation id,
 * its limits and billing, and the service's own echo of the key. A studio's
 * people can act on none of that and it is not theirs to read. So every
 * picture route answers them with this — a fixed sentence chosen from the
 * HTTP status alone — and logs the reason with `logNoPicture` for the
 * platform team.
 */
export function noPictureSentence(failure: Pick<DrawFailure, 'reason' | 'status' | 'refused'>): string {
  if (failure.refused) return REFUSED_WORDS;
  if (failure.reason === null) return NO_PICTURE;
  const s = failure.status;
  if (s === null) return 'The image service could not be reached, so no picture was kept. Try again in a few minutes.';
  if (s === 401 || s === 403) {
    return `The image service turned down the platform’s account (HTTP ${s}), so no picture was kept. Trying again will not help: the platform team has to fix this.`;
  }
  // A rate limit and a spent quota are both 429: neither "busy" nor "try in a minute" is true of both.
  if (s === 429) return 'The image service is not taking more pictures just now (HTTP 429), so no picture was kept. Try again later; if it keeps happening, tell the platform team.';
  if (s >= 500) return `The image service failed (HTTP ${s}), so no picture was kept. Try again in a few minutes.`;
  if (s >= 200 && s < 300) return 'The image service answered without a picture, so nothing was kept. Try again.';
  return `The image service could not make this picture (HTTP ${s}), so nothing was kept.`;
}

/** The platform's reason, for the platform team: written to the server's log, never sent to a studio. */
export function logNoPicture(
  log: { warn: (details: Record<string, unknown>, message: string) => void },
  failure: Pick<DrawFailure, 'reason' | 'status'>,
): void {
  log.warn({ imageStatus: failure.status, imageReason: failure.reason }, 'the image service returned no picture');
}

/** Writes the reason into the caller's `DrawFailure`, when there is one, and answers the null the draw returns. */
function noted(failure: DrawFailure | undefined, reason: string, status: number | null, refused = false): null {
  if (failure !== undefined) {
    failure.reason = reason;
    failure.status = status;
    failure.refused = refused;
  }
  return null;
}

/** One request to OpenAI's image API, bounded in time. Not reaching it is a reason (null), never an exception. */
async function askOpenAi(
  path: '/v1/images/generations' | '/v1/images/edits',
  init: { headers: Record<string, string>; body: string | FormData },
  key: string,
  failure: DrawFailure | undefined,
): Promise<Response | null> {
  try {
    return await fetch(`https://api.openai.com${path}`, { method: 'POST', ...init, signal: AbortSignal.timeout(DRAW_TIMEOUT_MS) });
  } catch (error) {
    const why = error instanceof Error && error.name === 'TimeoutError'
      ? `no answer within ${DRAW_TIMEOUT_MS / 1000} seconds`
      : providerWords(error instanceof Error ? error.message : String(error), key);
    return noted(failure, `The image service could not be reached: ${why}.`, null);
  }
}

interface OpenAiAnswer {
  data?: { b64_json?: unknown }[];
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { text_tokens?: number; image_tokens?: number } };
  error?: { message?: unknown; code?: unknown };
}

/** The answer, read once. One that is not JSON (a proxy's error page) is an empty body and its text, not an exception. */
async function readAnswer(response: Response): Promise<{ body: OpenAiAnswer; raw: string }> {
  const raw = await response.text().catch(() => '');
  try {
    const parsed: unknown = JSON.parse(raw);
    return { body: typeof parsed === 'object' && parsed !== null ? parsed as OpenAiAnswer : {}, raw };
  } catch {
    return { body: {}, raw };
  }
}

/** Why an answer carried no picture, in words a person can act on. */
function withoutPicture(response: Response, answer: { body: OpenAiAnswer; raw: string }, key: string): string {
  if (response.ok) return 'The image service answered without a picture.';
  const said = typeof answer.body.error?.message === 'string' ? answer.body.error.message : answer.raw;
  const words = providerWords(said, key) || 'with no reason given';
  return response.status === 401
    ? `The image service refused the key (HTTP 401): check IMAGE_API_KEY, or OPENAI_API_KEY when IMAGE_API_KEY is not set. It said: ${words}`
    : `The image service answered HTTP ${response.status}: ${words}`;
}

/** The picture in an answer, or null when there is none. */
function pictureIn(body: OpenAiAnswer): string | null {
  const encoded = body.data?.[0]?.b64_json;
  return typeof encoded === 'string' && encoded !== '' ? encoded : null;
}

/**
 * IMAGE_API_KEY first, so images can be metered on their own key.
 *
 * Falls back to OPENAI_API_KEY because they are the same provider today, and a
 * second key nobody has set would make the feature unreachable for no benefit.
 */
function apiKey(): string {
  // Blank is unset: the production compose passes IMAGE_API_KEY through empty when it is not set.
  const key = (process.env['IMAGE_API_KEY'] ?? '').trim() || (process.env['OPENAI_API_KEY'] ?? '').trim();
  if (key === '') throw new ImageProviderUnavailable();
  return key;
}

/**
 * THE EDIT PATH — a garment drawn WITH a reference image supplied.
 *
 * ── WHY A SECOND FUNCTION AND NOT A FLAG ──
 *
 * `/v1/images/edits` is a different endpoint, a different encoding
 * (multipart, not JSON) and a different bill: the input image is charged as
 * INPUT TOKENS, which `/generations` has almost none of. Folding it into the
 * call above behind a boolean would hide all three behind one name.
 *
 * ── ONE REFERENCE, ONE GARMENT ──
 *
 * `reference` is a single image on purpose. Sending several swatches and
 * asking for several garments is a plate, and a plate cannot say WHICH swatch
 * governed which garment — the association would exist only in the prompt
 * text, which is exactly the kind of claim nothing can check afterwards.
 *
 * ── UNMEASURED UNTIL IT IS MEASURED ──
 *
 * Whether passing a flat colour swatch as the image-to-edit yields a garment
 * in that colour, or merely a modified swatch, is an open question at the time
 * of writing. The caller is a probe. Nothing in the product calls this yet.
 */
export async function editGarmentImage(
  prompt: string,
  reference: { bytes: Uint8Array; filename: string; contentType: string },
  failure?: DrawFailure,
): Promise<GeneratedImage | null> {
  /*
   * The swatch path gets a fake too, and it is a DIFFERENT image from the word
   * path's — the prompt carries the swatch clause, so the digest differs. A
   * fake that answered both paths identically would make the render-path
   * plumbing untestable.
   */
  if (fakeImagesInstalled()) {
    if (reference.bytes.length === 0) {
      throw new FakeImageRefused('an edit was asked for with no reference image');
    }
    return fakeGarmentImage(prompt);
  }
  if (imageProviderName() === 'cloudflare') noEditsOnCloudflare(imageModelFor('cloudflare'));
  const form = new FormData();
  form.append('model', IMAGE_MODEL);
  form.append('prompt', prompt);
  form.append('size', IMAGE_SIZE);
  form.append('quality', IMAGE_QUALITY);
  form.append('n', '1');
  form.append(
    'image',
    new Blob([reference.bytes], { type: reference.contentType }),
    reference.filename,
  );

  const key = apiKey();
  // No content-type header: fetch sets it, WITH the multipart boundary.
  const response = await askOpenAi('/v1/images/edits', { headers: { authorization: `Bearer ${key}` }, body: form }, key, failure);
  if (response === null) return null;
  const answer = await readAnswer(response);
  const { body } = answer;

  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0;
  const encoded = pictureIn(body);
  if (body.error?.code === 'moderation_blocked') throw new ImageRefused();
  if (!response.ok || encoded === null) return noted(failure, withoutPicture(response, answer, key), response.status);

  return {
    bytes: new Uint8Array(Buffer.from(encoded, 'base64')),
    inputTokens,
    outputTokens,
    costUsd: imageCostUsd(inputTokens, outputTokens),
    model: IMAGE_MODEL, provider: 'openai', contentType: 'image/png',
  };
}

export async function generateGarmentImage(prompt: string, failure?: DrawFailure): Promise<GeneratedImage | null> {
  /*
   * THE FAKE, WHEN IT IS INSTALLED. Never under production — see
   * `fakeImagesInstalled`. It exists to demonstrate the plumbing end to end:
   * a regeneration writes a new key, orphans the old object, and leaves every
   * other cell byte-identical. That claim is the reason this architecture was
   * chosen over masked editing, and it was previously asserted as a mechanism
   * rather than run.
   */
  if (fakeImagesInstalled()) return fakeGarmentImage(prompt);
  if (imageProviderName() === 'cloudflare') return drawCloudflare(prompt);
  const key = apiKey();
  const response = await askOpenAi('/v1/images/generations', {
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: IMAGE_MODEL, prompt, size: IMAGE_SIZE, quality: IMAGE_QUALITY, n: 1,
    }),
  }, key, failure);
  if (response === null) return null;
  const answer = await readAnswer(response);
  const { body } = answer;

  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0;
  const encoded = pictureIn(body);
  // A refusal stays a null here, as it always was; the reason says it was one.
  if (body.error?.code === 'moderation_blocked') return noted(failure, REFUSED_WORDS, response.status, true);
  if (!response.ok || encoded === null) return noted(failure, withoutPicture(response, answer, key), response.status);

  return {
    bytes: new Uint8Array(Buffer.from(encoded, 'base64')),
    inputTokens,
    outputTokens,
    /*
     * Priced from the tokens the provider reported, not from a table of
     * per-image figures. The published token table said 1056 output tokens for
     * this tier; the measured value was 1756, which is a 65% difference on
     * every image. The bill is what the provider says it is.
     */
    costUsd: imageCostUsd(inputTokens, outputTokens),
    model: IMAGE_MODEL, provider: 'openai', contentType: 'image/png',
  };
}

/**
 * A BRIEF'S PICTURE (Update 5, Prompt 10c): the Image workspace's prompt, with
 * the marked reference when the brief has one, at the size asked for.
 *
 * Its own function rather than a size argument on the two above: those draw
 * one garment at the measured 1024 and their callers rely on it. This one
 * sends `size` (1024x1024 or 2048x2048 — gpt-image-2 draws both natively,
 * read 2026-11-22), and prices an edit's picture as IMAGE input
 * (`imageSplitCostUsd`), which the edit path above does not.
 *
 * Returns null when the service returns no picture; throws ImageRefused when
 * its safety system declines, and ImageProviderUnavailable with no key.
 */
export async function drawBriefImage(input: {
  prompt: string;
  size: '1024x1024' | '2048x2048';
  reference: { bytes: Uint8Array; filename: string; contentType: string } | null;
  /** Filled in with the reason when no picture comes back. */
  failure?: DrawFailure;
}): Promise<GeneratedImage | null> {
  const px = input.size === '2048x2048' ? 2048 : 1024;
  if (fakeImagesInstalled()) return fakeBriefImage(input.prompt, px, input.reference?.bytes ?? null);
  if (imageProviderName() === 'cloudflare') {
    const model = imageModelFor('cloudflare');
    if (input.reference !== null) noEditsOnCloudflare(model);
    if (px !== CLOUDFLARE_DRAWS_PX) {
      throw new ImageCapabilityMissing(`The image service set up here (Cloudflare, ${model}) draws ${CLOUDFLARE_DRAWS_PX} px pictures only, so nothing was drawn or spent. Choose 1024 or 512.`);
    }
    return drawCloudflare(input.prompt);
  }
  const key = apiKey();
  let response: Response | null;
  if (input.reference === null) {
    response = await askOpenAi('/v1/images/generations', {
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: IMAGE_MODEL, prompt: input.prompt, size: input.size, quality: IMAGE_QUALITY, n: 1 }),
    }, key, input.failure);
  } else {
    const form = new FormData();
    form.append('model', IMAGE_MODEL);
    form.append('prompt', input.prompt);
    form.append('size', input.size);
    form.append('quality', IMAGE_QUALITY);
    form.append('n', '1');
    form.append('image', new Blob([input.reference.bytes], { type: input.reference.contentType }), input.reference.filename);
    response = await askOpenAi('/v1/images/edits', { headers: { authorization: `Bearer ${key}` }, body: form }, key, input.failure);
  }
  if (response === null) return null;
  const answer = await readAnswer(response);
  const { body } = answer;
  if (body.error?.code === 'moderation_blocked') throw new ImageRefused();
  const encoded = pictureIn(body);
  if (!response.ok || encoded === null) return noted(input.failure, withoutPicture(response, answer, key), response.status);
  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0;
  return {
    bytes: new Uint8Array(Buffer.from(encoded, 'base64')),
    inputTokens,
    outputTokens,
    costUsd: imageSplitCostUsd({
      inputTokens,
      textTokens: body.usage?.input_tokens_details?.text_tokens ?? null,
      imageTokens: body.usage?.input_tokens_details?.image_tokens ?? null,
      outputTokens,
    }),
    model: IMAGE_MODEL,
    provider: 'openai',
    contentType: 'image/png',
  };
}
