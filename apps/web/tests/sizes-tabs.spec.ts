/**
 * SIZES & MEASUREMENTS: Characters, Families and Analytics.
 *
 * Measurements are written through the same PUT the character form uses, and
 * read back as COUNTS with denominators — never as script text. Characters
 * are addressed by id from the roster, never by their position in it.
 */
import { expect, test } from '@playwright/test';

import { SAMPLE_SCRIPT } from '../lib/sample';
import { expectBreakdown, seedOrg, useSession } from './fixtures';

test.describe('the Sizes & Measurements tabs', () => {
  test('Characters, Families and Analytics are tabs of one section, and the counts carry denominators', async ({ page, context }) => {
    const org = await seedOrg('sizes-tabs');
    await useSession(context, org);

    await page.goto('/scene?sample=1');
    await expectBreakdown(page);

    const roster = await (await page.request.get('/api/characters')).json() as {
      characters: { id: string }[];
    };
    expect(roster.characters).toHaveLength(SAMPLE_SCRIPT.speakingCharacters);
    // Any two characters do; sorted by id here so the choice does not depend on
    // the order the API happened to return them in.
    const [a, b] = roster.characters.map((c) => c.id).sort();
    for (const [id, body] of [
      [a, { heightCm: 172, waistCm: 81, shoeSize: '9' }],
      [b, { heightCm: 165, preferredUnit: 'in' }],
    ] as const) {
      const r = await page.request.put(`/api/characters/${id}/measurements`, { data: body });
      expect(r.ok(), `measuring ${id}`).toBe(true);
    }

    await page.goto('/measurements');
    await expect(page.getByTestId('sizes-tab-characters')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('sizes-tile-total')).toHaveText(String(SAMPLE_SCRIPT.speakingCharacters));
    await expect(page.getByTestId('sizes-tile-measured')).toHaveText(`2 of ${SAMPLE_SCRIPT.speakingCharacters}`);
    await expect(page.getByTestId('measured-count')).toHaveText(`2 of ${SAMPLE_SCRIPT.speakingCharacters} measured`);
    await expect(page.getByTestId('sizes-export-csv')).toBeVisible();

    // The unit switch converts lengths for the whole table, and is carried to Analytics.
    await page.getByTestId('sizes-unit-in').click();
    await expect(page).toHaveURL(/unit=in/);
    const units = await page.locator('[data-testid="sizes-table"] .sizes__unit').allTextContents();
    expect(units.length, 'no unit cells rendered — the assertion below would be vacuous').toBeGreaterThan(0);
    expect(new Set(units)).toEqual(new Set(['in']));

    await page.getByTestId('sizes-tab-families').click();
    await expect(page.getByTestId('sizes-tab-families')).toHaveAttribute('aria-current', 'page');
    // Families needs an actor record, which does not exist: it says so, and invents none.
    await expect(page.getByTestId('sizes-families')).toContainText(/not built/i);

    await page.getByTestId('sizes-tab-analytics').click();
    await expect(page.getByTestId('sizes-analytics-basis')).toContainText(`2 of ${SAMPLE_SCRIPT.speakingCharacters}`);
    // Height recorded for both, waist for one — each count says of how many.
    await expect(page.getByTestId('sizes-analytics-heightCm')).toContainText('2 of 2');
    await expect(page.getByTestId('sizes-analytics-waistCm')).toContainText('1 of 2');
    await expect(page.getByTestId('sizes-bars-shoe')).toContainText('1 of 2');
  });

  test('Analytics with nobody measured says so rather than charting zeros', async ({ page, context }) => {
    const org = await seedOrg('sizes-empty');
    await useSession(context, org);
    await page.goto('/measurements?tab=analytics');
    await expect(page.getByTestId('sizes-analytics-empty')).toBeVisible();
    await expect(page.getByTestId('sizes-analytics')).toHaveCount(0);
  });

  test('the Garment specs page carries the same tab bar', async ({ page, context }) => {
    const org = await seedOrg('sizes-specs-tab');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    await expect(page.getByTestId('sizes-tab-specs')).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('sizes-tab-analytics').click();
    await expect(page).toHaveURL(/tab=analytics/);
  });
});
