/**
 * MY CANVAS'S BOOK READER READS A SCRIPT LONGER THAN ONE PAGE OF THE LISTING.
 *
 * `GET /v1/scripts/:id/scenes` returns at most 200 scenes and a `nextCursor`.
 * The reader (`/content-studio/<scriptId>`) asked for `limit=500` in one
 * request and never read the cursor, so a 230-scene script's book stopped at
 * scene 200 and nothing said the rest existed. The reader now walks the
 * cursor with the shared walk in `lib/scene-listing.ts`.
 *
 * The script is generated, as `long-script-loads-whole.spec.ts` generates
 * its own: the one property that matters is MORE SCENES THAN ONE PAGE, every
 * slug is distinct by construction, and the vocabulary is the anonymised
 * corpus's. A Fountain file carries no printed pages, so the parser puts every
 * line on its page 1 and the book shows that one leaf with every scene's
 * heading on it — which is what makes the count below a count of scenes.
 *
 * What is asserted is what became IMPOSSIBLE: before the fix, no wait of any
 * length put more than 200 scene headings in the book, and the last scene —
 * named by its row id, never by its slug or its position on screen — was
 * never on the page at all.
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, expectBreakdown, seedOrg, useSession } from './fixtures';

/** More than the API's page of 200, and not a multiple of it. */
const SCENES = 230;

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

function longFountain(count: number): string {
  const parts = ['Title: Long Read', 'Author: SCRIPT-A', ''];
  for (let n = 1; n <= count; n += 1) {
    parts.push(
      `EXT. QUAY ${n} - ${n % 2 === 0 ? 'NIGHT' : 'DAY'}`,
      '',
      `VESNA counts crates at berth ${n}.`,
      '',
      'VESNA',
      `Berth ${n}.`,
      '',
      'DRAGUTIN MILOSAVLJEVIC',
      `Answer ${n}.`,
      '',
    );
  }
  return parts.join('\n');
}

async function upload(page: Page): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'long-read.fountain',
    mimeType: 'text/plain',
    buffer: Buffer.from(longFountain(SCENES), 'utf8'),
  });
}

test(`the book holds all ${SCENES} scenes, the last one included`, async ({ page, context }) => {
  const org = await seedOrg('canvas-long');
  await useSession(context, org);
  await page.goto('/scene');
  await upload(page);
  await expectBreakdown(page);
  await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);

  const stored = await withSql(async (sql) => {
    const [script] = await sql<{ id: string }[]>`select id from scripts where org_id = ${org.orgId}`;
    const scenes = await sql<{ id: string }[]>`
      select id from scenes where script_id = ${script?.id ?? ''} order by scene_index`;
    return { scriptId: script?.id ?? '', sceneIds: scenes.map((s) => s.id) };
  });
  // The fixture is what the test says it is, before anything is read off the page.
  expect(stored.sceneIds).toHaveLength(SCENES);
  const last = stored.sceneIds[stored.sceneIds.length - 1] ?? 'no-last-scene';
  const pastTheFirstPage = stored.sceneIds[200] ?? 'no-scene-201';

  await page.goto(`/content-studio/${stored.scriptId}`);
  await expect(page.getByTestId('script-reader')).toBeVisible();
  await expect(page.getByTestId('book-heading')).toHaveCount(SCENES);
  await expect(page.locator(`[data-testid="book-heading"][data-scene="${pastTheFirstPage}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-testid="book-heading"][data-scene="${last}"]`)).toHaveCount(1);
});
