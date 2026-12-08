/**
 * THE CINEMATIC LAYER, AND THAT REDUCED MOTION REALLY TURNS IT OFF
 * (the look, more cinematic and calmer — 23 November 2026).
 *
 * What is asserted, each on a fresh organisation:
 *
 *   - a KPI figure is its true value while it rolls: every count-up animation
 *     on the page is held mid-roll, and the figure still reads its value — in
 *     its text and in what a screen reader is given — while its real digits
 *     are visibly waiting under the rolling column; let go, the column hands
 *     over. With motion allowed the page rises in, a poster lifts on hover and
 *     the primary action carries its shimmer layer — the same probes the
 *     reduced-motion test reads, so that test is not passing on absent rules;
 *   - under reduced motion the motion is OFF, not merely short: no animation
 *     is named on the page's head and body or on a figure's digits, the
 *     rolling column is not drawn, a hovered poster does not move, the
 *     shimmer layer is not displayed, and nothing is animating;
 *   - approving a look draws one short celebration, which clears itself; under
 *     reduced motion it is not displayed at all.
 *
 * The figures and posters come from the production `seedOrg` makes, read by
 * identity (the poster's `data-project`), never by position.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Two animation frames: enough for a hover's style (and a 1ms transition) to have landed. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => done()); }); }));
}

/** What the motion probes read: the animations named on the page's head and body, a digit's, the shimmer layer's display. */
/* The head is sir's 7 December head line (`.pageshell__svhead`) on a PageShell page, and `.pageshell__head` on the tailor's own shell. */
async function probes(page: Page): Promise<{ head: string; body: string; roll: string; land: string; shimmer: string }> {
  return page.evaluate(() => {
    const style = (selector: string, pseudo: string | null = null): CSSStyleDeclaration | null => {
      const el = document.querySelector(selector);
      return el === null ? null : getComputedStyle(el, pseudo);
    };
    return {
      head: style('main#main > :is(.pageshell__head, .pageshell__svhead)')?.animationName ?? '(no page head)',
      body: style('main#main > :is(.pageshell__head, .pageshell__svhead) ~ *')?.animationName ?? '(no page body)',
      roll: ((c) => (c === undefined ? '(no digit)' : c === 'none' ? 'none' : 'drawn'))(style('[data-testid="designer-tile-productions"] .tally__d', '::before')?.content),
      land: style('[data-testid="designer-tile-productions"] .tally__g')?.animationName ?? '(no digit)',
      // The app's own primary button on the page. The teacher's frame draws its "+ New Project" as he drew it, without the shimmer.
      shimmer: style('main#main .button.button--primary', '::after')?.display ?? '(no primary action)',
    };
  });
}

/** The poster of the seeded production on Designer House, by the production's id. */
function poster(page: Page, org: Seeded): ReturnType<Page['locator']> {
  return page.locator(`[data-testid="designer-strip-project"][data-project="${org.projectId}"]`);
}

