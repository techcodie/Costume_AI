/**
 * A SCRIPT LONGER THAN ONE PAGE OF THE LISTING LOADS WHOLE.
 *
 * `GET /v1/scripts/:id/scenes` returns at most 200 scenes and a `nextCursor`.
 * Scene Studio asked for 500 in one request and never read the cursor, so a
 * 230-scene script rendered 200 cards under a count that also said 200 —
 * the count is read from the loaded scenes, so it agreed with the truncation
 * instead of exposing it. Nothing anywhere said 30 scenes were missing.
 *
 * The script is generated here rather than committed: it needs one property,
 * MORE SCENES THAN ONE PAGE, and the property is the whole fixture. Every
 * slug is distinct by construction and the vocabulary is the anonymised
 * corpus's, so nothing in it comes from a real screenplay.
 *
 * What is asserted is what became IMPOSSIBLE: before the fix, no wait of any
 * length produced a count above 200, because the scenes were never requested.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, seedOrg, useSession } from './fixtures';

/** More than the API's page of 200, and not a multiple of it. */
const SCENES = 230;

function longFountain(count: number): string {
  const parts = ['Title: Long Run', 'Author: SCRIPT-A', ''];
  for (let n = 1; n <= count; n += 1) {
    parts.push(
      `INT. ROOM ${n} - ${n % 2 === 0 ? 'NIGHT' : 'DAY'}`,
      '',
      `VESNA waits by door ${n}.`,
      '',
      'VESNA',
      `Line ${n}.`,
      '',
      'DRAGUTIN MILOSAVLJEVIC',
      `Reply ${n}.`,
      '',
    );
  }
  return parts.join('\n');
}

async function upload(page: Page): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'long-run.fountain',
    mimeType: 'text/plain',
    buffer: Buffer.from(longFountain(SCENES), 'utf8'),
  });
}

test.describe('a script longer than one listing page', () => {
  test(`all ${SCENES} scenes reach the contact sheet, on upload and on reload`, async ({ page, context }) => {
    const org = await seedOrg('long-script');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page);
    await expectBreakdown(page);

    // THE CLIENT PATH: the upload's own reload of the breakdown.
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));

    // THE SERVER PATH: a fresh page load renders the breakdown on the server.
    await page.reload();
    await expectBreakdown(page);
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));
  });
});
