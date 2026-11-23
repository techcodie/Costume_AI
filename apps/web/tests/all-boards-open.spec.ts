/**
 * ALL BOARDS: EACH BOARD'S CARD OPENS THAT BOARD (preview36 8393–8432).
 *
 * The design's every `.pin-board` is a click target. The app's card was a
 * list item with no link, so the only way from "every board" to one board was
 * to go to Mood board and find it again.
 *
 * Two boards, in two productions, because the card's link is the board's own
 * address and the two land differently: a board of the session's production
 * opens on Mood board (`data-open="true"` on that board, by id), and a board
 * of another production lands on Mood board's "in another production" panel,
 * naming that production by id. Everything is matched by id, never by a
 * card's position or a board's name.
 */
import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

test('a board card opens its own board, here or in its own production', async ({ page, context }) => {
  const org = await seedOrg('boards-open');
  await useSession(context, org);
  const ids = await withSql(async (sql) => {
    const [p2] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Second Feature') returning id`;
    const [vesna] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
    const [dragutin] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${p2?.id ?? ''}, 'DRAGUTIN', 'Dragutin') returning id`;
    const [here] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, 'character', ${vesna?.id ?? ''}, 'Harbour coats', ${org.userId}::uuid) returning id`;
    const [there] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${p2?.id ?? ''}, 'character', ${dragutin?.id ?? ''}, 'Winter wool', ${org.userId}::uuid) returning id`;
    return { here: here?.id ?? '', there: there?.id ?? '', otherProject: p2?.id ?? '' };
  });

  await page.goto('/designer/moodboards');
  await expect(page.getByTestId('designer-moodboard')).toHaveCount(2);
  for (const id of [ids.here, ids.there]) {
    await expect(page.getByTestId(`designer-moodboard-open-${id}`)).toHaveAttribute('href', `/moodboards?board=${id}`);
  }

  // This production's board opens on Mood board, that board and no other.
  await page.getByTestId(`designer-moodboard-open-${ids.here}`).click();
  await expect(page).toHaveURL(new RegExp(`/moodboards\\?board=${ids.here}$`));
  await expect(page.locator(`[data-testid="moodboards-board"][data-board="${ids.here}"]`)).toHaveAttribute('data-open', 'true');
  await expect(page.locator('[data-testid="moodboards-board"][data-open="true"]')).toHaveCount(1);

  // Another production's board lands on the way to it, naming that production.
  await page.goto('/designer/moodboards');
  await page.getByTestId(`designer-moodboard-open-${ids.there}`).click();
  await expect(page).toHaveURL(new RegExp(`/moodboards\\?board=${ids.there}$`));
  await expect(page.getByTestId('record-elsewhere')).toHaveAttribute('data-project', ids.otherProject);
});
