/**
 * A pasted Pinterest link is NOT turned into a stored picture. Pinterest's rules for apps forbid keeping what is read
 * from it (apps/api/src/moodboards/pinterest-policy.ts quotes them), so the studio says it does not copy pins, a board
 * offers no link box, and a link sent anyway is refused through the real web route with nothing stored.
 *
 * Until 14 Dec 2026 this file tested the import that fetched a pin's picture and copied it into the studio's storage.
 * Every test runs in a fresh org; the board is seeded directly (moodboards.spec.ts covers creating one).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { boardsNow, seedBoard, withOwner } from './moodboard-helpers';

async function filesOf(org: Seeded): Promise<number> {
  const [r] = await withOwner((sql) => sql<{ n: number }[]>`select count(*)::int as n from org_files where org_id = ${org.orgId}::uuid`);
  return r?.n ?? -1;
}

test.describe('Pinterest links are not copied', () => {
  test('the studio says it does not copy pins, and a board offers no link box', async ({ page, context }) => {
    const org = await seedOrg('pinterest-no-box');
    await seedBoard(org, 'Pinterest board');
    await useSession(context, org);
    const said = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/moodboards/capabilities');
    await page.goto('/moodboards');
    const capabilities = await (await said).json() as { linkFetch?: unknown };
    expect(capabilities.linkFetch).toBe(false);
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    const board = page.locator('[data-testid="moodboards-board"][data-board-name="Pinterest board"]');
    await expect(board).toBeVisible();
    await expect(board.getByTestId('moodboards-pinterest-input')).toHaveCount(0);
  });

  const SENT = [
    ['a pin link', 'Check out this Pin https://in.pinterest.com/pin/striped--4242/sent/?invite_code=abc'],
    ['a pin.it short link', 'https://pin.it/4242abc'],
    ['a picture address on Pinterest', 'https://i.pinimg.com/736x/fake/4242.png'],
  ] as const;
  for (const [what, text] of SENT) {
    test(`${what} sent anyway is refused, and nothing is stored`, async ({ page, context }) => {
      const org = await seedOrg('pinterest-refused');
      const boardId = await seedBoard(org, 'Refusing board');
      await useSession(context, org);
      const filesBefore = await filesOf(org);
      expect(filesBefore).toBeGreaterThanOrEqual(0);

      const r = await page.request.post(`/api/moodboards/${boardId}/images/from-link`, { data: { text, confirmRights: true } });
      expect(r.status()).toBe(410);
      expect(await r.json()).toMatchObject({ error: 'pinterest_not_copied' });

      const board = (await boardsNow(page)).find((b) => b.id === boardId);
      expect(board?.id).toBe(boardId);
      expect(board?.images).toEqual([]);
      expect(await filesOf(org)).toBe(filesBefore);
    });
  }
});
