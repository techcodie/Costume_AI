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

import { imageCostUsd, IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from './garment-image.js';
import { fakeGarmentImage, fakeImagesInstalled, FakeImageRefused } from './fake-image.js';

export interface GeneratedImage {
  bytes: Uint8Array;
  inputTokens: number;
  outputTokens: number;
  /** NULL is UNKNOWN — a model with no price on file. Never zero. */
  costUsd: number | null;
}

export class ImageProviderUnavailable extends Error {
  constructor() {
    super(
      'No image provider key is configured. Set IMAGE_API_KEY (or OPENAI_API_KEY). '
      + 'For tests, IMAGE_PROVIDER=fake answers the same shape without spending — '
      + 'it validates the plumbing, never the picture, and refuses to run under '
      + 'NODE_ENV=production.',
    );
    this.name = 'ImageProviderUnavailable';
  }
}

/** The provider's safety system refused the request (OpenAI `moderation_blocked`); no picture, nothing to retry as-is. */
export class ImageRefused extends Error {
  constructor() {
    super('The image provider refused this request.');
    this.name = 'ImageRefused';
  }
}

/**
 * IMAGE_API_KEY first, so images can be metered on their own key.
 *
 * Falls back to OPENAI_API_KEY because they are the same provider today, and a
 * second key nobody has set would make the feature unreachable for no benefit.
 */
function apiKey(): string {
  const key = (process.env['IMAGE_API_KEY'] ?? process.env['OPENAI_API_KEY'] ?? '').trim();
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

  const response = await fetch('https://api.openai.com/v1/images/edits', {
    // No content-type header: fetch sets it, WITH the multipart boundary.
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey()}` },
    body: form,
  });
  const body = await response.json() as {
    data?: { b64_json?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
    error?: { message?: string; code?: string };
  };

  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0;
  const encoded = body.data?.[0]?.b64_json;
  if (body.error?.code === 'moderation_blocked') throw new ImageRefused();
  if (!response.ok || encoded === undefined) return null;

  return {
    bytes: new Uint8Array(Buffer.from(encoded, 'base64')),
    inputTokens,
    outputTokens,
    costUsd: imageCostUsd(inputTokens, outputTokens),
  };
}

export async function generateGarmentImage(prompt: string): Promise<GeneratedImage | null> {
  /*
   * THE FAKE, WHEN IT IS INSTALLED. Never under production — see
   * `fakeImagesInstalled`. It exists to demonstrate the plumbing end to end:
   * a regeneration writes a new key, orphans the old object, and leaves every
   * other cell byte-identical. That claim is the reason this architecture was
   * chosen over masked editing, and it was previously asserted as a mechanism
   * rather than run.
   */
  if (fakeImagesInstalled()) return fakeGarmentImage(prompt);
  const response = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey()}` },
    body: JSON.stringify({
      model: IMAGE_MODEL, prompt, size: IMAGE_SIZE, quality: IMAGE_QUALITY, n: 1,
    }),
  });
  const body = await response.json() as {
    data?: { b64_json?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0;
  const encoded = body.data?.[0]?.b64_json;
  if (!response.ok || encoded === undefined) return null;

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
  };
}
