/**
 * SIR'S 7 DECEMBER PINTEREST MOOD BOARD (0141, 0178): open a board to see every pin, enlarge one, write a remark and
 * push it to the plan; the plan shows it with its remark. Pins are found by identity (data-pin), the remark is typed
 * key by key, and every write is read back from the database.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('a board opens on every pin; a pin enlarged gets a remark and goes to the plan', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('s7-moodboard');
  await useSession(context, org);
  const ids = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into reference_boards (org_id, name, project_label, created_by) values (${org.orgId}, 'Frost palette', 'Winter Letters', ${org.userId}::uuid) returning id`;
    const pins: string[] = [];
    for (const [i, caption] of ['Collar reference', 'Lining blue'].entries()) {
      const sha = `${org.orgId.replace(/-/g, '')}${i}`.padEnd(64, 'b').slice(0, 64);
      const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}, 'picture', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, 10, 'image/png', ${`pin${i}.png`}, ${org.userId}::uuid) returning id`;
      const [p] = await sql<{ id: string }[]>`insert into reference_board_items (org_id, board_id, kind, file_id, caption, category, points, brightness, contrast, saturation, grayscale, created_by)
        values (${org.orgId}, ${b?.id ?? ''}::uuid, 'image', ${f?.id ?? ''}::uuid, ${caption}, 'costume', '[]'::jsonb, 100, 100, 100, false, ${org.userId}::uuid) returning id`;
      pins.push(p?.id ?? '');
    }
    return { board: b?.id ?? '', pins };
  });
  const [first, second] = ids.pins;

  await page.goto('/designer/moodboards');
  await pageReady(page);
  const card = page.locator(`[data-testid="mb-board"][data-board="${ids.board}"]`);
  await expect(card).toContainText('2 pins · Winter Letters');
  await card.click();
  const board = page.locator(`[data-testid="mb-board-page"][data-board="${ids.board}"]`);
  await expect(board.getByTestId('mb-pin')).toHaveCount(2);

  // Enlarged, with Next to the other pin and back.
  await board.locator(`[data-testid="mb-pin"][data-pin="${first ?? ''}"]`).getByTestId('mb-enlarge').click();
  const lightbox = page.getByTestId('mb-lightbox');
  await expect(lightbox).toHaveAttribute('data-pin', first ?? '');
  await expect(lightbox.getByTestId('mb-lightbox-pos')).toHaveText('Frost palette · pin 1 of 2');
  await lightbox.getByTestId('mb-next').click();
  await expect(lightbox).toHaveAttribute('data-pin', second ?? '');
  await lightbox.getByTestId('mb-next').click();
  await expect(lightbox).toHaveAttribute('data-pin', first ?? '');

  // A remark typed key by key, then pushed to the plan.
  await lightbox.getByTestId('mb-remark').pressSequentially('Keep this collar, narrower cuff.', { delay: 10 });
  await lightbox.getByTestId('mb-push').click();
  await expect(lightbox.getByTestId('mb-push')).toContainText('Update in plan');
  const [row] = await withOwner((sql) => sql<{ remark: string | null; plan_slot: number | null }[]>`
    select remark, plan_slot from reference_board_items where id = ${first ?? ''}::uuid`);
  expect(row).toEqual({ remark: 'Keep this collar, narrower cuff.', plan_slot: 1 });
  await page.keyboard.press('Escape');
  await expect(board.locator(`[data-testid="mb-pin"][data-pin="${first ?? ''}"]`).getByTestId('mb-in-plan')).toBeVisible();
  await expect(board.getByTestId('mb-board-count')).toHaveText('2 pins · 1 in your plan');

  // Plan your mood board: the pin and its remark.
  await page.getByTestId('mb-tab-plan').click();
  const plan = page.locator(`[data-testid="mb-plan"][data-board="${ids.board}"]`);
  await expect(plan.getByTestId('mb-plan-count')).toHaveText('1/4 picked');
  await expect(plan.locator(`[data-testid="mb-plan-remarks"] [data-pin="${first ?? ''}"]`)).toContainText('Keep this collar, narrower cuff.');

  // Clear sheet takes the plan's pins out, and the database agrees.
  await page.getByTestId('mb-clear').click();
  await expect(plan.getByTestId('mb-plan-count')).toHaveText('0/4 picked');
  expect((await withOwner((sql) => sql<{ n: number }[]>`select count(*)::int as n from reference_board_items where board_id = ${ids.board}::uuid and plan_slot is not null`))[0]?.n).toBe(0);
});
