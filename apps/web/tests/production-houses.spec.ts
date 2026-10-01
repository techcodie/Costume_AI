/**
 * PRODUCTION HOUSES — the page, and the merge it refuses to offer.
 *
 * The assertion this file exists for is that `phx-duplicates` appears AND that
 * no control merges them. A suggestion with a merge button would satisfy any
 * test that only checked the suggestion rendered.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';

/** Match a row by its name attribute, never by position. */
const houseNamed = (page: Page, name: string) =>
  page.locator(`[data-testid="phx-row"][data-house-name="${name}"]`);

async function addHouse(page: Page, name: string): Promise<void> {
  await page.getByTestId('phx-new-name').fill(name);
  await page.getByTestId('phx-add').click();
  await expect(houseNamed(page, name)).toBeVisible();
}

test.describe('the production-house directory', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('phx');
    await useSession(context, org);
  });

  test('with nothing entered it says what to do, and shows no count', async ({ page }) => {
    await page.goto('/houses');
    await expect(page.getByTestId('phx-directory')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByTestId('phx-empty')).toBeVisible();
    /* NO INVENTED COUNT. The prototype's sidebar read "Production Houses 7". */
    await expect(page.getByTestId('phx-count')).toContainText('No production houses yet');
    await expect(page.getByTestId('phx-table')).toHaveCount(0);
  });

  test('a typed house is saved and counted with its denominator', async ({ page }) => {
    await page.goto('/houses');
    await addHouse(page, 'Backlot Films');
    await expect(page.getByTestId('phx-count')).toContainText('1 of 1 in use');
    await expect(houseNamed(page, 'Backlot Films').getByTestId('phx-projects'))
      .toHaveText('0');
  });

  /**
   * A text field must be typed into with MORE THAN ONE CHARACTER. CLAUDE.md
   * records a palette row keyed on its own mutable content, where React
   * remounted the input on every keystroke and a one-character test passed
   * against it holding only "o".
   */
  test('a typed name keeps every character, not just the first', async ({ page }) => {
    await page.goto('/houses');
    await addHouse(page, 'Sunflower Pictures');
    await expect(houseNamed(page, 'Sunflower Pictures').getByTestId('phx-name'))
      .toHaveText('Sunflower Pictures');
  });

  test('the same house in different case is refused, and the refusal names the one it has',
    async ({ page }) => {
      await page.goto('/houses');
      await addHouse(page, 'Folded Pictures');
      await page.getByTestId('phx-new-name').fill('  folded PICTURES ');
      await page.getByTestId('phx-add').click();
      await expect(page.getByTestId('phx-error')).toBeVisible();
      await expect(page.getByTestId('phx-remedy')).toContainText('already here');
      /* And it is still ONE house, not two. */
      await expect(page.getByTestId('phx-row')).toHaveCount(1);
    });

  test('a suspected duplicate is reported with its reason, and nothing merges it',
    async ({ page }) => {
      await page.goto('/houses');
      await addHouse(page, 'Dharma Productions');
      await addHouse(page, 'Dharma');

      await expect(page.getByTestId('phx-duplicates')).toBeVisible();
      await expect(page.getByTestId('phx-duplicate-why')).toContainText('DHARMA');

      /*
       * THE POINT OF THIS FILE. No control applies the suggestion — not a
       * button, not a disabled one. A wrong merge looks exactly like an
       * intended one afterwards.
       */
      const merge = page.getByRole('button', { name: /merge|combine|join/i });
      await expect(merge, 'a merge control exists on the page').toHaveCount(0);

      /* Both rows are still there. */
      await expect(houseNamed(page, 'Dharma Productions')).toBeVisible();
      await expect(houseNamed(page, 'Dharma')).toBeVisible();
    });

  test('a house nothing points at can be removed', async ({ page }) => {
    await page.goto('/houses');
    await addHouse(page, 'Unused House');
    await houseNamed(page, 'Unused House').getByTestId('phx-delete').click();
    await expect(houseNamed(page, 'Unused House')).toHaveCount(0);
    await expect(page.getByTestId('phx-empty')).toBeVisible();
  });

  test('a failed read says the read failed rather than showing the empty state',
    async ({ page }) => {
      await page.route('**/api/production-houses', (route) => route.fulfill({
        status: 500, contentType: 'application/json',
        body: JSON.stringify({ error: 'the list could not be read' }),
      }));
      await page.goto('/houses');
      await expect(page.getByTestId('phx-failed')).toBeVisible();
      await expect(page.getByTestId('phx-failed')).toContainText('not an empty list');
      /* The empty state must NOT be what a failed read looks like. */
      await expect(page.getByTestId('phx-empty')).toHaveCount(0);
    });

  test('the nav reaches Production Houses, and Content Types stays dark', async ({ page }) => {
    await page.goto('/scene');
    const houses = page.getByTestId('nav-houses');
    await expect(houses).toHaveAttribute('data-built', 'true');
    await houses.click();
    await expect(page).toHaveURL(/\/houses$/);
    await expect(page.getByTestId('phx-directory')).toBeVisible();

    /* Content Types is a section of /projects, not a route. */
    await expect(page.getByTestId('nav-content')).toHaveAttribute('data-built', 'false');
  });
});

/**
 * CONTENT TYPES — A SECTION, NOT A ROUTE.
 *
 * The decision these tests hold: the vocabulary is real and has a consumer, and
 * `/content` does not exist. A test that only checked the picker worked would
 * pass against a version that also shipped a pointless route.
 */
test.describe('what this production is', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('pid');
    await useSession(context, org);
  });

  test('a production that has not said what it is reads as not said, never as a feature',
    async ({ page }) => {
      await page.goto('/projects');
      await expect(page.getByTestId('pid-section')).toBeVisible();
      await expect(page.getByTestId('pid-content-type')).toHaveValue('');
      await expect(page.getByTestId('pid-type-unset')).toBeVisible();
      await expect(page.getByTestId('project-content-type')).toContainText('not said');
    });

  test('picking a type records it, and the table reads it back', async ({ page }) => {
    await page.goto('/projects');
    await page.getByTestId('pid-content-type').selectOption('ad_film');
    /* THE VOCABULARY'S CONSUMER: the value is written AND displayed. */
    await expect(page.getByTestId('project-content-type')).toContainText('ad_film');
    await expect(page.getByTestId('pid-type-description')).toContainText('commercial');
  });

  test('a house added on the directory is offered here, and linking it shows as linked',
    async ({ page }) => {
      await page.goto('/houses');
      await addHouse(page, 'Linked Pictures');
      await page.goto('/projects');
      await page.getByTestId('pid-house').selectOption({ label: 'Linked Pictures' });
      await expect(page.getByTestId('project-house')).toContainText('Linked Pictures');
      await expect(page.getByTestId('project-house'))
        .toHaveAttribute('data-source', 'linked');
    });

  /** There is no /content route, and the nav does not pretend there is. */
  test('/content is not a route', async ({ page }) => {
    const response = await page.goto('/content');
    expect(response?.status(), '/content exists — it should not').toBe(404);
  });
});
