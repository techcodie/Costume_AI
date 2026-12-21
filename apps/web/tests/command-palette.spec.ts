/**
 * ⌘K FINDS A SCENE BY ITS NUMBER AND OPENS IT.
 *
 * The scene is chosen by IDENTITY from the API — a printed number and its id
 * — never by its position in a list, and the assertion is that the panel
 * opened on that id.
 *
 * Since Update 5, Prompt 15c the palette's results come from the server and a
 * scene result carries its KEY (`p:<fingerprint>`), opened through
 * `/scenes/<key>`, which lands Scene Studio on the row the key names today.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('the command palette', () => {
  test('Cmd/Ctrl+K finds a scene by its printed number and opens it', async ({ page, context }) => {
    const org = await seedOrg('cmdk-scene');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-numbered.pdf'));
    await expectBreakdown(page);

    // Pick a scene from the API by identity: one with a printed number that is
    // not the scene the studio opened on.
    const drafts = await (await page.request.get('/api/drafts')).json() as { scripts: { id: string }[] };
    // A fresh org with one upload: the one draft is unique, not "the first".
    expect(drafts.scripts).toHaveLength(1);
    const scriptId = drafts.scripts.find(() => true)?.id ?? '';
    const scenes = await (await page.request.get(`/api/scripts/${scriptId}/scenes?limit=200`)).json() as {
      scenes: { id: string; fingerprint: string; displayNumber: string | null }[];
    };
    // The selected scene opens in its workspace; it carries the scene's id as the reading view did.
    const panel = page.getByTestId('scene-workspace');
    /*
     * WAIT FOR THE SCENE THE STUDIO OPENED ON BEFORE READING IT.
     *
     * `expectBreakdown` waits for the scene count only. The panel renders from
     * the same fetch and today lands in the same render as the count, which is
     * the only thing that made a one-shot read here safe — a property of
     * SceneStudio, not of this test. If the panel ever lands later, the read
     * gives null, the target can BE the scene already open, and the final
     * assertion passes with the palette having opened nothing new. The studio
     * opens a scene whenever it has any, so this waits for that instead.
     */
    await expect(panel).toHaveAttribute('data-scene-id', /\S/, { timeout: 15_000 });
    const opened = await panel.getAttribute('data-scene-id');
    const target = scenes.scenes.find((s) => s.displayNumber !== null && s.id !== opened);
    expect(target, 'the numbered fixture should print scene numbers').toBeDefined();

    await page.keyboard.press('ControlOrMeta+k');
    const input = page.getByTestId('cmdk-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute('role', 'combobox');
    await expect(page.getByTestId('cmdk-status')).toBeEmpty({ timeout: 15_000 });
    await input.pressSequentially(target?.displayNumber ?? '', { delay: 20 });

    const option = page.locator(`[data-result="scene:p:${target?.fingerprint ?? ''}"]`);
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(new RegExp(`scene=${target?.id ?? ''}`));
    await expect(page.getByTestId('scene-workspace')).toHaveAttribute('data-scene-id', target?.id ?? '');
  });

  /* The teacher's top bar has his own Search (tests/chrome.spec.ts); the palette is ⌘K's. */
  test('opens on ⌘K, moves with the arrow keys, and closes on Escape', async ({ page, context }) => {
    const org = await seedOrg('cmdk-keys');
    await useSession(context, org);
    await page.goto('/characters');
    await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
    await page.keyboard.press('ControlOrMeta+k');
    const input = page.getByTestId('cmdk-input');
    await expect(input).toBeFocused();
    // 'budget p', not 'bud': since Prompt 11 the Budgeting overview is a page too, and 'bud' now
    // matches it first. The assertion is about the selected row's identity, so the query names one —
    // the plan's own name, "Budget plan" since Prompt 2b (preview25; it was "Budget Calc"), at /budget/plan since 2 December 2026.
    await input.pressSequentially('budget p', { delay: 20 });
    await expect(page.locator('[data-result="page:budget"]')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cmdk')).toHaveCount(0);
  });
});
