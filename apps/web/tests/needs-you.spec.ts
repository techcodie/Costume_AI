/**
 * ══ NEEDS YOU, ON HOME AND IN THE BELL (Update 5, Prompt 15d; D55) ══
 *
 *   - a fresh studio with nothing waiting says "Nothing is waiting for you." —
 *     and only because every source answered;
 *   - a character with no measurements is listed, with where it is, and its
 *     chip opens the character;
 *   - the bell's panel carries the shorter list.
 *
 * Items are addressed by `data-item` (the record's identity), never by text.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

test('Home says nothing is waiting, then lists the unmeasured character and opens it', async ({ page, context }) => {
  const org = await seedOrg('needs-home');
  await useSession(context, org);
  await page.goto('/home');
  await expect(page.getByTestId('needs-you')).toHaveAttribute('data-state', 'nothing');
  await expect(page.getByTestId('needs-nothing')).toHaveText('Nothing is waiting for you.');

  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let character = '';
  try {
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await page.reload();
  const source = page.getByTestId('needs-you').locator('[data-source="unmeasured"]');
  await expect(source).toHaveAttribute('data-state', 'ok');
  await expect(source.getByTestId('needs-count')).toHaveText('1');
  const item = source.locator(`[data-item="${character}"]`);
  await expect(item.locator('.needs__where')).toHaveText('needs-home Feature');
  await item.getByTestId('needs-chip').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));

  // The bell carries the shorter list.
  await page.getByTestId('bell-button').click();
  await expect(page.getByTestId('needs-you-short').locator(`[data-item="${character}"]`)).toBeVisible();
});
