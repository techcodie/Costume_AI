/**
 * Paste a Pinterest link, get the picture — through the real API, which
 * fetches from tests/fake-sources.mts via MOODBOARD_FETCH_TEST_ORIGIN. Nothing
 * here reaches Pinterest, and nothing intercepts a request.
 *
 * Every test runs in a fresh org. The board is seeded directly: creating one is
 * covered by moodboards.spec.ts and is not what is under test here.
 */
import postgres from 'postgres';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const NO_IMAGE_PIN = '9000000002';

async function seedBoard(org: Seeded, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, 'character', ${character?.id ?? ''}::uuid, ${name}, ${org.userId}::uuid)
      returning id`;
    return board?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function open(page: Page, boardName: string): Promise<Locator> {
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  const board = page.locator(`[data-testid="moodboards-board"][data-board-name="${boardName}"]`);
  await expect(board.getByTestId('moodboards-pinterest-input')).toBeVisible();
  return board;
}

async function confirmRights(board: Locator): Promise<void> {
  await board.getByTestId('moodboards-pinterest-rights-checkbox').check();
}

test.describe('Pinterest link import', () => {
  test('a pasted pin link arrives as a card with both badges, survives a reload, and links to the canonical pin', async ({ page, context }) => {
    const org = await seedOrg('pinterest-paste');
    await seedBoard(org, 'Pinterest board');
    await useSession(context, org);
    const board = await open(page, 'Pinterest board');
    await confirmRights(board);

    const input = board.getByTestId('moodboards-pinterest-input');
    await input.fill('Check out this Pin https://in.pinterest.com/pin/striped--4242/sent/?invite_code=abc');
    await board.getByTestId('moodboards-pinterest-import').click();

    const card = board.getByTestId('moodboards-image');
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute('data-source-kind', 'pinterest_link');
    await expect(card.getByTestId('moodboards-badge-pinterest')).toHaveText('Pinterest');
    await expect(card.getByTestId('moodboards-badge-internal')).toHaveText('Internal reference');
    await expect(card).toHaveAccessibleName(/Pinterest, Internal reference/);
    await expect(card).toBeFocused();
    await expect(input).toHaveValue('');

    await page.reload();
    const reloaded = await open(page, 'Pinterest board');
    const again = reloaded.getByTestId('moodboards-image');
    await expect(again).toHaveCount(1);
    await again.click();
    const link = page.getByTestId('moodboards-detail-source-link');
    await expect(link).toHaveAttribute('href', 'https://www.pinterest.com/pin/4242/');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(page.getByTestId('moodboards-detail-source-title')).toHaveText('Fake pin 4242 & its collar');
    await expect(page.getByTestId('moodboards-detail-source-author')).toHaveText('By Fake Creator 4242');
  });

  test('a pin.it short link arrives through the two-hop redirect', async ({ page, context }) => {
    const org = await seedOrg('pinterest-short');
    await seedBoard(org, 'Short board');
    await useSession(context, org);
    const board = await open(page, 'Short board');
    await confirmRights(board);
    await board.getByTestId('moodboards-pinterest-input').fill('https://pin.it/P5151');
    await board.getByTestId('moodboards-pinterest-import').click();
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();
    await expect(page.getByTestId('moodboards-detail-source-link')).toHaveAttribute('href', 'https://www.pinterest.com/pin/5151/');
  });

  test('with the rights box unticked, Import stays disabled', async ({ page, context }) => {
    const org = await seedOrg('pinterest-rights');
    await seedBoard(org, 'Rights board');
    await useSession(context, org);
    const board = await open(page, 'Rights board');
    await board.getByTestId('moodboards-pinterest-input').fill('https://www.pinterest.com/pin/77/');
    await expect(board.getByTestId('moodboards-pinterest-import')).toBeDisabled();
    await confirmRights(board);
    await expect(board.getByTestId('moodboards-pinterest-import')).toBeEnabled();
  });

  test('a non-Pinterest link keeps its text and says how to copy a pin link; a board link gets its own message', async ({ page, context }) => {
    const org = await seedOrg('pinterest-refusals');
    await seedBoard(org, 'Refusals board');
    await useSession(context, org);
    const board = await open(page, 'Refusals board');
    await confirmRights(board);

    const input = board.getByTestId('moodboards-pinterest-input');
    await input.fill('https://www.example.com/some/photo.jpg');
    await board.getByTestId('moodboards-pinterest-import').click();
    const error = board.getByTestId('moodboards-pinterest-error');
    await expect(error).toHaveAttribute('data-code', 'not_a_pinterest_link');
    await expect(error).toContainText("That doesn't look like a Pinterest pin or image link.");
    await expect(input).toHaveValue('https://www.example.com/some/photo.jpg');

    await input.fill('https://www.pinterest.com/somebody/costume-ideas/');
    await board.getByTestId('moodboards-pinterest-import').click();
    await expect(error).toHaveAttribute('data-code', 'board_link_not_supported');
    await expect(error).toContainText("That's a link to a whole board.");
    await expect(board.getByTestId('moodboards-image')).toHaveCount(0);
  });

  test('a pin page with no picture says so and offers an upload', async ({ page, context }) => {
    const org = await seedOrg('pinterest-noimage');
    await seedBoard(org, 'No image board');
    await useSession(context, org);
    const board = await open(page, 'No image board');
    await confirmRights(board);
    await board.getByTestId('moodboards-pinterest-input').fill(`https://www.pinterest.com/pin/${NO_IMAGE_PIN}/`);
    await board.getByTestId('moodboards-pinterest-import').click();
    const error = board.getByTestId('moodboards-pinterest-error');
    await expect(error).toHaveAttribute('data-code', 'no_image_found');
    await expect(error).toContainText("Pinterest's page didn't include the picture.");
    await expect(board.getByTestId('moodboards-pinterest-upload-instead')).toBeVisible();
    await expect(board.getByTestId('moodboards-image')).toHaveCount(0);
  });

  test('the same link twice says "Already on this board" and the board still has one card', async ({ page, context }) => {
    const org = await seedOrg('pinterest-duplicate');
    await seedBoard(org, 'Duplicate board');
    await useSession(context, org);
    const board = await open(page, 'Duplicate board');
    await confirmRights(board);
    const input = board.getByTestId('moodboards-pinterest-input');
    await input.fill('https://www.pinterest.com/pin/8080/');
    await board.getByTestId('moodboards-pinterest-import').click();
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await input.fill('https://pinterest.co.uk/pin/8080/');
    await board.getByTestId('moodboards-pinterest-import').click();
    await expect(board.getByTestId('moodboards-pinterest-status')).toHaveText('Already on this board');
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(board.getByTestId('moodboards-image')).toBeFocused();
  });

  test('a link dropped on a board goes into its box and imports', async ({ page, context }) => {
    const org = await seedOrg('pinterest-drop');
    await seedBoard(org, 'Drop board');
    await useSession(context, org);
    const board = await open(page, 'Drop board');
    await confirmRights(board);
    const dataTransfer = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.setData('text/uri-list', 'https://www.pinterest.com/pin/6060/');
      return dt;
    });
    await board.dispatchEvent('dragover', { dataTransfer });
    await board.dispatchEvent('drop', { dataTransfer });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(board.getByTestId('moodboards-image')).toHaveAttribute('data-source-kind', 'pinterest_link');
  });
});