test.describe('the cinematic layer', () => {
  test('a KPI figure reads true while it rolls; with motion allowed the page rises, posters lift and the primary action shimmers', async ({ page, context }) => {
    const org = await seedOrg('cine-motion');
    await useSession(context, org);
    await page.goto('/designer');
    await pageReady(page);
    const figure = page.getByTestId('designer-tile-productions');
    await expect(figure).toHaveText('1');

    // Every count-up on the page, held a third of the way through its roll.
    const held = await page.evaluate(() => {
      const rolls = document.getAnimations().filter((a) => ['tally-roll', 'tally-land'].includes((a as CSSAnimation).animationName));
      for (const a of rolls) { a.pause(); a.currentTime = 360; }
      return rolls.length;
    });
    // Non-vacuity: one roll and one landing per digit at least (the figure "1" has one digit).
    expect(held).toBeGreaterThanOrEqual(2);
    await expect(figure).toHaveText('1');
    const midRoll = await figure.evaluate((el) => ({
      text: el.textContent,
      glyph: getComputedStyle(el.querySelector('.tally__g') ?? el).opacity,
      column: getComputedStyle(el.querySelector('.tally__d') ?? el, '::before').opacity,
    }));
    expect(midRoll).toEqual({ text: '1', glyph: '0', column: '1' });
    // What a screen reader is given is the figure, never the rolling column's ten digits.
    const spoken = await figure.ariaSnapshot();
    expect(spoken).toContain('1');
    expect(spoken).not.toMatch(/\d\s+\d\s+\d/);
    // Let go: the column hands over to the real digit.
    await page.evaluate(() => {
      for (const a of document.getAnimations()) if (['tally-roll', 'tally-land'].includes((a as CSSAnimation).animationName)) a.finish();
    });
    const landed = await figure.evaluate((el) => ({
      glyph: getComputedStyle(el.querySelector('.tally__g') ?? el).opacity,
      column: getComputedStyle(el.querySelector('.tally__d') ?? el, '::before').opacity,
    }));
    expect(landed).toEqual({ glyph: '1', column: '0' });

    // The probes the reduced-motion test reads, here showing the motion.
    expect(await probes(page)).toEqual({ head: 'look-rise', body: 'look-rise', roll: 'drawn', land: 'tally-land', shimmer: 'block' });
    await expect(poster(page, org)).toHaveCount(1);
    await poster(page, org).hover();
    await expect.poll(() => poster(page, org).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)).toBe(-4);
  });

  test('under reduced motion every piece of it is off, not merely short', async ({ browser }) => {
    const org = await seedOrg('cine-still');
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await useSession(context, org);
    const page = await context.newPage();
    try {
      await page.goto('/designer');
      await pageReady(page);
      await expect(page.getByTestId('designer-tile-productions')).toHaveText('1');
      expect(await probes(page)).toEqual({ head: 'none', body: 'none', roll: 'none', land: 'none', shimmer: 'none' });
      await expect(poster(page, org)).toHaveCount(1);
      await poster(page, org).hover();
      await settle(page);
      expect(await poster(page, org).evaluate((el) => getComputedStyle(el).transform)).toBe('none');
      await expect.poll(() => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? 'animation'))).toEqual([]);
    } finally {
      await context.close();
    }
  });

  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`approving a look ${motion === 'reduce' ? 'draws no celebration under reduced motion' : 'bursts one short celebration, which clears itself'}`, async ({ browser }) => {
      const org = await seedOrg(`cine-cheer-${motion}`);
      const context = await browser.newContext({ reducedMotion: motion });
      await useSession(context, org);
      const page = await context.newPage();
      try {
        const hero = await withOwner(async (sql) => {
          const rows = await sql<{ id: string }[]>`
            insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
            values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 2, 2) returning id`;
          return rows[0]?.id ?? '';
        });
        expect(hero).not.toBe('');
        await page.goto(`/projects/${org.projectId}/looks`);
        const lookId = await page.evaluate(async (cid) => {
          const r = await fetch(`/api/characters/${cid}/costumes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Wedding day' }) });
          return ((await r.json()) as { id?: string }).id ?? '';
        }, hero);
        expect(lookId).not.toBe('');
        // The review's own address (`?character=` and `?look=`, the page's documented way in): the
        // celebration is what is under test here, not choosing from the lists (looks.spec.ts does that).
        await page.goto(`/projects/${org.projectId}/looks?character=${hero}&look=${lookId}`);
        await pageReady(page);
        await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', lookId);
        await expect(page.getByTestId('lrv-approve')).toBeVisible();

        // Every celebration the page draws, recorded as it is added: it lives under a second.
        await page.evaluate(() => {
          const seen: { display: string; bits: number }[] = [];
          (window as unknown as { cheers: typeof seen }).cheers = seen;
          new MutationObserver((records) => {
            for (const r of records) {
              for (const n of r.addedNodes) {
                if (n instanceof HTMLElement && n.matches('[data-testid="cheer"]')) seen.push({ display: getComputedStyle(n).display, bits: n.children.length });
              }
            }
          }).observe(document.body, { childList: true, subtree: true });
        });
        await page.getByTestId('lrv-approve').click();
        await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
        await expect.poll(() => page.evaluate(() => (window as unknown as { cheers: unknown[] }).cheers.length)).toBe(1);
        const drawn = await page.evaluate(() => (window as unknown as { cheers: { display: string; bits: number }[] }).cheers[0] ?? null);
        if (motion === 'reduce') {
          expect(drawn).toEqual({ display: 'none', bits: 14 });
        } else {
          expect(drawn?.bits).toBe(14);
          expect(drawn?.display ?? 'none').not.toBe('none');
          await expect(page.getByTestId('cheer')).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    });
  }
});
