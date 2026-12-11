/**
 * SIR'S PINTEREST MOOD BOARD WIRED TO PINTEREST (0193), end to end against tests/fake-sources.mts: its sign-in page
 * sends the browser straight back with a code, and its API serves the boards, a board's details and its pins page by
 * page. The browser never reaches the real Pinterest; the API reaches the fake through PINTEREST_API_BASE and
 * MOODBOARD_FETCH_TEST_ORIGIN, and the image service is the FAKE provider (IMAGE_PROVIDER=fake).
 *
 * Every board, pin and picture is found by identity (data-board, data-pinterest-board, data-generation), every count
 * is the whole sentence the screen prints, and every write is read back from the database.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const FAKE_MADE_BY = 'the FAKE image provider (no model ran)';

async function openBoards(page: Page, query = ''): Promise<void> {
  await page.goto(`/designer/moodboards${query}`);
  await pageReady(page);
  await expect(page.getByTestId('mb-page')).toBeVisible();
}

/** Connect through the fake: the sign-in comes back to this page, connected. */
async function connect(page: Page): Promise<void> {
  await openBoards(page);
  const strip = page.getByTestId('mb-pinterest');
  await expect(strip).toHaveAttribute('data-state', 'disconnected');
  await strip.getByTestId('mb-pinterest-connect').click();
  await expect(page).toHaveURL(/\/designer\/moodboards\?pinterest=connected/);
  await expect(strip.getByTestId('mb-pinterest-outcome')).toHaveText('Pinterest is connected.');
  await expect(strip.getByTestId('mb-pinterest-account')).toHaveText('Connected as fake_costume_maker');
}

async function itemsOf(boardId: string): Promise<{ pinterest_pin_id: string | null; pin_url: string | null; file_id: string | null; generation_id: string | null }[]> {
  return withOwner((sql) => sql<{ pinterest_pin_id: string | null; pin_url: string | null; file_id: string | null; generation_id: string | null }[]>`
    select pinterest_pin_id, pin_url, file_id, generation_id from reference_board_items where board_id = ${boardId}::uuid order by pinterest_pin_id`);
}

async function seedImportedBoard(org: Seeded, pinterestBoardId: string, name: string): Promise<string> {
  return withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`
      insert into reference_boards (org_id, name, created_by, pinterest_board_id, pinterest_board_name, pinterest_imported_at)
      values (${org.orgId}, ${name}, ${org.userId}::uuid, ${pinterestBoardId}, ${name}, now() - interval '1 day') returning id`;
    return b?.id ?? '';
  });
}

test('connect, import a whole Pinterest board onto a new board, import it again and nothing doubles, disconnect', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('pinterest-board-import');
  await useSession(context, org);
  await connect(page);

  await page.getByTestId('mb-pinterest-import').click();
  const dialog = page.getByTestId('mb-import-dialog');
  const listed = dialog.getByTestId('mb-import-board');
  await expect(listed).toHaveCount(1);
  await dialog.getByTestId('mb-import-more').click();
  await expect(listed).toHaveCount(2);
  await dialog.locator('[data-testid="mb-import-board"][data-pinterest-board="81001"]').click();

  // The rights are confirmed before anything can be imported.
  await expect(dialog.getByTestId('mb-import-whole')).toBeDisabled();
  await dialog.getByTestId('mb-import-rights').check();
  await dialog.getByTestId('mb-import-whole').click();
  const progress = dialog.getByTestId('mb-import-progress');
  await expect(progress).toHaveAttribute('data-done', 'true', { timeout: 60_000 });
  await expect(progress.getByTestId('mb-import-count')).toHaveText('Done. 2 of 2 pins looked at · 2 added · 0 already on the board');

  const [made] = await withOwner((sql) => sql<{ id: string; name: string; pinterest_board_id: string | null; pinterest_board_name: string | null }[]>`
    select id, name, pinterest_board_id, pinterest_board_name from reference_boards where org_id = ${org.orgId}::uuid`);
  expect(made).toMatchObject({ name: 'Coats and capes', pinterest_board_id: '81001', pinterest_board_name: 'Coats and capes' });
  const boardId = made?.id ?? '';
  const first = await itemsOf(boardId);
  expect(first.map((i) => i.pinterest_pin_id)).toEqual(['8100101', '8100102']);
  for (const i of first) {
    expect(i.pin_url).toBe(`https://www.pinterest.com/pin/${i.pinterest_pin_id ?? ''}/`);
    expect(i.file_id).not.toBeNull();
  }

  // Closing opens the board the pins arrived on: both pins, each marked as from Pinterest.
  await dialog.getByTestId('mb-import-close').click();
  const board = page.locator(`[data-testid="mb-board-page"][data-board="${boardId}"]`);
  await expect(board.getByTestId('mb-pin')).toHaveCount(2);
  await expect(board.getByTestId('mb-pin-from-pinterest')).toHaveCount(2);
  await expect(board.getByTestId('mb-board-pinterest')).toHaveAttribute('data-pinterest-board', '81001');

  // Import new pins: the same Pinterest board, onto the same board. Nothing is added twice.
  await board.getByTestId('mb-reimport').click();
  await dialog.getByTestId('mb-import-rights').check();
  await dialog.getByTestId('mb-import-whole').click();
  await expect(progress).toHaveAttribute('data-done', 'true', { timeout: 60_000 });
  await expect(progress.getByTestId('mb-import-count')).toHaveText('Done. 2 of 2 pins looked at · 0 added · 2 already on the board');
  expect(await itemsOf(boardId)).toHaveLength(2);
  await dialog.getByTestId('mb-import-close').click();

  // Disconnect, after the confirmation; the imported pins stay.
  await board.getByTestId('mb-all-boards').click();
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByTestId('mb-pinterest-disconnect').click();
  await expect(page.getByTestId('mb-pinterest')).toHaveAttribute('data-state', 'disconnected');
  expect(await itemsOf(boardId)).toHaveLength(2);
});

