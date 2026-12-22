/**
 * ONE DAY ON THE PLATE, SAID ONCE.
 *
 * The scene workspace's plate drew two chips: the heading's own — which leads with the day the script PRINTS, "DAY 1"
 * — and the export's story day, "Day 1", our count of days. On a script that prints its days and where our count
 * agrees, that was the same fact twice, stacked. Now our count is drawn only where it adds something — the heading
 * prints no day, or our count differs — and it is called "Story day" so the two cannot be read as one fact.
 *
 * The script is invented here (no corpus file is added): five headings printing days 1, 1, 2, 2, 4. Our count runs
 * 1, 1, 2, 2, 3 — four scenes where the two agree and one where they do not, read off the export rather than
 * assumed. Asserted by the number of chips on the plate and by test id, per scene id.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, pageReady, seedOrg, useSession } from './fixtures';

const PRINTED_DAYS = ['INT. DAY 1 WAITING AREA', 'INT. DAY 1 CONSULTING ROOM', 'EXT. DAY 2 CAR PARK', 'INT. DAY 2 WAITING AREA', 'EXT. DAY 4 CAR PARK']
  .map((h, i) => `${h}\n\nVESNA waits. DRAGUTIN does not.\n\n                      VESNA\n          Scene ${i + 1}, and still here.\n\n\n`)
  .join('');

interface ExportedScene { id: string; slug: string; storyDay: { index: number } | null }

test('a heading that prints the day our count agrees with shows one day chip; a different count is a labelled second chip', async ({ page, context }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('story-day-chip');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', { name: 'printed-days.txt', mimeType: 'text/plain', buffer: Buffer.from(PRINTED_DAYS) });
  await expectBreakdown(page);
  const stats = page.getByTestId('ss-stats');
  await expect(stats).toHaveAttribute('data-script', /.+/);
  const scriptId = (await stats.getAttribute('data-script')) ?? '';

  const r = await page.request.get(`/api/scripts/${scriptId}/breakdown-export`);
  expect(r.status(), await r.text()).toBe(200);
  const scenes = ((await r.json()) as { scenes: ExportedScene[] }).scenes;
  expect(scenes).toHaveLength(5);
  // The day each heading prints, from the heading the export carries (this file's own invented text).
  const cases = scenes.map((s) => {
    const printed = Number(/\bDAY (\d+)\b/.exec(s.slug)?.[1] ?? Number.NaN);
    if (s.storyDay === null || Number.isNaN(printed)) throw new Error(`scene ${s.id} has no day to compare`);
    return { id: s.id, printed, ours: s.storyDay.index };
  });
  // Both kinds occur, or the test below proves only one half of the rule.
  expect(cases.filter((c) => c.printed === c.ours).length).toBeGreaterThan(0);
  expect(cases.filter((c) => c.printed !== c.ours).length).toBeGreaterThan(0);

  for (const c of cases) {
    await page.goto(`/scene?script=${scriptId}&scene=${c.id}`);
    await pageReady(page);
    const ws = page.getByTestId('scene-workspace');
    await expect(ws).toHaveAttribute('data-scene-id', c.id);
    // The export is read after the page: wait until the workspace says our day in words, so a plate counted before
    // the read could not pass for one that has nothing to add.
    await ws.locator('[data-testid="ws-tab"][data-tab="intel"]').click();
    await expect(ws.getByTestId('ws-intel-day').locator('b')).toHaveText(new RegExp(`^Day ${c.ours}\\b`));

    const plate = ws.getByTestId('ws-plate');
    await expect(plate.getByTestId('ws-heading-chip')).toHaveCount(1);
    if (c.printed === c.ours) {
      await expect(plate.locator('.sstudio-ws__chip')).toHaveCount(1);
      await expect(plate.getByTestId('ws-story-day-chip')).toHaveCount(0);
      await expect(ws.getByTestId('ws-intel-day-printed')).toHaveCount(0);
    } else {
      await expect(plate.locator('.sstudio-ws__chip')).toHaveCount(2);
      await expect(plate.getByTestId('ws-story-day-chip')).toHaveAttribute('data-story-day', String(c.ours));
      // In words too: our count, beside the day the heading prints.
      await expect(ws.getByTestId('ws-intel-day-printed')).toHaveCount(1);
    }
  }
});
