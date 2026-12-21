/**
 * SCENE STUDIO, NARROWED TO ONE CHARACTER.
 *
 * Picking a name narrows the contact sheet to the scenes where that character
 * has a cue, marks their lines in the scene panel, and travels in the URL. The
 * oracle is what the parser stored at upload — `scene_characters`, read as the
 * owner — matched by SCENE ID, never by a card's position or its slug.
 *
 * What must NOT change is said as plainly: the script's own scene count above
 * the sheet stays the script's, and merging always sees the whole list.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import {
  OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession, type Seeded,
} from './fixtures';

/** Five scenes, seven speakers, and every presence case. See character-script.spec.ts. */
const FIXTURE = 'text-vo-os.txt';

async function upload(page: Page): Promise<void> {
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
}

/** Roster key -> scene id -> stored dialogue lines. Plus the script's scene count. */
async function stored(org: Seeded): Promise<{
  scriptId: string; scenes: number; cast: Map<string, Map<string, number>>;
}> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const scripts = await sql<{ id: string }[]>`
      select id from scripts where project_id = ${org.projectId}::uuid`;
    expect(scripts, 'one upload should make exactly one script').toHaveLength(1);
    const scriptId = scripts[0]?.id ?? '';
    const [counted] = await sql<{ n: number }[]>`
      select count(*)::int as n from scenes where script_id = ${scriptId}::uuid`;
    const rows = await sql<{ scene_id: string; normalized: string; line_count: number }[]>`
      select sc.scene_id, c.normalized, sc.line_count
      from scene_characters sc
      join scenes s on s.id = sc.scene_id
      join characters c on c.id = sc.character_id
      where s.script_id = ${scriptId}::uuid`;
    const cast = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const at = cast.get(row.normalized) ?? new Map<string, number>();
      at.set(row.scene_id, row.line_count);
      cast.set(row.normalized, at);
    }
    return { scriptId, scenes: counted?.n ?? 0, cast };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Pick a character by KEY, whether it is a chip or in the "more" list. */
async function choose(page: Page, key: string): Promise<void> {
  /*
   * THE BAR FIRST, THEN THE ONE-SHOT COUNT. Every chip renders in the same
   * commit as the bar, so once the bar is visible the count below is a fact
   * about the page rather than a race with it — and it decides which control
   * to use, which is the worst place for a read to land early.
   */
  await expect(page.getByTestId('cast-filter')).toBeVisible();
  const chip = page.locator(`[data-testid="cast-filter-chip"][data-key="${key}"]`);
  if (await chip.count() > 0) await chip.click();
  else await page.getByTestId('cast-filter-more').selectOption(key);
  await expect(page.getByTestId('cast-filter')).toHaveAttribute('data-selected', key);
}

test.describe('Scene Studio, one character at a time', () => {
  let org: Seeded;
  let truth: Awaited<ReturnType<typeof stored>>;

  test.beforeEach(async ({ page, context }) => {
    org = await seedOrg('cast-filter');
    await useSession(context, org);
    // The scene's reading view, "Full script & breakdown" (sir's ss-14), is what this spec reads.
    await page.goto('/scene?view=script');
    await upload(page);
    await expectBreakdown(page);
    truth = await stored(org);
    expect(truth.cast.size, 'the fixture stored no cast').toBeGreaterThan(2);
  });

  test('narrows the sheet to exactly their scenes, and leaves the script count alone', async ({ page }) => {
    // A character in SOME scenes but not all — chosen from the data, so the
    // narrowing is visible rather than a no-op on an everywhere character.
    const partial = [...truth.cast].filter(([, at]) => at.size > 0 && at.size < truth.scenes);
    expect(partial.length, 'no character appears in only some scenes').toBeGreaterThan(0);

    for (const [key, at] of partial) {
      await choose(page, key);
      const strip = page.getByTestId('scene-strip');
      await expect(strip).toHaveAttribute('data-total', String(at.size));
      await expect(page.getByTestId('scene-card')).toHaveCount(at.size);
      for (const sceneId of at.keys()) {
        await expect(
          page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`),
          `${key}: scene ${sceneId} is missing from the narrowed sheet`,
        ).toHaveCount(1);
      }
      // The SCRIPT's count is a fact about the script, not about the view.
      await expect(page.getByTestId('scene-count')).toHaveText(`${truth.scenes} scenes`);
      await expect(page).toHaveURL(new RegExp(`character=${encodeURIComponent(key)}`));
    }

    await page.getByTestId('cast-filter-all').click();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(truth.scenes));
    await expect(page).not.toHaveURL(/character=/);
  });

  test('marks exactly their lines in the scene panel', async ({ page }) => {
    let checked = 0;
    for (const [key, at] of truth.cast) {
      await choose(page, key);
      for (const [sceneId, lines] of at) {
        await page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`).click();
        await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', sceneId);
        await expect(
          page.getByTestId('panel-script').locator('[data-element="dialogue"][data-mine="true"]'),
          `${key}: marked lines in ${sceneId}`,
        ).toHaveCount(lines);
        checked += lines;
      }
    }
    expect(checked, 'no line was checked').toBeGreaterThan(0);
  });

  test('the choice survives a reload, and merging always sees every scene', async ({ page }) => {
    const [key, at] = [...truth.cast].find(([, s]) => s.size < truth.scenes) ?? ['', new Map()];
    await choose(page, key);
    await page.reload();
    await expectBreakdown(page);
    await expect(page.getByTestId('cast-filter')).toHaveAttribute('data-selected', key);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(at.size));

    // Adjacency is a property of the WHOLE list, so merge mode shows all of it.
    await page.getByTestId('merge-start').click();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(truth.scenes));
    await expect(page.getByTestId('cast-filter')).toHaveAttribute('data-selected', '');
  });

  test('a cast row in the panel opens that character\'s script', async ({ page }) => {
    const [key] = [...truth.cast].find(([, s]) => s.size > 0) ?? [''];
    const [sceneId] = [...(truth.cast.get(key)?.keys() ?? [])];
    await page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`).click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', sceneId ?? '');
    await page.locator(`[data-testid="cast-script"][data-key="${key}"]`).click();
    await expect(page).toHaveURL(/\/scene\/character\?/);
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);
  });
});
