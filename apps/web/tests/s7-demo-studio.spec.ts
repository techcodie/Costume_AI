/**
 * SIR'S 7 DECEMBER DEMO STUDIO (/about/demo): his modules and demos, each
 * worded to what the app does.
 *
 * What is asserted, with no session (About us is public):
 *   - every module of his rail and every demo of each module renders, by its
 *     `data-group` / `data-demo` id, and the banner's three figures are the
 *     lists' own counts; the old Coming soon address opens the page;
 *   - choosing a demo shows its title, its text and every one of its steps,
 *     an "Open" to the real page, and a stage that says "Demo · sample
 *     project"; a Coming soon demo says so and draws no stage and no steps;
 *   - under reduced motion nothing plays on its own and every step's line is
 *     shown at once; with motion the steps advance by themselves, and Pause
 *     stops them;
 *   - the rail, the demos and the steps are buttons a keyboard reaches;
 *   - at phone width the page does not scroll sideways.
 */
import { expect, test, type Page } from '@playwright/test';

import { DEMO_COUNTS, DEMO_GROUPS, DEMO_STEP_MS, DEMOS, demosOf, isStaged } from '../lib/demo-studio';
import { pageReady } from './fixtures';

async function open(page: Page, motion: 'reduce' | 'no-preference'): Promise<void> {
  await page.emulateMedia({ reducedMotion: motion });
  await page.goto('/about/demo');
  await pageReady(page);
  await expect(page.getByTestId('demo-studio')).toBeVisible();
  /* The player knows the visitor's motion setting once it has mounted; wait for it rather than read early. */
  await expect(page.getByTestId('demo-studio')).toHaveAttribute('data-still', motion === 'reduce' ? 'true' : 'false');
}

const group = (page: Page, key: string) => page.locator(`[data-testid="demo-group"][data-group="${key}"]`);
const tab = (page: Page, id: string) => page.locator(`[data-testid="demo-tab"][data-demo="${id}"]`);

test('every module and every demo of his rail, by id, on a public page in the About frame', async ({ page }) => {
  await open(page, 'reduce');
  await expect(page.locator('[data-testid="about-nav-link"][data-section="demo"]')).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('[data-testid="demo-stat"][data-stat="staged"] b')).toHaveText(String(DEMO_COUNTS.staged));
  await expect(page.locator('[data-testid="demo-stat"][data-stat="groups"] b')).toHaveText(String(DEMO_COUNTS.groups));
  await expect(page.locator('[data-testid="demo-stat"][data-stat="soon"] b')).toHaveText(String(DEMO_COUNTS.soon));

  await expect(page.getByTestId('demo-group')).toHaveCount(DEMO_GROUPS.length);
  let seen = 0;
  for (const g of DEMO_GROUPS) {
    await group(page, g.key).click();
    await expect(group(page, g.key)).toHaveAttribute('aria-pressed', 'true');
    const own = demosOf(g.key);
    await expect(page.getByTestId('demo-tab')).toHaveCount(own.length);
    for (const d of own) {
      await expect(tab(page, d.id)).toBeVisible();
      await expect(tab(page, d.id)).toHaveAttribute('data-status', d.status);
      seen += 1;
    }
  }
  expect(seen, 'every demo was looked for').toBe(DEMOS.length);

  // An old link to the Coming soon page opens the page it became.
  await page.goto('/soon/demo-studio');
  await expect(page).toHaveURL(/\/about\/demo$/);
});

