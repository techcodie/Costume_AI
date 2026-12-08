/**
 * THE DESIGN STUDIO SCREENS THIS PASS CHANGED, AT 320PX, SCROLL NOTHING
 * SIDEWAYS (preview36 completion, 23 Nov 2026).
 *
 * Each screen is loaded WITH the content this pass added — a board card, an
 * arranged pin, a template with a saved version, the try-on figure — because
 * an empty screen fits any width and would pass while proving nothing. The
 * content is waited for (an auto-retrying assertion) before the width is read.
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession } from './fixtures';

async function overflowOf(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test('Moodboards, Made to measure, the Measurements Library, the merchandise studio and the try-on fit 320px', async ({ page, context }) => {
  const org = await seedOrg('studio-320');
  await useSession(context, org);
  const ids = await (async () => {
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
      const [b] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
        values (${org.orgId}, ${org.projectId}, 'character', ${c?.id ?? ''}, 'A board with a long name for a narrow screen', ${org.userId}::uuid) returning id`;
      const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Mara Quill', ${org.userId}::uuid) returning id`;
      for (const title of ['Front, relaxed', 'Side, arms out']) {
        await sql`insert into library_items (org_id, library, performer_id, title, created_by) values (${org.orgId}, 'm2m', ${p?.id ?? ''}, ${title}, ${org.userId}::uuid)`;
      }
      return { board: b?.id ?? '', performer: p?.id ?? '' };
    } finally { await sql.end({ timeout: 5 }); }
  })();
  await page.goto('/merchandise');
  await pageReady(page);
  const made = await page.request.post('/api/merchandise/collections', { data: { name: 'Launch' } });
  const collection = (await made.json()) as { id: string };
  const tee = (await (await page.request.post(`/api/merchandise/collections/${collection.id}/products`, { data: { productType: 'tshirt', name: 'Crew tee' } })).json()) as { id: string };
  await page.request.post(`/api/merchandise/products/${tee.id}/designs`, { data: { name: 'Tee navy' } });

  await page.setViewportSize({ width: 320, height: 800 });

  // The teacher's Made to Measure design (26 November 2026): a reference board and a client, each with a long name.
  const board = (await (await page.request.post('/api/reference-boards', { data: { name: 'A board with a long name for a narrow screen', scene: 'Scene 4 · Market' } })).json()) as { id: string };
  const client = (await (await page.request.post('/api/personal-clients', { data: { name: 'A client with a long name', note: 'Broad shoulders, tailored blazers throughout.' } })).json()) as { item: { id: string } };

  await page.goto('/designer/moodboards?tab=reference');
  await expect(page.locator(`[data-testid="mtm-mood-card"][data-board="${board.id}"]`)).toBeVisible();
  expect(await overflowOf(page), 'Moodboards').toBeLessThanOrEqual(0);
  await page.locator(`[data-testid="mtm-mood-card"][data-board="${board.id}"]`).click();
  await expect(page.getByTestId('mtm-mood-detail')).toBeVisible();
  expect(await overflowOf(page), 'a board').toBeLessThanOrEqual(0);

  await page.goto('/designer/made-to-measure');
  await pageReady(page);
  await page.locator(`[data-testid="mtm-card"][data-client="${client.item.id}"]`).click();
  await expect(page.getByTestId('mtm-measure')).toHaveCount(6);
  expect(await overflowOf(page), 'Made to measure').toBeLessThanOrEqual(0);

  // An actor's arranged pins, now on the Measurements Library.
  await page.goto('/designer/measurements');
  await pageReady(page);
  await page.locator(`[data-testid="ml-card"][data-person="performer:${ids.performer}"]`).click();
  await expect(page.getByTestId('reference')).toHaveCount(2);
  expect(await overflowOf(page), 'the Measurement Library').toBeLessThanOrEqual(0);

  await page.goto('/merchandise');
  await expect(page.locator('[data-testid="merch-template"][data-type="tshirt"] [data-testid="merch-template-version"]')).toHaveCount(1);
  expect(await overflowOf(page), 'the merchandise studio').toBeLessThanOrEqual(0);

  await page.goto('/designer/styling?tab=workspace');
  await expect(page.getByTestId('styling-tryon-garment')).toBeVisible();
  expect(await overflowOf(page), 'the try-on').toBeLessThanOrEqual(0);
});
