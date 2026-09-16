/**
 * THE CAST PAGE AND THE SUMMARY AGREE, AND THEY AGREE WITH TWO SCRIPTS LOADED.
 *
 * Standing assertion, same shape and same reason as "the header count and the
 * contact-sheet count ALWAYS agree" in scene-studio.spec.ts. That one exists
 * because a header said 1 while a contact sheet showed 85. This one exists
 * because a summary said 27 speaking cast while the Cast page said 55, for one
 * file, under a header naming that file.
 *
 * ── THE SECOND SCRIPT IS THE TEST ──
 *
 * With one script in a project, "every character in the project" and "every
 * character in this script" are the same set. A single-upload test would have
 * passed against the broken page forever and reported that scope was covered.
 * So both fixtures go into one project, and they are chosen to share no cue at
 * all — the guard below fails the run if that ever stops being true.
 */
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** Disjoint rosters — 6 cues against 4, measured, no overlap. */
const FIRST = 'pdf-continued.pdf';
const SECOND = 'pdf-realistic-density.pdf';

async function upload(page: import('@playwright/test').Page, fixture: string): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
}

/** The cast rows for whichever draft the page is currently showing. */
async function castNames(page: import('@playwright/test').Page): Promise<string[]> {
  await expect(page.getByTestId('cast-page')).toBeVisible();
  return page.getByTestId('cast-row').locator('td').first().allInnerTexts();
}

test.describe('the cast page is scoped to one draft', () => {
  test('its count equals the summary\'s, with two scripts in the project', async ({
    page, context,
  }) => {
    const org = await seedOrg('cast-scope');
    await useSession(context, org);

    await upload(page, FIRST);
    await upload(page, SECOND);

    // Both drafts, by id, so the assertion covers the older one too — a page
    // that is right only for the newest draft is the bug wearing a hat.
    const drafts = await page.evaluate(async () => {
      const response = await fetch('/costumeai/api/drafts');
      return (await response.json() as { scripts: { id: string; filename: string }[] }).scripts;
    });
    expect(drafts.length, 'two uploads must produce two drafts').toBe(2);

    for (const draft of drafts) {
      await page.goto(at(`/cast?script=${draft.id}`));
      /*
       * WAIT BEFORE COUNTING. This is the first touch of the page after a
       * navigation: the rows render when the cast fetch resolves, and
       * `count()` reads the DOM once with no retry. A zero read here does not
       * fail — it flows into the comparison below and makes two screens agree
       * on a number neither of them was showing.
       */
      const castRows = page.getByTestId('cast-row');
      await expect(castRows.first()).toBeVisible({ timeout: 15_000 });
      const rows = await castRows.count();

      /*
       * Read the SUMMARY'S OWN RENDERED FIGURE, not the API behind it. What
       * disagreed was two pages, and a test that asks the API twice would have
       * agreed with itself while the screens did not.
       */
      await page.goto(at(`/summary?script=${draft.id}`));
      await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
      const figure = page.locator('.summary__figure', {
        has: page.locator('dt:text-is("Speaking cast")'),
      });
      const shown = ((await figure.locator('dd').first().textContent()) ?? '').trim();
      const speaking = Number(shown.replace(/[^\d]/g, ''));

      expect(shown, `no speaking-cast figure for ${draft.filename}`).not.toBe('');
      expect(
        rows,
        `${draft.filename}: cast page shows ${rows} rows, summary says ${speaking} speaking`,
      ).toBe(speaking);
    }
  });

  test('a character from the other script is NOT on this list', async ({ page, context }) => {
    const org = await seedOrg('cast-foreign');
    await useSession(context, org);

    await upload(page, FIRST);
    const drafts1 = await page.evaluate(async () => {
      const r = await fetch('/costumeai/api/drafts');
      return (await r.json() as { scripts: { id: string }[] }).scripts;
    });
    const firstId = drafts1[0]?.id ?? '';
    await page.goto(at(`/cast?script=${firstId}`));
    const namesFirst = await castNames(page);

    await upload(page, SECOND);
    const drafts2 = await page.evaluate(async () => {
      const r = await fetch('/costumeai/api/drafts');
      return (await r.json() as { scripts: { id: string }[] }).scripts;
    });
    const secondId = drafts2.find((d) => d.id !== firstId)?.id ?? '';
    await page.goto(at(`/cast?script=${secondId}`));
    const namesSecond = await castNames(page);

    // THE VACUITY GUARD. If the fixtures ever share a roster, neither
    // assertion below can tell the two scopes apart.
    const shared = namesFirst.filter((n) => namesSecond.includes(n));
    expect(
      shared,
      'these fixtures were chosen because their rosters are disjoint; if that '
      + 'changed, this file is no longer testing scope',
    ).toEqual([]);

    expect(namesFirst.length).toBeGreaterThan(0);
    expect(namesSecond.length).toBeGreaterThan(0);

    // And the first draft's page did not grow when the second was uploaded.
    await page.goto(at(`/cast?script=${firstId}`));
    expect(
      await castNames(page),
      'uploading a second script must not add anybody to the first script\'s roster',
    ).toEqual(namesFirst);
  });

  test('says which document it is describing', async ({ page, context }) => {
    const org = await seedOrg('cast-says-scope');
    await useSession(context, org);
    await upload(page, FIRST);
    await page.goto(at('/cast'));
    await expect(page.getByTestId('cast-scope')).toContainText(/this draft only/i);
  });

  test('separates the cues in this draft from the project aliases', async ({ page, context }) => {
    const org = await seedOrg('cast-cues');
    await useSession(context, org);
    await upload(page, FIRST);
    await page.goto(at('/cast'));

    // Two columns, not one list. What this draft prints and what the project
    // asserts are different claims, and a merged column makes a model's guess
    // look like something the parser read.
    await expect(page.getByTestId('cast-cues').first()).toBeVisible();
    await expect(page.getByTestId('cast-aliases').first()).toBeAttached();
    await expect(
      page.getByTestId('cast-cues').first(),
      'every row on the roster got there because a cue was printed',
    ).not.toBeEmpty();
  });
});