test('a board imported before pages through Pinterest: thirty pins over two pages, and again adds none', async ({ page, context }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('pinterest-board-pages');
  const boardId = await seedImportedBoard(org, '81009', 'Long capes');
  await useSession(context, org);
  await connect(page);

  await openBoards(page, `?board=${boardId}`);
  const board = page.locator(`[data-testid="mb-board-page"][data-board="${boardId}"]`);
  await board.getByTestId('mb-reimport').click();
  const dialog = page.getByTestId('mb-import-dialog');
  await dialog.getByTestId('mb-import-rights').check();
  await dialog.getByTestId('mb-import-whole').click();
  const progress = dialog.getByTestId('mb-import-progress');
  await expect(progress).toHaveAttribute('data-done', 'true', { timeout: 120_000 });
  await expect(progress.getByTestId('mb-import-count')).toHaveText('Done. 30 of 30 pins looked at · 30 added · 0 already on the board');
  const items = await itemsOf(boardId);
  expect(items).toHaveLength(30);
  expect(new Set(items.map((i) => i.pinterest_pin_id)).size).toBe(30);
  await dialog.getByTestId('mb-import-close').click();
  await expect(board.getByTestId('mb-pin')).toHaveCount(30);

  await board.getByTestId('mb-reimport').click();
  await dialog.getByTestId('mb-import-rights').check();
  await dialog.getByTestId('mb-import-whole').click();
  await expect(progress).toHaveAttribute('data-done', 'true', { timeout: 60_000 });
  await expect(progress.getByTestId('mb-import-count')).toHaveText('Done. 30 of 30 pins looked at · 0 added · 30 already on the board');
  expect(await itemsOf(boardId)).toHaveLength(30);
});

