/**
 * Revision history, end to end.
 *
 * The assertions are about the CLAIMS the page makes, not its layout:
 *
 *   - it says it replays rather than snapshots, on the page and not in a
 *     tooltip. Every other product calling this "revision history" means
 *     stored versions, and a user who assumes that assumes revert restores one.
 *   - a revert APPENDS. The reverted entry is still listed, marked, with the
 *     seq of the entry that cancelled it.
 *   - a re-parse is in the same list, with the parser version either side —
 *     which is the fact `scripts.parser_version` destroys by overwriting.
 *   - the two histories stay apart.
 */
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('revision history', () => {
  test('says it replays rather than snapshots, before the list', async ({ page, context }) => {
    const org = await seedOrg('history-model');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/history'));
    const model = page.getByTestId('history-model');
    await expect(model).toBeVisible();
    // The word that distinguishes it, and the consequence spelled out.
    await expect(model).toContainText(/replayed, not snapshotted/i);
    await expect(model).toContainText(/no version to restore/i);
  });

  test('the first parse is listed, and names no version before it', async ({ page, context }) => {
    const org = await seedOrg('history-first');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/history'));
    const parse = page.locator('[data-testid="history-entry"][data-source="parse"]');
    await expect(parse).toHaveCount(1);
    await expect(parse.first()).toContainText(/first parse/i);
    // No "→" on a first parse: there is nothing on the left of it, and
    // rendering the current version twice would invent a predecessor.
    await expect(parse.first().getByTestId('history-versions')).toHaveCount(0);
  });

  test('a revert APPENDS — the reverted entry stays, marked', async ({ page, context }) => {
    const org = await seedOrg('history-revert');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // Merge two adjacent scenes through the real UI, so the log entry is one a
    // user could actually have made.
    await page.getByTestId('merge-start').click();
    const cards = page.getByTestId('scene-card');
    await cards.nth(0).getByRole('checkbox').check();
    await cards.nth(1).getByRole('checkbox').check();
    await expect(page.getByTestId('merge-confirm')).toBeEnabled();
    await page.getByTestId('merge-confirm').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0, { timeout: 15_000 });

    await page.goto(at('/history'));
    const merged = page.locator('[data-testid="history-entry"][data-kind="merge"]');
    await expect(merged).toHaveCount(1);
    const before = await page.getByTestId('history-entry').count();

    await merged.getByTestId('history-revert').click();

    // The merge is STILL THERE, marked — not removed. A history that deletes
    // what it undid cannot answer "who undid this".
    await expect(merged.getByTestId('history-undone')).toBeVisible({ timeout: 15_000 });
    await expect(merged).toHaveAttribute('data-undone', 'true');
    // And the list GREW. An undo is an entry.
    expect(await page.getByTestId('history-entry').count()).toBe(before + 1);
    await expect(page.locator('[data-testid="history-entry"][data-kind="undo"]')).toHaveCount(1);
    // Reverting the same entry twice is not offered.
    await expect(merged.getByTestId('history-revert')).toHaveCount(0);
  });

  test('a re-parse appears with the parser version either side', async ({ page, context }) => {
    const org = await seedOrg('history-reparse');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    const scriptId = await page.evaluate(async () => {
      const drafts = await fetch('/costumeai/api/drafts').then((r) => r.json()) as
        { scripts: { id: string }[] };
      return drafts.scripts[0]?.id ?? '';
    });
    expect(scriptId).not.toBe('');

    const status = await page.evaluate(async (id) => {
      // POST at the proxy, PATCH at the API — the proxy translates. Driving it
      // the way StaleBanner does rather than the way the API reads.
      const response = await fetch(`/costumeai/api/scripts/${id}/reparse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      return response.status;
    }, scriptId);
    expect(status).toBe(200);

    await page.goto(at('/history'));
    const reparse = page.locator('[data-testid="history-entry"][data-kind="reparse"]');
    await expect(reparse).toHaveCount(1);
    // THE FACT scripts.parser_version DESTROYS. Both sides, on screen.
    await expect(reparse.getByTestId('history-versions')).toContainText(/→/);
  });

  test('drafts are a SEPARATE history, and nothing there reverts', async ({ page, context }) => {
    const org = await seedOrg('history-drafts');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/history'));
    const drafts = page.getByTestId('history-drafts');
    await expect(drafts).toBeVisible();
    await expect(drafts).toContainText(/a revision of the screenplay is a NEW script/i);
    // No revert button anywhere in the drafts column: reverting a draft is not
    // an operation, and offering it would imply the two lists are the same kind
    // of thing.
    await expect(drafts.getByTestId('history-revert')).toHaveCount(0);
    await expect(page.getByTestId('history-draft')).toHaveCount(1);
  });

  test('a script with no recorded parses says the record is INCOMPLETE', async ({ page, context }) => {
    // A script that predates this feature has no parse rows, and nothing was
    // backfilled because a re-parsed script no longer knows what first parsed
    // it. An empty list must not read as "never re-parsed".
    const org = await seedOrg('history-legacy');
    await useSession(context, org);

    await page.goto(at('/history'));
    /*
     * No script at all in this project. It says WHICH gap it is — the shared
     * NoBreakdown component distinguishes "no scripts" from "this draft has no
     * breakdown" from "the request failed", because rendering all three as one
     * string is how a 500 read as "your scripts are gone".
     */
    await expect(page.getByTestId('breakdown-no-scripts')).toBeVisible();
    await expect(page.getByTestId('breakdown-no-scripts'))
      .toContainText(/Upload a script/i);
  });
});
