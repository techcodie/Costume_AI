/**
 * THE SCRIPTS TAB AND THE E-BOOK VIEWER (preview36 `#scriptTab`, `openScripts`,
 * `openEbook`) — Update 5, Prompt 13c.
 *
 * What is asserted, in a fresh organisation with three productions — one with
 * an extract that prints its own page numbers (it starts on printed page 22),
 * one with a script that prints none, one with no script:
 *
 *   - the 📜 tab opens the "📜 Scripts" pane, one row per production, by id;
 *   - each parsed script shows its format, the parser's page count and the day
 *     it was uploaded; a production with no script says so;
 *   - Read opens the viewer, and its page labels follow the provenance rule:
 *     the printed numbers where the script prints them, with no "our count"
 *     marker; "page N of M (our count)" where it prints none — on the corner
 *     of every leaf shown and in the line under the book;
 *   - closing the viewer gives focus back to the tab;
 *   - Upload switches to that production and opens Scene Studio.
 *
 * The expected labels are read from the parsed scenes in the database — the
 * parser's own `page_start` and `printed_page_start` — never from the screen.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function upload(page: Page, fixture: string): Promise<void> {
  await page.goto('/scene');
  await pageReady(page);
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
}

async function switchTo(page: Page, projectId: string): Promise<void> {
  const r = await page.request.post('/api/projects/switch', { data: { projectId } });
  expect(r.status(), `switching to ${projectId}: ${await r.text()}`).toBe(200);
}

/** The parser's printed label for the script's first physical page, or null where it printed none. */
async function printedOnPageOne(scriptId: string): Promise<string | null> {
  const rows = await withOwner((sql) => sql<{ printed: string | null }[]>`
    select printed_page_start as printed from scenes where script_id = ${scriptId}::uuid and page_start = 1 order by scene_index limit 1`);
  expect(rows, `script ${scriptId} has no scene starting on its first page`).toHaveLength(1);
  return rows[0]?.printed ?? null;
}

test('the Scripts tab lists every production’s scripts; the viewer’s page labels say whose numbers they are', async ({ page, context }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('scripts-tab');
  await useSession(context, org);
  const { spec, empty } = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into projects (org_id, title, created_at) values (${org.orgId}::uuid, 'scripts-tab Second', now() + interval '1 minute') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into projects (org_id, title, created_at) values (${org.orgId}::uuid, 'scripts-tab Third', now() + interval '2 minutes') returning id`;
    return { spec: b?.id ?? '', empty: c?.id ?? '' };
  });

  await upload(page, 'pdf-continued.pdf');
  await switchTo(page, spec);
  await upload(page, 'pdf-standard.pdf');
  const scripts = await withOwner((sql) => sql<{ id: string; project_id: string; page_count: number | null }[]>`
    select id, project_id, page_count from scripts where org_id = ${org.orgId}::uuid order by created_at`);
  expect(scripts).toHaveLength(2);
  const printedScript = scripts.find((s) => s.project_id === org.projectId);
  const specScript = scripts.find((s) => s.project_id === spec);
  expect(printedScript, 'the first production has its script').toBeDefined();
  expect(specScript, 'the second production has its script').toBeDefined();
  const pageOne = await printedOnPageOne(printedScript?.id ?? '');
  expect(pageOne, 'the extract prints its own number on its first page').not.toBeNull();
  expect(await printedOnPageOne(specScript?.id ?? ''), 'the other script prints none').toBeNull();

  await page.goto('/designer');
  await page.getByTestId('scripts-tab').click();
  const pane = page.getByTestId('scripts-pane');
  await expect(pane).toBeVisible();
  await expect(pane.getByRole('heading', { name: '📜 Scripts' })).toBeVisible();
  await expect(pane.getByTestId('scripts-production')).toHaveCount(3);
  const row = (id: string) => pane.locator(`[data-testid="scripts-production"][data-project="${id}"]`);
  await expect(row(empty)).toContainText('No script attached');
  await expect(row(empty).getByTestId('scripts-script')).toHaveCount(0);
  const printedRow = row(org.projectId).locator(`[data-testid="scripts-script"][data-script="${printedScript?.id ?? ''}"]`);
  await expect(printedRow.getByTestId('scripts-script-facts'))
    .toContainText(`PDF · ${printedScript?.page_count ?? -1} pages, as the parser read them · uploaded `);

  // The extract: printed numbers, and no "our count" anywhere on the leaves shown or under them.
  await printedRow.getByTestId('scripts-read').click();
  const viewer = page.getByTestId('script-viewer');
  await expect(viewer).toHaveAttribute('data-script', printedScript?.id ?? '');
  const stage = viewer.getByTestId('book-stage');
  await expect(stage).toBeVisible();
  const leaves = Number(await stage.getAttribute('data-leaves'));
  expect([1, 2]).toContain(leaves);
  const first = viewer.locator('.book__leaf [data-testid="book-face"][data-page="1"]');
  await expect(first).toHaveAttribute('data-printed', pageOne ?? '');
  await expect(first.getByTestId('book-folio')).toHaveText(`${pageOne ?? ''}.`);
  await expect(first.getByTestId('book-folio')).toHaveAttribute('data-folio', 'printed');
  await expect(viewer.locator('.book__leaf [data-testid="book-folio"][data-folio="ours"]')).toHaveCount(0);
  await expect(viewer.getByTestId('book-indicator')).not.toContainText('our count');
  await expect(viewer.getByTestId('book-indicator')).toHaveText(new RegExp(`^Pages? ${pageOne ?? ''}`));

  // Closing gives focus back to the tab.
  await viewer.getByTestId('script-viewer-close').click();
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId('scripts-tab')).toBeFocused();

  // The script that prints none: our count, said, on every leaf shown and under them.
  await page.getByTestId('scripts-tab').click();
  await row(spec).locator(`[data-testid="scripts-script"][data-script="${specScript?.id ?? ''}"]`).getByTestId('scripts-read').click();
  await expect(viewer).toHaveAttribute('data-script', specScript?.id ?? '');
  await expect(viewer.getByTestId('book-stage')).toBeVisible();
  const total = specScript?.page_count ?? -1;
  const shownOurs = viewer.locator('.book__leaf [data-testid="book-folio"][data-folio="ours"]');
  await expect(shownOurs).toHaveCount(leaves);
  await expect(viewer.locator('.book__leaf [data-testid="book-folio"][data-folio="printed"]')).toHaveCount(0);
  await expect(viewer.locator('.book__leaf [data-testid="book-face"][data-page="1"]').getByTestId('book-folio')).toHaveText('1. (our count)');
  await expect(viewer.getByTestId('book-indicator')).toHaveText(leaves === 2 ? `Pages 1–2 of ${total} (our count)` : `Page 1 of ${total} (our count)`);
  // Turning the page keeps saying it.
  await viewer.getByTestId('book-next').click();
  await expect(viewer.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
  await expect(viewer.getByTestId('book-indicator')).toHaveText(leaves === 2 ? `Pages 3–4 of ${total} (our count)` : `Page 2 of ${total} (our count)`);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);

  // Upload: the production with no script becomes the one the studio is on, and Scene Studio opens.
  await page.getByTestId('scripts-tab').click();
  await row(empty).getByTestId('scripts-upload').click();
  await expect(page).toHaveURL(/\/scene$/);
  await expect(page.getByTestId('breadcrumbs')).toContainText('scripts-tab Third');
});
