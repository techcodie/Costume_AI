/**
 * SIR'S PINTEREST MOOD BOARD (0193), end to end. Since 14 Dec 2026 (0227, sir's decision) nothing is asked of
 * Pinterest: a board's team pastes the link of a public pin, board or profile and Pinterest's own embed shows it. The
 * embed's script is Pinterest's, so it is answered here by a stub (pinitStub) and the browser never reaches Pinterest;
 * what is asserted is ours: the link kept, the frame it is drawn in, and that not one file was copied.
 *
 * The image service is the FAKE provider (IMAGE_PROVIDER=fake). Every board, pin and picture is found by identity
 * (data-board, data-link, data-generation), every count is the whole sentence the screen prints, and every write is
 * read back from the database.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { pinitStub } from './pinterest-stub';
import { withOwner } from './moodboard-helpers';

const FAKE_MADE_BY = 'the FAKE image provider (no model ran)';

async function openBoards(page: Page, query = ''): Promise<void> {
  await page.goto(`/designer/moodboards${query}`);
  await pageReady(page);
  await expect(page.getByTestId('mb-page')).toBeVisible();
}

async function itemsOf(boardId: string): Promise<{ pinterest_pin_id: string | null; pin_url: string | null; file_id: string | null; generation_id: string | null }[]> {
  return withOwner((sql) => sql<{ pinterest_pin_id: string | null; pin_url: string | null; file_id: string | null; generation_id: string | null }[]>`
    select pinterest_pin_id, pin_url, file_id, generation_id from reference_board_items where board_id = ${boardId}::uuid order by pinterest_pin_id`);
}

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

test('a board shows a pasted Pinterest board in Pinterest\'s own frame: the link kept, nothing copied, removed again', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('pinterest-board-embed');
  const boardId = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into reference_boards (org_id, name, created_by) values (${org.orgId}, 'Long capes', ${org.userId}::uuid) returning id`;
    return b?.id ?? '';
  });
  await useSession(context, org);
  await pinitStub(context);
  const filesBefore = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from org_files where org_id = ${org.orgId}::uuid`)[0]?.n ?? -1);
  expect(filesBefore).toBeGreaterThanOrEqual(0);

  await openBoards(page, `?board=${boardId}`);
  const board = page.locator(`[data-testid="mb-board-page"][data-board="${boardId}"]`);
  const links = board.getByTestId('pinterest-links');
  await expect(links.getByTestId('pinterest-links-empty')).toHaveText('No Pinterest links here yet.');

  // A short link that leads to no pin (the stand-in shortener sends an unknown code to the home page) is refused with
  // the way round it.
  const input = links.getByTestId('pinterest-link-input');
  await input.fill('https://pin.it/4242abc');
  await links.getByTestId('pinterest-link-add').click();
  await expect(links.getByTestId('pinterest-link-error')).toContainText('pin.it');

  // A board link from a country site, with tracking on it, is kept as its one canonical address.
  await input.fill('https://in.pinterest.com/costume_maker/long-capes/?invite_code=abc');
  await links.getByTestId('pinterest-link-add').click();
  const link = links.getByTestId('pinterest-link');
  await expect(link).toHaveCount(1);
  const [kept] = await withOwner((sql) => sql<{ id: string; kind: string; url: string; reference_board_id: string | null }[]>`
    select id, kind, url, reference_board_id from pinterest_links where org_id = ${org.orgId}::uuid`);
  expect(kept).toMatchObject({ kind: 'board', url: 'https://www.pinterest.com/costume_maker/long-capes/', reference_board_id: boardId });
  const shown = links.locator(`[data-testid="pinterest-link"][data-link="${kept?.id ?? ''}"]`);
  await expect(shown.getByRole('link', { name: 'Open on Pinterest' })).toHaveAttribute('href', 'https://www.pinterest.com/costume_maker/long-capes/');

  // Pinterest draws it in a frame of its own: scripts and pop-ups, never this page's origin.
  const frame = shown.getByTestId('pinterest-embed-frame');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
  await expect(shown.frameLocator('[data-testid="pinterest-embed-frame"]').getByTestId('pinit-stub'))
    .toHaveAttribute('data-url', 'https://www.pinterest.com/costume_maker/long-capes/');
  expect(await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from org_files where org_id = ${org.orgId}::uuid`)[0]?.n ?? -1)).toBe(filesBefore);

  // The same link twice is said, not kept twice; then it is removed.
  await input.fill('https://www.pinterest.com/costume_maker/long-capes/');
  await links.getByTestId('pinterest-link-add').click();
  await expect(links.getByTestId('pinterest-link-error')).toHaveText('That Pinterest link is already here.');
  await shown.getByTestId('pinterest-link-remove').click();
  await expect(links.getByTestId('pinterest-links-empty')).toBeVisible();
  expect(await withOwner((sql) => sql`select id from pinterest_links where org_id = ${org.orgId}::uuid`)).toHaveLength(0);

  // A pin.it link, as Pinterest's phone app copies it with words round it, is followed to its pin and kept as that pin.
  await input.fill('Check out this Pin on Pinterest https://pin.it/P4242');
  await links.getByTestId('pinterest-link-add').click();
  await expect(link).toHaveCount(1);
  const [followed] = await withOwner((sql) => sql<{ id: string; kind: string; url: string }[]>`
    select id, kind, url from pinterest_links where org_id = ${org.orgId}::uuid`);
  expect(followed).toMatchObject({ kind: 'pin', url: 'https://www.pinterest.com/pin/4242/' });
  await expect(links.locator(`[data-testid="pinterest-link"][data-link="${followed?.id ?? ''}"]`)
    .frameLocator('[data-testid="pinterest-embed-frame"]').getByTestId('pinit-stub'))
    .toHaveAttribute('data-url', 'https://www.pinterest.com/pin/4242/');
});
