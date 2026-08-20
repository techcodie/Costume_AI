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
      'No image provider key is configured. Set IMAGE_API_KEY (or OPENAI_API_KEY) — '
      + 'nothing here falls back to a fake, because a placeholder image is worse '
      + 'than none: it looks like an answer.',
    );
    this.name = 'ImageProviderUnavailable';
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

export async function generateGarmentImage(prompt: string): Promise<GeneratedImage | null> {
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
