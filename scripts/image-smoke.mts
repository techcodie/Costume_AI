/**
 * ONE REAL PICTURE, ONCE, WHERE THE KEY IS — the step that turns "tested against a stand-in" into "tested".
 *
 * The mood board's "Generate images from my notes" is tested end to end with the fake provider and against a local
 * stand-in for OpenAI's API, which proves the request, the answer's shape, the arithmetic and every failure path.
 * Neither proves that the live key may use the image model. This draws ONE picture through the same provider the
 * route uses (apps/api/src/images/image-provider.ts), from a prompt built by the same builder from three invented
 * notes — no script material — and reports what came back. Run it before turning on the "AI pictures from
 * mood-board notes" switch.
 *
 * On the live server, inside the API container (which holds OPENAI_API_KEY; NODE_ENV=production, so the fake and the
 * stand-in address are both ignored):
 *
 *   docker compose -f docker-compose.prod.yml exec api /app/node_modules/.bin/tsx /app/scripts/image-smoke.mts /tmp/image-smoke.png
 *   docker compose -f docker-compose.prod.yml cp api:/tmp/image-smoke.png ./image-smoke.png
 *
 * It spends one picture at the measured "low" quality. It prints the provider, model, size, tokens, cost and the
 * first characters of the picture's sha256 — never a key. A refusal or failure prints the service's own reason
 * (any key in it masked) and exits 1.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import process from 'node:process';

import { buildBoardPrompt } from '../apps/api/src/images/board-prompt.js';
import { imageProviderFor, IMAGE_PRICES_VERIFIED_AT } from '../apps/api/src/images/image-provider.js';
import { pictureSize } from '../apps/api/src/images/picture-type.js';
import { ImageProviderUnavailable } from '../apps/api/src/images/provider.js';

const out = process.argv[2];
if (out === undefined || out.trim() === '') {
  console.error('Usage: tsx scripts/image-smoke.mts <where-to-save.png>');
  process.exit(2);
}

/** Three invented notes, one per kind the builder reads. Nothing here comes from a script. */
const { prompt, lines } = buildBoardPrompt([{
  id: '00000000-0000-4000-8000-000000000001',
  createdAt: '2026-12-19T00:00:00.000Z',
  note: 'A long kurta with a band collar and side slits',
  changeNote: 'Hand block print along the hem',
  pins: [{ id: '00000000-0000-4000-8000-000000000002', createdAt: '2026-12-19T00:00:01.000Z', label: 'Buttons', comment: 'Five small covered buttons down the placket' }],
}], 'whole');

let provider;
try {
  provider = imageProviderFor();
} catch (error) {
  if (error instanceof ImageProviderUnavailable) {
    console.error(`Not set up: ${error.message}`);
    process.exit(1);
  }
  throw error;
}

console.log(`provider ${provider.name} · model ${provider.model} · prompt ${prompt.length} characters from ${lines.length} notes`);
const started = Date.now();
const outcome = await provider.draw(prompt);
const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (outcome.kind !== 'drawn') {
  console.error(`${outcome.kind} after ${seconds}s: ${outcome.reason}`);
  process.exit(1);
}
const image = outcome.image;
const size = pictureSize(image.bytes);
writeFileSync(out, image.bytes);
console.log([
  `drawn in ${seconds}s`,
  `${image.provider} ${image.model}`,
  size === null ? 'size unreadable' : `${size.width} × ${size.height} ${image.contentType}`,
  `${image.inputTokens} input + ${image.outputTokens} output tokens`,
  image.costUsd === null ? 'cost unknown (no price on file for this model)' : `$${image.costUsd.toFixed(4)} at prices read ${IMAGE_PRICES_VERIFIED_AT}`,
  `sha256 ${createHash('sha256').update(image.bytes).digest('hex').slice(0, 12)}…`,
  `saved to ${out}`,
].join(' · '));
