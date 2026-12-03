/**
 * PRODUCTION HOUSES — the page, and the merge it refuses to offer.
 *
 * The assertion this file exists for is that `phx-duplicates` appears AND that
 * no control merges them. A suggestion with a merge button would satisfy any
 * test that only checked the suggestion rendered.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { openProjectsManage } from './projects-helpers';
import { withSql } from './desk-session';


/** Match a row by its name attribute, never by position. */
const houseNamed = (page: Page, name: string) =>
  page.locator(`[data-testid="phx-row"][data-house-name="${name}"]`);

/**
 * The table folds under preview36's cards ("Manage the directory", closed until
 * opened); open it once it exists. It stays open across the list's reloads.
 */
async function openManage(page: Page): Promise<void> {
  const fold = page.getByTestId('phx-manage');
  await expect(fold).toBeVisible();
  if ((await fold.getAttribute('open')) === null) await fold.locator('summary').click();
  await expect(fold).toHaveAttribute('open', '');
}

async function addHouse(page: Page, name: string): Promise<void> {
  await openManage(page);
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
    // Deletes ask first now, naming what is lost (ConfirmAction); confirmed here.
    await houseNamed(page, 'Unused House').getByTestId('phx-delete-confirm').click();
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

    /* Content Types is BOTH now: the picker lives on /projects, and the
       vocabulary has its own read-only page. The nav says so. */
    await expect(page.getByTestId('nav-content')).toHaveAttribute('data-built', 'true');
  });
});

/**
 * CONTENT TYPES — A SECTION, AND NOW ALSO A ROUTE.
 *
 * The decision these tests held was that the vocabulary is real, has a consumer
 * on /projects, and that `/content` does not exist — because a page listing
 * five constants with nothing attached to any of them is a placeholder that
 * looks like data.
 *
 * THE CONDITION ON THAT DECISION HAS BEEN MET. `lib/nav.ts` recorded it rather
 * than only the verdict: the item would become a route given "a list of
 * productions grouped by type, say, once more than one production can exist".
 * Creating and switching productions landed with the login, so the page now
 * shows the vocabulary BESIDE THE PRODUCTIONS USING EACH TERM, which is the
 * thing that comment described.
 *
 * The picker tests below are unchanged and still matter: /projects is where a
 * production says what it is, and /content is read-only.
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
      await openProjectsManage(page);
      await expect(page.getByTestId('pid-section')).toBeVisible();
      await expect(page.getByTestId('pid-content-type')).toHaveValue('');
      await expect(page.getByTestId('pid-type-unset')).toBeVisible();
      await expect(page.getByTestId('project-content-type')).toContainText('not said');
    });

  test('picking a type records it, and the table reads it back', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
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
      await openProjectsManage(page);
      await page.getByTestId('pid-house').selectOption({ label: 'Linked Pictures' });
      await expect(page.getByTestId('project-house')).toContainText('Linked Pictures');
      await expect(page.getByTestId('project-house'))
        .toHaveAttribute('data-source', 'linked');
    });

  /**
   * /content exists now, and the assertion is what makes it worth existing: the
   * vocabulary with its CONSUMERS beside it, not five constants on their own.
   */
  test('/content lists the vocabulary, and says which productions use each term',
    async ({ page }) => {
      // The formats tab: the Inspiration board opens first, as preview36 draws Content Types.
      const response = await page.goto('/content?tab=types');
      expect(response?.status(), '/content should be a route now').toBe(200);
      await expect(page.getByTestId('content-type-tiles')).toBeVisible();

      const tiles = page.getByTestId('content-type-tile');
      await expect(tiles, 'the vocabulary came back empty').not.toHaveCount(0);

      /* THE CONSUMER FIGURE IS THE POINT. Every tile says how many productions
         use the term or that none do — and "none" is words rather than a zero,
         because a zero reads as a measurement. preview36 draws the vocabulary
         as tiles; the figure moved from a table column onto each tile. */
      const counts = page.getByTestId('content-type-count');
      await expect(counts).toHaveCount(await tiles.count());
      await expect(page.getByTestId('content-type-usage')).not.toBeEmpty();
    });

  test('a production that has said what it is appears against that term', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
    await page.getByTestId('pid-content-type').selectOption('ad_film');
    await expect(page.getByTestId('project-content-type')).toContainText('ad_film');

    await page.goto('/content?tab=types');
    await pageReady(page);
    const tile = page.locator('[data-testid="content-type-tile"][data-content-type="ad_film"]');
    await expect(tile, 'no tile for the term just chosen').toHaveCount(1);
    /* Matched on the term, never on a tile position — the tiles are ordered by
       a `sort` column the page does not control. */
    await expect(tile.getByTestId('content-type-count')).not.toHaveText('none yet');
    await tile.click();
    await expect(page.locator('[data-testid="content-type-selected"][data-content-type="ad_film"] [data-testid="content-type-usage"]'))
      .not.toContainText('No production is set');
  });
});

