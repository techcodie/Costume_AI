/**
 * ══ A BUTTON ON A PHONE WRAPS; ON A DESKTOP IT IS WHAT IT WAS ══
 * (before the deploy, 23 November 2026)
 *
 * Prompt 17's shared `.button` was one line at a fixed 40px, so any label longer
 * than its row pushed a phone's page sideways. It had been fixed for one row
 * only. Below 700px the shared button now wraps when it must and grows to hold
 * its label; above that nothing changed. Both halves are asserted, because a
 * fix for the narrow case that moves the wide one is a second bug:
 *
 *   - at 320px a label longer than the row wraps inside the page, and the page
 *     does not scroll sideways;
 *   - on a desktop a normal button is one line at preview36's size — the steel
 *     pill 27px, the soft (ghost) button 29px (the look as preview36 draws it,
 *     24 November 2026; it was 40px and 36px) — and a short label on a phone
 *     keeps that too;
 *   - Scene Studio's stale-parse banner, whose second button ended at 508px on a
 *     320px window, now fits, the banner and both buttons inside the window
 *     (fixed in the shared stylesheet; its component is Ritik's and is
 *     unchanged). Whether the whole of `/scene` fits at 320px is a separate
 *     question with its own cause and spec (hidden-tooltip-takes-no-room).
 *
 * Every element is found by its test id; every measurement is taken after an
 * auto-retrying wait on the element itself.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Far longer than a 288px row holds on one line. */
const LONG = 'Add this costume to the production’s shooting plan for every scene it is worn in';

async function sideways(page: Page): Promise<{ scrollWidth: number; clientWidth: number }> {
  return page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
}

/** A button with a long label, put at the top of the page's main column — the shared rule, on a real page's stylesheet. */
async function addLongButton(page: Page): Promise<void> {
  await page.evaluate((label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'button button--primary';
    b.setAttribute('data-testid', 'long-label-button');
    b.textContent = label;
    document.querySelector('main#main')?.prepend(b);
  }, LONG);
}

test.describe('the shared button', () => {
  test('at 320px a label longer than its row wraps inside the page, and a short one keeps its 27px', async ({ page, context }) => {
    const org = await seedOrg('buttons-phone');
    await useSession(context, org);
    await page.setViewportSize({ width: 320, height: 800 });
    // The production's team tab: its frame keeps the shared buttons (its first page is now the teacher's project view).
    await page.goto(`/projects/${org.projectId}/team`);
    await pageReady(page);
    const edit = page.getByTestId('project-edit');
    await expect(edit).toBeVisible();

    // A short label still fits on one line, so nothing about it changes. Rounded: measured while the page
    // head's rise is still translating it, a box reads 26.99997px — a float's error, not another height.
    const short = await edit.boundingBox();
    expect(Math.round(short?.height ?? -1), 'a short label on a phone is no longer 27px tall').toBe(27);

    await addLongButton(page);
    const long = page.getByTestId('long-label-button');
    await expect(long).toBeVisible();
    const box = await long.boundingBox();
    expect(box, 'the long button has no box').not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 9999), 'the long label runs past the window').toBeLessThanOrEqual(320);
    expect(box?.height ?? -1, 'the long label did not wrap (still one 27px line)').toBeGreaterThan(27);
    const s = await sideways(page);
    expect(s.scrollWidth, `the page scrolls sideways (${s.scrollWidth} > ${s.clientWidth})`).toBeLessThanOrEqual(s.clientWidth);
  });

  test('on a desktop a normal button is preview36\'s 27px steel pill and one line, a soft one 29px', async ({ page, context }) => {
    const org = await seedOrg('buttons-desktop');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    // The production's team tab: its frame keeps the shared buttons (its first page is now the teacher's project view).
    await page.goto(`/projects/${org.projectId}/team`);
    await pageReady(page);
    const edit = page.getByTestId('project-edit');
    const compact = page.getByTestId('project-research');
    await expect(edit).toBeVisible();
    await expect(compact).toBeVisible();
    expect(Math.round((await edit.boundingBox())?.height ?? -1), 'a normal button is no longer 27px on a desktop').toBe(27);
    expect(Math.round((await compact.boundingBox())?.height ?? -1), 'a soft (ghost) button is no longer 29px on a desktop').toBe(29);
    expect(await edit.evaluate((el) => getComputedStyle(el).whiteSpace), 'a desktop button may now wrap').toBe('nowrap');

    // And the same long label, on a desktop, stays one line at 27px: the phone rule does not reach here.
    await addLongButton(page);
    const long = page.getByTestId('long-label-button');
    await expect(long).toBeVisible();
    expect(Math.round((await long.boundingBox())?.height ?? -1), 'the phone rule changed a desktop button').toBe(27);
  });

  test('at 320px Scene Studio’s stale-parse banner fits, both its buttons inside the window', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('buttons-stale-banner');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // Age the one script of this fresh studio as a deploy would, so the banner shows.
    await withOwner(async (sql) => {
      const rows = await sql<{ id: string }[]>`select id from scripts where org_id = ${org.orgId}::uuid`;
      expect(rows, 'a fresh studio with one upload has one script').toHaveLength(1);
      await sql`update scripts set parser_version = ${`0.0.1-old-${randomBytes(2).toString('hex')}`} where id = ${rows[0]?.id ?? ''}::uuid`;
    });

    await page.setViewportSize({ width: 320, height: 900 });
    await page.reload();
    const banner = page.getByTestId('stale-banner');
    await expect(banner).toBeVisible({ timeout: 30_000 });
    // The banner, and everything in it that a phone must reach: each ends inside the window.
    for (const id of ['stale-banner', 'reparse-preview-button', 'reparse']) {
      const el = page.getByTestId(id);
      await expect(el).toBeVisible();
      const b = await el.boundingBox();
      expect(b?.x ?? -1, `${id} starts outside the window`).toBeGreaterThanOrEqual(0);
      expect((b?.x ?? 0) + (b?.width ?? 9999), `${id} runs past the 320px window`).toBeLessThanOrEqual(320);
    }
    // And its words keep a readable width beside the mark, not a word a line.
    const words = await page.locator('.stale-banner__body').boundingBox();
    expect(words?.width ?? -1, 'the banner’s words were squeezed to a word a line').toBeGreaterThan(160);
  });
});