test('choosing a demo shows its title, its steps and its Open; Coming soon says so and draws nothing', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, 'reduce');
  const aside = page.getByTestId('demo-aside');
  let checked = 0;
  for (const d of DEMOS) {
    await group(page, d.group).click();
    await tab(page, d.id).click();
    await expect(aside).toHaveAttribute('data-demo', d.id);
    await expect(page.getByTestId('demo-title')).toHaveText(d.title);
    await expect(page.getByTestId('demo-text')).toHaveText(d.text);
    if (isStaged(d)) {
      await expect(page.getByTestId('demo-step')).toHaveCount(d.steps.length);
      for (const [j, s] of d.steps.entries()) {
        const row = page.locator(`[data-testid="demo-step"][data-step="${j}"]`);
        await expect(row).toContainText(s.title);
        await expect(row).toContainText(s.line);
      }
      await expect(page.getByTestId('demo-open')).toHaveAttribute('href', d.open.href);
      const stage = page.getByTestId('demo-stage');
      await expect(stage).toHaveAttribute('data-demo', d.id);
      await expect(stage.getByTestId('demo-sample')).toHaveText('Demo · sample project');
      await expect(page.getByTestId('demo-soon')).toHaveCount(0);
    } else {
      await expect(page.getByTestId('demo-soon')).toHaveAttribute('data-demo', d.id);
      await expect(page.getByTestId('demo-soon')).toContainText('Coming soon');
      await expect(page.getByTestId('demo-soon-badge')).toHaveText('Coming soon');
      await expect(page.getByTestId('demo-stage')).toHaveCount(0);
      await expect(page.getByTestId('demo-step')).toHaveCount(0);
      if (d.near === null) await expect(page.getByTestId('demo-near')).toHaveCount(0);
      else await expect(page.getByTestId('demo-near')).toHaveAttribute('href', d.near.href);
    }
    checked += 1;
  }
  expect(checked).toBe(DEMOS.length);
});

test('under reduced motion nothing plays on its own and every step is shown at once', async ({ page }) => {
  await open(page, 'reduce');
  const root = page.getByTestId('demo-studio');
  const first = DEMOS.find(isStaged);
  expect(first, 'there is a demo with steps').toBeDefined();
  if (first === undefined) return;
  await expect(root).toHaveAttribute('data-demo', first.id);
  await expect(root).toHaveAttribute('data-playing', 'false');
  await expect(page.getByTestId('demo-play')).toHaveAttribute('aria-label', 'Play');
  await expect(page.getByTestId('demo-still-note')).toBeVisible();
  await expect(page.getByTestId('demo-step')).toHaveCount(first.steps.length);
  for (const [j, s] of first.steps.entries()) {
    await expect(page.locator(`[data-testid="demo-step"][data-step="${j}"] span`)).toBeVisible();
    await expect(page.locator(`[data-testid="demo-step"][data-step="${j}"] span`)).toHaveText(s.line);
  }
  // The stage stands at the last step, and a step chosen by the visitor stays chosen: nothing moves it on.
  await expect(root).toHaveAttribute('data-step', String(first.steps.length - 1));
  await page.locator('[data-testid="demo-step"][data-step="0"] button').click();
  await expect(root).toHaveAttribute('data-step', '0');
  await page.waitForTimeout(DEMO_STEP_MS + 700);
  await expect(root).toHaveAttribute('data-step', '0');
  await expect(root).toHaveAttribute('data-demo', first.id);
});

test('with motion the steps advance by themselves, and Pause stops them', async ({ page }) => {
  await open(page, 'no-preference');
  const root = page.getByTestId('demo-studio');
  await expect(root).toHaveAttribute('data-playing', 'true');
  await expect(root).toHaveAttribute('data-step', '1', { timeout: DEMO_STEP_MS * 3 });
  await page.getByTestId('demo-play').click();
  await expect(root).toHaveAttribute('data-playing', 'false');
  await expect(page.getByTestId('demo-play')).toHaveAttribute('aria-label', 'Play');
});

test('the rail, the demos and the steps answer the keyboard', async ({ page }) => {
  await open(page, 'reduce');
  await group(page, 'op').focus();
  await page.keyboard.press('Enter');
  await expect(group(page, 'op')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'op-inventory').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('demo-aside')).toHaveAttribute('data-demo', 'op-inventory');
  await page.locator('[data-testid="demo-step"][data-step="1"] button').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('demo-studio')).toHaveAttribute('data-step', '1');
  await page.getByTestId('demo-next').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('demo-aside')).not.toHaveAttribute('data-demo', 'op-inventory');
});

test('at phone width the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'reduce');
  await expect(page.getByTestId('demo-stage')).toBeVisible();
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement;
    /* No scrolling element would be a failed read, so it is a figure that fails, never one that passes. */
    return el === null ? 1_000_000 : el.scrollWidth - el.clientWidth;
  });
  expect(overflow, 'the page scrolls sideways at 390px').toBeLessThanOrEqual(0);
});
