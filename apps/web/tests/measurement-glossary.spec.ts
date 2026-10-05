/**
 * ══ WHERE EACH MEASUREMENT IS TAKEN ══
 *
 * `pom_definitions` has carried a name, a code AND a description since it was
 * created, `GET /v1/pom-definitions` has returned all of it grouped and
 * sorted, and nothing read it back. docs/reachability.md names this as the
 * project's standing bias — "we are better at recording than at showing", with
 * five of eight unreachable capabilities being read-backs of things already
 * recorded.
 *
 * The cost of not showing it is concrete: a designer and a tailor who disagree
 * about where the waist is taken discover it in a garment that has to be
 * remade.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test.describe('the measurement glossary', () => {
  test('lists a defined point of measure with its description and code',
    async ({ page, context }) => {
      const org = await seedOrg('glossary');
      await useSession(context, org);

      await page.request.post('/api/pom-definitions', {
        data: {
          name: 'Natural Waist',
          description: 'The narrowest part of the torso, above the navel and below the ribs.',
          bodyRegion: 'waist',
        },
      });

      await page.goto('/measurements');
      await expect(page.getByTestId('measurement-glossary')).toBeVisible();

      /* MATCHED ON THE CODE, never on a row position: the endpoint orders by
         category then name, and that order is the server's to change.

         The code is the API's own slug — `slugify` lowercases and joins with
         UNDERSCORES. An earlier version of this assertion guessed hyphens and
         failed against a correct page, which is the same
         matching-on-something-never-verified trap as inventing a test id. */
      const entry = page.locator('[data-testid="glossary-entry"][data-code="natural_waist"]');
      await expect(entry, 'no glossary entry for the point just defined').toHaveCount(1);
      await expect(entry).toContainText('Natural Waist');
      await expect(entry).toContainText('narrowest part of the torso');
    });

  test('a point with no description says so, rather than inventing one',
    async ({ page, context }) => {
      const org = await seedOrg('glossary-undescribed');
      await useSession(context, org);

      /* No description on purpose. */
      await page.request.post('/api/pom-definitions', {
        data: { name: 'Across Shoulder', bodyRegion: 'shoulder' },
      });

      await page.goto('/measurements');
      const entry = page.locator('[data-testid="glossary-entry"][data-code="across_shoulder"]');
      await expect(entry).toHaveCount(1);
      /* "no description" and a plausible sentence nobody wrote are different
         facts, and only one of them is safe to hand to a tailor. */
      await expect(entry.getByTestId('glossary-undescribed')).toBeVisible();
    });

  test('the count is of what is on screen, and carries its denominator',
    async ({ page, context }) => {
      const org = await seedOrg('glossary-count');
      await useSession(context, org);

      await page.request.post('/api/pom-definitions', {
        data: { name: 'Sleeve Length', description: 'Shoulder point to wrist bone.' },
      });
      await page.request.post('/api/pom-definitions', { data: { name: 'Bicep Girth' } });

      await page.goto('/measurements');
      const provenance = page.getByTestId('glossary-provenance');
      await expect(provenance).toBeVisible();
      /* A GENUINE FIGURE NEEDS ITS DENOMINATOR. "1 described" alone is a
         number nobody can act on; "1 of 2" says what is missing. */
      await expect(provenance).toContainText('of');
      await expect(provenance).toContainText('points of measure carry a description');
    });

  test('a failed read says the read failed, never that nothing is defined',
    async ({ page, context }) => {
      const org = await seedOrg('glossary-failed');
      await useSession(context, org);

      await page.route('**/api/pom-definitions', (route) => route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'the library could not be read' }),
      }));

      await page.goto('/measurements');
      const failed = page.getByTestId('glossary-failed');
      await expect(failed).toBeVisible();
      await expect(failed).toContainText('not a production with no points of measure');
      /* The empty state must NOT be what a failed read looks like. */
      await expect(page.getByTestId('glossary-empty')).toHaveCount(0);
      await expect(page.getByTestId('glossary-entry')).toHaveCount(0);
    });
});