/**
 * MORE THAN ONE PRODUCTION — reachability.md item 4, which ranked it fourth of
 * eight unreachable capabilities.
 *
 * The assertion that matters is the SWITCH, and that it is honoured by a route
 * other than the one it was made on. A switcher that changed a label on
 * /projects and nothing else would pass any test confined to that page.
 */
test.describe('more than one production', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('psw');
    await useSession(context, org);
  });

  test('the page no longer claims creating and switching are impossible', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
    await expect(page.getByTestId('psw')).toBeVisible();
    await expect(page.getByText(/does not exist yet/i)).toHaveCount(0);
    await expect(page.getByTestId('projects-selection-lives-in-the-session'))
      .toContainText('held in the session');
  });

  test('a second production is created and listed, and the first survives', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
    const rows = page.getByTestId('psw-row');
    await expect(rows).toHaveCount(1);
    const firstId = await rows.first().getAttribute('data-project-id');
    expect(firstId, 'the seeded production has no id attribute').not.toBeNull();

    await page.getByTestId('psw-new-title').fill('SCRIPT-B');
    await page.getByTestId('psw-create').click();

    await expect(page.getByTestId('psw-row')).toHaveCount(2);
    /* MATCHED BY ID, never by position. */
    await expect(
      page.locator(`[data-testid="psw-row"][data-project-id="${firstId ?? ''}"]`),
      'the original production vanished',
    ).toBeVisible();
  });

  /**
   * THE SWITCH, AND THE PART THAT COULD BE FAKED. The selection is honoured by
   * a DIFFERENT route — the costume workspace reads session.projectId
   * server-side — so this asserts the switch changed what the product is about
   * rather than changing a label where it was clicked.
   */
  test('switching is honoured on another route, not just on this page', async ({ page }) => {
    /* A character in the production we start in, so the other route has something whose standing the switch changes. */
    const vesna = await withSql(async (sql) => (await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'VESNA') returning id`)[0]?.id ?? '');
    expect(vesna).not.toBe('');

    await page.goto('/projects');
    await openProjectsManage(page);
    await page.getByTestId('psw-new-title').fill('SCRIPT-B');
    await page.getByTestId('psw-create').click();
    await expect(page.getByTestId('psw-row')).toHaveCount(2);

    /* The one that is NOT current, found by its flag rather than its position. */
    const other = page.locator('[data-testid="psw-row"][data-current="false"]');
    await expect(other).toHaveCount(1);
    const otherId = await other.getAttribute('data-project-id');
    await other.getByTestId('psw-switch').click();

    /* CURRENT moved to the one we chose. */
    await expect(
      page.locator(`[data-testid="psw-row"][data-project-id="${otherId ?? ''}"]`)
        .getByTestId('psw-current'),
      'the switch did not move CURRENT',
    ).toBeVisible();

    /*
     * AND ANOTHER ROUTE AGREES. The teacher's Characters list (2 December
     * 2026) shows every production's characters, and marks a card whose
     * production is not the one you are in — read server-side from
     * session.projectId. VESNA's production is no longer the current one, so
     * her card must say so. (The earlier form of this check asserted an empty
     * roster; seedOrg creates no characters, so it held before the switch too
     * and measured nothing.)
     */
    await page.goto('/characters');
    await expect(page.getByTestId('no-session')).toHaveCount(0);
    const card = page.locator(`[data-testid="pc-character"][data-character="${vesna}"]`);
    await expect(card, 'the earlier production\u2019s character is not listed').toHaveCount(1);
    await expect(card, 'the card still treats VESNA\u2019s production as the current one').toHaveAttribute('data-elsewhere', 'true');
  });

  test('a production can be created without a house, and says so', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
    await expect(page.getByTestId('psw-no-houses')).toBeVisible();
    await page.getByTestId('psw-new-title').fill('No House Production');
    await page.getByTestId('psw-create').click();
    await expect(page.getByTestId('psw-row')).toHaveCount(2);
  });

  test('a blank title is refused with one remedy', async ({ page }) => {
    await page.goto('/projects');
    await openProjectsManage(page);
    await page.getByTestId('psw-new-title').fill('   ');
    await page.getByTestId('psw-create').click();
    await expect(page.getByTestId('psw-error')).toBeVisible();
    await expect(page.getByTestId('psw-remedy')).toContainText('title');
  });
});
