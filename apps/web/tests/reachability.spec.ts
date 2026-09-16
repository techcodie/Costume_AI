/**
 * THE SURFACES THE AUDIT SAID DID NOT EXIST.
 *
 * `docs/reachability.md` listed eight capabilities a person could not reach.
 * These assert the ones now built are reachable BY CLICKING — not by knowing a
 * URL, which the audit's own definition excludes.
 *
 * Each test asserts the thing the surface exists to say, not that a page loads.
 * A page that renders and states nothing is the failure the audit found.
 */
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('what a person can now reach', () => {
  test('the nav reaches every built page, and unbuilt ones stay disabled', async ({ page, context }) => {
    const org = await seedOrg('reach-nav');
    await useSession(context, org);
    await page.goto(at('/scene'));

    for (const [key, href] of [
      ['scene', '/scene'], ['reports', '/summary'], ['history', '/history'],
      ['costume', '/costume'], ['cast', '/cast'], ['characters', '/characters'],
      ['projects', '/projects'], ['breakdown', '/breakdown/print'],
    ] as const) {
      const item = page.getByTestId(`nav-${key}`);
      await expect(item, `nav-${key} should be built`).toHaveAttribute('data-built', 'true');
      /*
       * THE RENDERED href CARRIES THE PREFIX. `<Link>` is prefixed by Next, so
       * what reaches the DOM is `/costumeai/scene` — the table below still
       * spells routes the way the app thinks of them, and `at()` is where the
       * two meet. Three tests failed exactly here when basePath went in, which
       * is the assertion doing its job.
       */
      await expect(item).toHaveAttribute('href', at(href));
    }

    // Still unbuilt, and still honest about it: visible, disabled, no href.
    const soon = page.getByTestId('nav-moodboard');
    await expect(soon).toHaveAttribute('data-built', 'false');
    await expect(soon).not.toHaveAttribute('href', /./);
  });

  /**
   * `character_aliases` was written on every parse since the beginning and read
   * by nothing. The cues are the evidence behind a merge, and until now they
   * were reachable only with psql.
   */
  test('the cast page shows the cues behind each name', async ({ page, context }) => {
    const org = await seedOrg('reach-cast');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/cast'));
    await expect(page.getByTestId('cast-page')).toBeVisible();
    const rows = page.getByTestId('cast-row');
    expect(await rows.count()).toBeGreaterThan(0);
    // The cues, which is the whole reason this page exists.
    await expect(page.getByTestId('cast-aliases').first()).toBeVisible();
    // And it says it cannot be corrected, rather than looking editable.
    await expect(page.getByTestId('cast-not-editable')).toContainText(/can be corrected yet/i);
  });

  /**
   * Mood was CLI-only, so nobody but a developer could assess it — and mood is
   * model output rendered to users. DECLINED is its own state and must not
   * read as a gap.
   */
  test('the mood page keeps declined separate from not-analysed', async ({ page, context }) => {
    const org = await seedOrg('reach-mood');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/cast'));
    await expect(page.getByTestId('mood-page')).toBeVisible();
    await expect(page.getByTestId('mood-declined')).toBeVisible();
    await expect(page.getByTestId('mood-not-analysed')).toBeVisible();
    // The distinction stated in words, not just two numbers side by side.
    await expect(page.getByTestId('mood-page')).toContainText(/Declined is an answer, not a gap/i);
  });

  /**
   * `GET /v1/projects` existed from the beginning and no UI called it, so the
   * product looked single-production while the API was not.
   */
  test('productions are listed, and the read-only limit is stated', async ({ page, context }) => {
    const org = await seedOrg('reach-projects');
    await useSession(context, org);

    await page.goto(at('/projects'));
    await expect(page.getByTestId('projects-page')).toBeVisible();
    await expect(page.getByTestId('project-row')).toHaveCount(1);
    await expect(page.getByTestId('project-current')).toBeVisible();
    // A switcher that silently did nothing would be worse than saying so.
    await expect(page.getByTestId('projects-read-only')).toContainText(/Read-only/i);
  });

  /**
   * THE SPEND METER. Every charge went to a file on one developer's machine;
   * a user saw an estimate before each run and never a total.
   */
  test('spend to date is visible where spending happens', async ({ page, context }) => {
    const org = await seedOrg('reach-spend');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    const meter = page.getByTestId('spend-meter');
    await expect(meter).toBeVisible({ timeout: 15_000 });
    // Nothing spent is NOT zero — it is a statement about an empty ledger.
    await expect(page.getByTestId('spend-total')).toContainText(/nothing spent yet|\$/);
  });
});
