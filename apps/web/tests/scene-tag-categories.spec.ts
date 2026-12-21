/**
 * EVERY BREAKDOWN ELEMENT CATEGORY, TAGGED BY A PERSON, ON THE SHEET.
 *
 * Music was the only category a person could reach before 0195; the other
 * twelve were visible with SOON. These drive a NON-music category the way a
 * designer does — highlight a line in the scene, pick the category, confirm —
 * and follow it to the two printed documents.
 *
 * ── WHAT IS ASSERTED, AND HOW ──
 *
 * Identity and counts only. The tagged scene is found by its id on the panel
 * and its key from the export, never by its slug or its position, and the
 * element by its category and its log entry, never by matching script text:
 * a screenplay repeats lines, cues and sluglines by design, so no span of it
 * identifies anything.
 *
 * ── AND THE COLUMN RULE, FROM BOTH SIDES ──
 *
 * A category nobody tagged gets no column on the master sheet. Asserted when
 * nothing is tagged (no element column at all, and the sheet says why), when
 * one category is tagged (exactly one column), and after the last tag is
 * removed (the column goes again). A column blank on every row would tell a
 * supervisor the film has none of the thing, when nobody has looked.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import type { BreakdownExport } from '../lib/breakdown-export';
import { OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** Upload the standard fixture into a fresh org and wait for the breakdown. */
async function parsed(page: Page, context: BrowserContext, label: string): Promise<void> {
  const org = await seedOrg(label);
  await useSession(context, org);
  // The scene's reading view, "Full script & breakdown" (sir's ss-14), is what this spec reads.
  await page.goto('/scene?view=script');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

/** The scene the panel shows, by the id it renders — and the script that scene belongs to. */
async function shownScene(page: Page): Promise<{ sceneId: string; scriptId: string }> {
  const panel = page.getByTestId('scene-panel');
  await expect(panel).toHaveAttribute('data-scene-id', /.+/);
  const sceneId = (await panel.getAttribute('data-scene-id')) ?? '';
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ script_id: string }[]>`
      select script_id::text from scenes where id = ${sceneId}::uuid`;
    expect(rows, `no scene row for the panel's scene ${sceneId}`).toHaveLength(1);
    return { sceneId, scriptId: rows[0]?.script_id ?? '' };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The scene's derived key, read from the export the sheets print. */
async function keyOf(page: Page, scriptId: string, sceneId: string): Promise<string> {
  const response = await page.request.get(`/api/scripts/${scriptId}/breakdown-export`);
  expect(response.ok(), `breakdown-export ${response.status()}`).toBe(true);
  const exported = await response.json() as BreakdownExport;
  const key = exported.scenes.find((s) => s.id === sceneId)?.key;
  expect(key, 'the panel\'s scene is not in the export').toBeDefined();
  return key ?? '';
}

/**
 * HIGHLIGHT ONE ACTION LINE of the panel's scene, the way a mouse does: select
 * its text, then the mouseup the script column listens for. Returns the text,
 * read from the page, so the chip can be checked against what was selected.
 */
async function highlightAnActionLine(page: Page): Promise<string> {
  const line = page.getByTestId('panel-script').locator('[data-element="action"]').first();
  await expect(line).toBeVisible();
  const text = ((await line.textContent()) ?? '').trim();
  expect(text, 'the scene has no action text to highlight').not.toBe('');
  await line.selectText();
  await line.dispatchEvent('mouseup');
  await expect(page.getByTestId('tagbar')).toContainText('Tagging');
  return text;
}

test.describe('breakdown elements: every category is tagged by a person', () => {
  test('all thirteen categories are offered and none says SOON', async ({ page, context }) => {
    await parsed(page, context, 'tag-cats-offered');
    const bar = page.getByTestId('tagbar');
    await expect(bar).toBeVisible();
    // Thirteen buttons, by the industry's keys — a count alone would pass with one renamed.
    for (const key of [
      'cast', 'extras', 'props', 'set_dressing', 'costumes', 'makeup', 'vehicles',
      'stunts', 'vfx', 'livestock', 'sound', 'music', 'special_equipment',
    ]) {
      await expect(bar.getByTestId(`category-${key}`)).toHaveCount(1);
    }
    await expect(bar.locator('.tagbar__soon')).toHaveCount(0);
    // Waiting for a selection, not unbuilt: nothing is selected yet, so nothing is pressable.
    await expect(bar.getByTestId('category-props')).toBeDisabled();
  });

  test('with nothing tagged, the master sheet has no element column and says why', async ({ page, context }) => {
    await parsed(page, context, 'tag-cats-none');
    const { scriptId } = await shownScene(page);
    await page.goto(`/breakdown/print?script=${scriptId}`);
    await expect(page.getByTestId('bd-row').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('bd-element-col')).toHaveCount(0);
    await expect(page.getByTestId('bd-elements')).toHaveCount(0);
    await expect(page.getByTestId('bd-elements-none')).toContainText(/tagged by people/i);
  });

  test('a Props tag made in Scene Studio is grouped on the scene and printed in its own column', async ({
    page, context,
  }) => {
    await parsed(page, context, 'tag-cats-props');
    const { sceneId, scriptId } = await shownScene(page);
    const text = await highlightAnActionLine(page);

    await page.getByTestId('category-props').click();
    // The category's LABEL, not its key.
    await expect(page.getByTestId('tag-confirm')).toHaveText('Tag as Props');
    await page.getByTestId('tag-confirm').click();

    // ON THE SCENE: one group, under Props, holding one chip with the highlighted text.
    const groups = page.getByTestId('scene-tag-group');
    await expect(groups).toHaveCount(1);
    const props = page.locator('[data-testid="scene-tag-group"][data-category="props"]');
    await expect(props).toHaveCount(1);
    await expect(props.locator('.tagbar__group-label')).toHaveText('Props');
    await expect(props.getByTestId('scene-tag')).toHaveCount(1);
    await expect(props.locator('.tagbar__tag-text')).toHaveText(text);
    await expect(page.getByTestId('category-count-props')).toHaveText('1');
    // The scene stayed the one that was tagged.
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', sceneId);

    /*
     * THE UNTAG BUTTON'S NAME is built from the chip as rendered: its own word,
     * the category label and the text. A screen reader hears which element it
     * removes, in the words the screen shows.
     */
    await expect(props.getByTestId('untag')).toHaveAccessibleName(/^untag Props \S/);

    // THE AUTHOR is on the log entry.
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await sql<{ category: string; authored: boolean }[]>`
        select body->>'category' as category, created_by is not null as authored
        from breakdown_operations where script_id = ${scriptId}::uuid and kind = 'tag'`;
      expect(rows).toEqual([{ category: 'props', authored: true }]);
    } finally {
      await sql.end({ timeout: 5 });
    }

    // ON THE MASTER SHEET: one element column, Props, marked as tagged.
    const key = await keyOf(page, scriptId, sceneId);
    await page.goto(`/breakdown/print?script=${scriptId}`);
    await expect(page.getByTestId('bd-row').first()).toBeVisible({ timeout: 30_000 });
    const columns = page.getByTestId('bd-element-col');
    await expect(columns).toHaveCount(1);
    await expect(columns).toHaveAttribute('data-category', 'props');
    await expect(columns).toContainText('Props');
    await expect(columns).toContainText('(tagged)');
    // Every row has the Props cell, and exactly one element is printed — on the tagged scene's row.
    await expect(page.locator('[data-testid="bd-elements"][data-category="props"]'))
      .toHaveCount(await page.getByTestId('bd-row').count());
    await expect(page.getByTestId('bd-element')).toHaveCount(1);
    const row = page.locator(`[data-testid="bd-row"][data-scene="${key}"]`);
    await expect(row.getByTestId('bd-element')).toHaveCount(1);
    await expect(row.getByTestId('bd-element')).toHaveText(text);
    // Said in words at the top and in the footer: people put these here.
    await expect(page.getByTestId('bd-elements-note')).toContainText(/tagged by people, not detected/i);
    await expect(page.locator('.print-sheet__footer')).toContainText('breakdown elements are tagged by people');

    // ON THE SCENE SHEET: the scene's elements under their label.
    await page.goto(`/breakdown/print/scene?script=${scriptId}&scene=${encodeURIComponent(key)}`);
    await expect(page.getByTestId('scene-sheet-title')).toHaveAttribute('data-scene', key);
    await expect(page.locator('[data-testid="scene-sheet-element-category"][data-category="props"]'))
      .toHaveText('Props');
    await expect(page.getByTestId('scene-sheet-element')).toHaveCount(1);
    await expect(page.getByTestId('scene-sheet-no-elements')).toHaveCount(0);
  });

  test('untagging the last element takes its column off the sheet', async ({ page, context }) => {
    await parsed(page, context, 'tag-cats-untag');
    const { scriptId } = await shownScene(page);
    await highlightAnActionLine(page);
    await page.getByTestId('category-vehicles').click();
    await page.getByTestId('tag-confirm').click();
    const vehicles = page.locator('[data-testid="scene-tag-group"][data-category="vehicles"]');
    await expect(vehicles.getByTestId('scene-tag')).toHaveCount(1);

    await vehicles.getByTestId('untag').click();
    await expect(page.getByTestId('scene-tag-group')).toHaveCount(0);
    await expect(page.getByTestId('category-count-vehicles')).toHaveCount(0);

    await page.goto(`/breakdown/print?script=${scriptId}`);
    await expect(page.getByTestId('bd-row').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('bd-element-col')).toHaveCount(0);
    await expect(page.getByTestId('bd-elements-none')).toBeVisible();
  });
});
