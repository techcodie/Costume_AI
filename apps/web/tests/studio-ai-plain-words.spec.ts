/**
 * ══ THE STUDIO SAYS "NOT SET UP" IN A PERSON'S WORDS ══
 * (before the deploy — the leftover clutter, 23 November 2026)
 *
 * With no image provider, the Customize studio's AI request tab told the
 * person to "add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API"
 * — twice, in its provider line and under the disabled button. Only an
 * operator can do that. It now says what the Image workspace and the
 * hairstyle generator say: it is not set up for this studio yet. An edit
 * refused for the same reason (503 `image_provider_unavailable`, whose detail
 * is the API's operator sentence) says the same.
 *
 * ── WHY TWO RESPONSES ARE REWRITTEN IN FLIGHT ──
 *
 * This suite's API runs IMAGE_PROVIDER=fake for every test
 * (moodboards-edits.spec.ts), so it never answers "unavailable". The first
 * test takes the API's real estimate and replaces only its `provider` with
 * the shape the API sends when no key is set (routes/moodboard-edits.ts,
 * `providerState`), the reason being the API's own sentence; the second
 * answers the edit request with the API's 503 for the same case. Everything
 * else on the tab is the real server's.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { openMoodboards, openStudio, placePin, png, seedBoard, uploadTo } from './moodboard-helpers';

/** apps/api/src/images/provider.ts, `ImageProviderUnavailable`: what the API says when no key is set. */
const OPERATOR_SENTENCE = 'No image provider key is configured. Set IMAGE_API_KEY (or OPENAI_API_KEY). '
  + 'For tests, IMAGE_PROVIDER=fake answers the same shape without spending — '
  + 'it validates the plumbing, never the picture, and refuses to run under NODE_ENV=production.';
const NOT_SET_UP = 'AI edits are not set up for this studio yet, so no picture can be edited.';
/** Anything an operator, not a designer, acts on. */
const OPERATOR_WORDS = /API_KEY|\.env|restart the API|IMAGE_PROVIDER|NODE_ENV/;

test('with no image provider, the AI request tab says it is not set up for this studio, in plain words', async ({ page, context }) => {
  const org = await seedOrg('studio-not-set-up');
  const board = 'Plain words board';
  await seedBoard(org, board);
  await useSession(context, org);
  await openMoodboards(page);
  const image = await uploadTo(page, board, png(64, 96, [180, 40, 40]));

  let rewritten = 0;
  await page.route('**/api/moodboards/*/images/*/edit-estimate', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Record<string, unknown>;
    rewritten += 1;
    await route.fulfill({ response, json: { ...body, provider: { state: 'unavailable', reason: OPERATOR_SENTENCE } } });
  });

  const studio = await openStudio(page, image);
  await studio.getByTestId('studio-tab-ai').click();
  const provider = studio.getByTestId('studio-provider-state');
  await expect(provider).toHaveAttribute('data-state', 'unavailable');
  expect(rewritten, 'the estimate was not read through the rewrite').toBeGreaterThan(0);
  await expect(provider).toHaveText('Not set up for this studio yet.');
  await expect(studio.getByTestId('studio-apply-reason')).toHaveText(NOT_SET_UP);
  await expect(studio.getByTestId('studio-apply-button')).toBeDisabled();
  await expect(studio.getByTestId('studio-apply')).not.toContainText(OPERATOR_WORDS);
});

test('an edit the API refuses for want of a provider says the same, not the API’s sentence', async ({ page, context }) => {
  const org = await seedOrg('studio-refused-provider');
  const board = 'Refused edit board';
  await seedBoard(org, board);
  await useSession(context, org);
  await openMoodboards(page);
  const image = await uploadTo(page, board, png(64, 96, [40, 120, 60]));

  let refused = 0;
  await page.route('**/api/moodboards/*/images/*/edits', async (route) => {
    if (route.request().method() !== 'POST') { await route.fallback(); return; }
    refused += 1;
    await route.fulfill({ status: 503, json: { error: 'image_provider_unavailable', detail: OPERATOR_SENTENCE } });
  });

  const studio = await openStudio(page, image);
  await placePin(page, image, 'color', 0.5, 0.2, 'Collar', 'Change to black and white stripes');
  await studio.getByTestId('studio-tab-ai').click();
  const apply = studio.getByTestId('studio-apply-button');
  await expect(apply).toBeEnabled();
  await apply.click();
  const error = studio.getByTestId('studio-apply-error');
  await expect(error).toContainText(NOT_SET_UP);
  expect(refused, 'the edit request was not answered by the refusal').toBe(1);
  await expect(error).not.toContainText(OPERATOR_WORDS);
});