test('the plan sheet is kept per board, its prompt is built from it, and a generated picture is saved to the board once', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('pinterest-board-plan');
  const ids = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into reference_boards (org_id, name, project_label, created_by) values (${org.orgId}, 'Frost palette', 'Winter Letters', ${org.userId}::uuid) returning id`;
    const pins: string[] = [];
    for (const [i, caption] of ['Collar reference', 'Lining blue'].entries()) {
      const sha = `${org.orgId.replace(/-/g, '')}${i}`.padEnd(64, 'c').slice(0, 64);
      const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}, 'picture', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, 10, 'image/png', ${`pin${i}.png`}, ${org.userId}::uuid) returning id`;
      const [p] = await sql<{ id: string }[]>`insert into reference_board_items (org_id, board_id, kind, file_id, caption, category, points, brightness, contrast, saturation, grayscale, created_by, remark, plan_slot)
        values (${org.orgId}, ${b?.id ?? ''}::uuid, 'image', ${f?.id ?? ''}::uuid, ${caption}, 'costume', '[]'::jsonb, 100, 100, 100, false, ${org.userId}::uuid,
                ${i === 0 ? 'Keep this collar, narrower cuff.' : null}, ${i === 0 ? 1 : null}) returning id`;
      pins.push(p?.id ?? '');
    }
    return { board: b?.id ?? '', pins };
  });
  const [first] = ids.pins;
  await useSession(context, org);
  await openBoards(page);

  await page.getByTestId('mb-tab-plan').click();
  const plan = page.locator(`[data-testid="mb-plan"][data-board="${ids.board}"]`);
  await expect(plan.getByTestId('mb-plan-count')).toHaveText('1/4 picked');
  await expect(plan.getByTestId('mb-plan-status')).toHaveText('Nothing written on this sheet yet.');

  // Typed key by key, more than one character, then left: the sheet saves as each field is left.
  const model = plan.locator('[data-testid="mb-plan-field"][data-field="model"]');
  await model.pressSequentially('Long wool coat', { delay: 10 });
  await expect(model).toHaveValue('Long wool coat');
  const fabric = plan.locator('[data-testid="mb-plan-field"][data-field="fabric"]');
  await fabric.click();
  await fabric.pressSequentially('Boiled wool', { delay: 10 });
  await plan.getByTestId('mb-plan-for').selectOption('Lead actress');
  await expect(plan.getByTestId('mb-plan-status')).toHaveAttribute('data-status', 'saved');
  await expect.poll(async () => (await withOwner((sql) => sql<{ made_for: string | null; model: string | null; fabric: string | null }[]>`
    select made_for, model, fabric from reference_board_plans where board_id = ${ids.board}::uuid`))[0]).toEqual({ made_for: 'Lead actress', model: 'Long wool coat', fabric: 'Boiled wool' });

  // Bullets: the details as points, and the remark kept on the planned pin.
  await expect(plan.locator('[data-testid="mb-plan-details"] [data-field="model"]')).toHaveText('model: Long wool coat');
  await expect(plan.locator(`[data-testid="mb-plan-remarks"] [data-pin="${first ?? ''}"]`)).toContainText('Keep this collar, narrower cuff.');

  // The prompt, built from the sheet: the details, Image 1 as numbered on the sheet, and its remark 1A.
  await plan.getByTestId('mb-plan-tab-prompt').click();
  const prompt = plan.getByTestId('mb-plan-prompt');
  await expect(prompt).toHaveValue(/- model: Long wool coat/);
  await expect(prompt).toHaveValue(/Image 1: Collar reference/);
  await expect(prompt).toHaveValue(/1A\. Keep this collar, narrower cuff\./);

  // Kept across a reload.
  await openBoards(page);
  await page.getByTestId('mb-tab-plan').click();
  await expect(plan.locator('[data-testid="mb-plan-field"][data-field="model"]')).toHaveValue('Long wool coat');
  await expect(plan.getByTestId('mb-plan-for')).toHaveValue('Lead actress');

  // Take to Generate images: the prompt goes with it, and one picture is drawn by the FAKE provider and labelled so.
  await plan.getByTestId('mb-plan-tab-prompt').click();
  await plan.getByTestId('mb-plan-to-gen').click();
  const card = page.locator(`[data-testid="mb-gen-card"][data-board="${ids.board}"]`);
  await expect(card.getByTestId('mb-gen-prompt')).toHaveValue(/- model: Long wool coat/);
  await expect(card.getByTestId('mb-gen-image')).toHaveCount(0);
  await card.getByTestId('mb-gen-go').click();
  await expect(card.getByTestId('mb-gen-state')).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
  await expect(card.getByTestId('mb-gen-state')).toHaveText(`Done. Made by ${FAKE_MADE_BY}.`);
  await expect(card.getByTestId('mb-gen-image')).toHaveCount(1);
  await expect(page.getByTestId('mb-gen-count')).toHaveText('1');
  const [drawn] = await withOwner((sql) => sql<{ generation_id: string; model: string }[]>`
    select rg.generation_id, g.model from reference_board_generations rg join image_generations g on g.id = rg.generation_id where rg.board_id = ${ids.board}::uuid`);
  expect(drawn?.model).toBe('fake-image');
  const picture = card.locator(`[data-testid="mb-gen-image"][data-generation="${drawn?.generation_id ?? ''}"]`);
  await expect(picture.getByTestId('mb-gen-madeby')).toHaveText(`Made by ${FAKE_MADE_BY}`);

  // Save to board, once.
  await picture.getByTestId('mb-gen-save').click();
  await expect(picture.getByTestId('mb-gen-saved')).toBeVisible();
  expect((await itemsOf(ids.board)).filter((i) => i.generation_id === drawn?.generation_id)).toHaveLength(1);

  await page.getByTestId('mb-tab-boards').click();
  await page.locator(`[data-testid="mb-board"][data-board="${ids.board}"]`).click();
  const board = page.locator(`[data-testid="mb-board-page"][data-board="${ids.board}"]`);
  await expect(board.getByTestId('mb-pin')).toHaveCount(3);
  await expect(board.getByTestId('mb-pin-generated')).toHaveCount(1);
  await expect(board.getByTestId('mb-pin-made-by')).toHaveText(`Made by ${FAKE_MADE_BY}`);

  // Clear sheet: the planned pin out, and the sheet's fields emptied.
  await page.getByTestId('mb-clear').click();
  await expect.poll(async () => (await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from reference_board_items where board_id = ${ids.board}::uuid and plan_slot is not null`))[0]?.n).toBe(0);
  await expect.poll(async () => (await withOwner((sql) => sql<{ model: string | null; made_for: string | null }[]>`
    select model, made_for from reference_board_plans where board_id = ${ids.board}::uuid`))[0]).toEqual({ model: null, made_for: null });
});
