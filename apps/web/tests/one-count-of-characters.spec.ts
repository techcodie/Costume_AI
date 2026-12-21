/**
 * ONE PRODUCTION, ONE COUNT OF PEOPLE.
 *
 * The defect, as a person saw it: Scene Studio's bar of figures said one number of characters, its Costume flow a
 * second, and Sizes & Measurements a third — for one production with one script. Three counts of three different
 * things, each labelled "characters":
 *
 *   - the bar counted the people ON CAMERA in the breakdown (a heard-only voice left out);
 *   - the Costume flow counted everybody with a cue in the script (the right population);
 *   - Sizes counted every character ROW of the production, and a re-read leaves behind the rows of names it no longer
 *     prints, with their old scene counts (apps/api/src/cast/in-script.ts).
 *
 * Reproduced here the way a re-read leaves it: the script is read, and a name no reading prints now is in the
 * roster, measured. Every surface is then held to the Costume flow's count, which is derived from the script's cues
 * on its own and shares no code with the roster — and the left-behind name is shown, marked, and counted apart.
 *
 * Identities and counts only: cards by `data-character`, figures by test id. Corpus fixture (`text-vo-os.txt`).
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { expectBreakdown, fixturePath, OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

interface RosterRow { id: string; inScripts: { scriptId: string; scenes: number }[]; leftBehind: boolean }

async function roster(page: Page): Promise<RosterRow[]> {
  const r = await page.request.get('/api/characters');
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { characters: RosterRow[] }).characters;
}

/** A row no reading of this script prints — as a re-read leaves it — measured, because that is why it is kept. */
async function leaveBehind(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'NADIA', 'NADIA', 2, 2) returning id`;
    const id = row?.id ?? '';
    await sql`insert into character_measurements (org_id, project_id, character_id, chest_cm)
              values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, 90)`;
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test('every count of characters is the script as it reads now, and a left-behind name is marked and counted apart', async ({ page, context }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('one-count');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('text-vo-os.txt'));
  await expectBreakdown(page);
  const left = await leaveBehind(org);

  // ── THE REFERENCE: the Costume flow's count, from the script's cues ──
  await page.goto('/scene/flow');
  await pageReady(page);
  const flowCount = page.getByTestId('flow-character-count');
  await expect(flowCount).toHaveText(/^\d+$/);
  const n = Number(await flowCount.textContent());
  // Non-vacuity: a fixture with nobody in it would make every equality below true.
  expect(n).toBeGreaterThan(1);

  // The roster, by identity: n named, the seeded row the only one left behind.
  const rows = await roster(page);
  expect(rows.filter((r) => r.inScripts.length > 0)).toHaveLength(n);
  expect(rows.filter((r) => r.leftBehind).map((r) => r.id)).toEqual([left]);
  const named = rows.find((r) => r.inScripts.length > 0);
  if (named === undefined) throw new Error('the reading names nobody');

  // One of the script's characters is measured too, so "measured" counts can be told from the left-behind one.
  const measured = await page.request.put(`/api/characters/${named.id}/measurements`, { data: { chestCm: 96 } });
  expect(measured.status(), await measured.text()).toBe(200);

  // ── SCENE STUDIO: the bar, the composer and the section tabs ──
  await page.goto('/scene');
  await pageReady(page);
  await expectBreakdown(page);
  await expect(page.getByTestId('ss-stat-characters').locator('b')).toHaveText(String(n));
  // Sizes is measured-of-the-same-people: the left-behind row's measurement is not one of them.
  await expect(page.getByTestId('ss-stat-sizes').locator('b')).toHaveText(`1/${n}`);
  await page.getByTestId('ss-characters-chip').click();
  await expect(page.getByTestId('ss-character')).toHaveCount(n);
  const tabCounts = page.getByTestId('sstudio-tab-count');
  await expect(tabCounts.first()).toBeVisible();
  for (const count of await tabCounts.all()) await expect(count).toHaveText(String(n));

  // ── SIZES & MEASUREMENTS ──
  await page.goto('/measurements');
  await pageReady(page);
  await expect(page.getByTestId('cast-count')).toHaveText(String(n));
  await expect(page.getByTestId('measured-count')).toHaveText(`1 of ${n}`);
  await expect(page.locator('[data-testid="sizes-tab"][data-tab="characters"] [data-testid="sizes-tab-count"]')).toHaveText(String(n));
  await expect(page.getByTestId('cast-earlier-count')).toHaveText('1');
  // The script's characters are listed; the left-behind name is not among them until asked for...
  await expect(page.getByTestId('sizes-card')).toHaveCount(n);
  await expect(page.locator(`[data-testid="sizes-card"][data-character="${left}"]`)).toHaveCount(0);
  // ...and then it is the only card, kept with its measurement, and marked where its scene count was.
  await page.getByTestId('show-earlier').click();
  await expect(page.getByTestId('sizes-card')).toHaveCount(1);
  const leftCard = page.locator(`[data-testid="sizes-card"][data-character="${left}"]`);
  await expect(leftCard).toHaveCount(1);
  await expect(leftCard.getByTestId('earlier-reading')).toHaveCount(1);
  await expect(page.getByTestId('sizes-filter')).toHaveValue('earlier');

  // The analytics count the same people.
  await page.goto('/measurements/analytics');
  await pageReady(page);
  await expect(page.getByTestId('analytics-measured')).toHaveText(`1 of ${n}`);

  // ── THE CHARACTERS LIBRARY: every card, the left-behind one marked, and counted apart ──
  await page.goto('/characters');
  await pageReady(page);
  await expect(page.getByTestId('pc-character')).toHaveCount(n + 1);
  await expect(page.getByTestId('pc-characters-count')).toHaveText(`${n} characters · 1 production · 1 only in an earlier reading`);
  const leftFigures = page.locator(`[data-testid="pc-character"][data-character="${left}"]`).getByTestId('pc-character-figures');
  await expect(leftFigures).toContainText('only in an earlier reading');
  await expect(leftFigures).not.toContainText('scene');
  const namedFigures = page.locator(`[data-testid="pc-character"][data-character="${named.id}"]`).getByTestId('pc-character-figures');
  await expect(namedFigures).toContainText(/\d+ scenes? ·/);
});
