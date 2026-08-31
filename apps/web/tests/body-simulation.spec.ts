/**
 * THE BODY SIMULATION IS DRIVEN BY MEASUREMENTS *WHILE YOU TYPE*, NOT AFTER
 * THE NETWORK AGREES.
 *
 * measurement-specs.spec.ts already proves the figure's geometry responds to
 * a changed measurement — but every one of those assertions is gated behind
 * `waitForResponse(PATCH)`. They prove the body catches up EVENTUALLY. They
 * cannot distinguish a panel that redraws as you type from one that redraws
 * only once a debounce (700ms) and a full API round trip have completed, and
 * the difference is the entire feature: a spec sheet whose figure lags a
 * second behind the number reads as a picture next to a table, not as a
 * simulation of it.
 *
 * So the assertions here deliberately run with the write path BLOCKED. If the
 * geometry moves while no PATCH can possibly have succeeded, the figure is
 * being driven by local state — which is the only thing "immediately" can
 * mean. This is not route mocking in the sense the Playwright config forbids:
 * nothing is fabricated, no response is invented, and the seeding, rendering
 * and reading all still go through the real stack. One request is held open,
 * to remove the network as an explanation for a change on screen.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

async function createSpecification(page: Page, name: string): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
}

async function measureSegment(page: Page, gy: number, endGx: number, startGx = 2): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, startGx, gy);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, endGx, gy),
  ]);
}

async function nameMeasurement(page: Page, key: string, name: string): Promise<void> {
  const input = page.getByTestId(`name-${key}`);
  await input.fill(name);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    input.blur(),
  ]);
}

interface Metrics { chestW: number }

async function metrics(page: Page): Promise<Metrics> {
  const raw = await page.getByTestId('bodysim-figure').getAttribute('data-metrics');
  return JSON.parse(raw ?? '{}') as Metrics;
}

test.describe('body simulation — live, not eventual', () => {
  test('the chest geometry moves while the value is being typed, with no PATCH allowed to complete', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-live-typing');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B, 100cm — exactly Man's chest baseline
    await nameMeasurement(page, 'AB', 'Chest Width');

    const before = (await metrics(page)).chestW;

    // From here on, no write to this POM can reach the server. Anything that
    // moves on screen moved because of local state.
    await page.route('**/api/measurement-specs/**/poms/**', async () => {
      /* held open forever — deliberately never fulfilled or aborted */
    });

    await page.getByTestId('base-AB').fill('130');

    await expect
      .poll(async () => (await metrics(page)).chestW, {
        timeout: 2_000,
        message:
          'The chest geometry did not change while the value was typed and the PATCH was blocked — '
          + 'the figure is waiting for the network instead of rendering local state.',
      })
      .not.toBe(before);
  });
});
