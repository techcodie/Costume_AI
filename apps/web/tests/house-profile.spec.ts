/**
 * preview36 PHASE 6: A PRODUCTION HOUSE'S PROFILE (layer 20 `houseProfile`).
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the directory's card opens the house by id;
 *   - the city is the house's own column — changed here, it is changed in the
 *     database, not only on screen — while the description, contact, website
 *     and formats are saved for the team: a second browser context reads them;
 *   - its productions are listed by id, and "+ New project" opens the setup
 *     with this house already chosen;
 *   - People names the director from the production's column and the producer
 *     and costume team the setup keeps;
 *   - a production with no script is not counted as an unread one.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, seedWarnedScript, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

test('a house’s profile: its place and description, its productions, the people they keep, and its stats', async ({ page, context, browser }) => {
  const org = await seedOrg('house-prof');
  await useSession(context, org);
  await seedWarnedScript(org);
  const { house, second } = await withOwner(async (sql) => {
    const [h] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by, city, founded_year)
      values (${org.orgId}, 'Harbourside Pictures', ${org.userId}::uuid, 'Kochi', 2011) returning id`;
    const houseId = h?.id ?? '';
    await sql`update projects set production_house_id = ${houseId}::uuid, director = 'A. Rao' where id = ${org.projectId}::uuid`;
    const [p] = await sql<{ id: string }[]>`
      insert into projects (org_id, title, production_house_id, created_at)
      values (${org.orgId}, 'Second Light', ${houseId}::uuid, now() + interval '1 minute') returning id`;
    await sql`insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
              values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 1, 1)`;
    return { house: houseId, second: p?.id ?? '' };
  });

  await page.goto('/houses');
  await page.locator(`[data-testid="house-card"][data-house="${house}"]`).getByTestId('house-card-profile').click();
  await expect(page).toHaveURL(new RegExp(`/houses/${house}$`));
  await expect(page.getByTestId('house-profile')).toHaveAttribute('data-house', house);
  await expect(page.getByTestId('house-about-city')).toHaveText('Kochi');
  await expect(page.getByTestId('house-about-text')).toHaveText('No description yet.');

  await page.getByTestId('house-edit-open').click();
  const city = page.getByTestId('house-edit-city');
  await city.fill('');
  await city.pressSequentially('Fort Kochi');
  await page.getByTestId('house-edit-about').pressSequentially('Coastal dramas, shot on location.');
  await page.getByTestId('house-edit-contact').pressSequentially('Leela Menon');
  await page.getByTestId('house-edit-website').pressSequentially('harbourside.example');
  await page.locator('[data-testid="house-edit-format"][data-format="Series"]').check();
  await page.getByTestId('house-edit-save').click();
  await expect(page.getByTestId('house-about-city')).toHaveText('Fort Kochi');
  // The city is the house's column: changed in the database, not only on screen.
  const rows = await withOwner((sql) => sql<{ city: string }[]>`select city from production_houses where id = ${house}::uuid`);
  expect(rows).toEqual([{ city: 'Fort Kochi' }]);

  await page.reload();
  await expect(page.getByTestId('house-about-text')).toHaveText('Coastal dramas, shot on location.');
  await expect(page.getByTestId('house-about-formats')).toHaveText('Series');
  await expect(page.getByTestId('house-website')).toHaveAttribute('href', 'https://harbourside.example/');
  // Saved for the team (Update 5, Prompt 5): a second browser context, with nothing in its own storage, reads it.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const elsewhere = await other.newPage();
    await elsewhere.goto(`/houses/${house}`);
    await expect(elsewhere.getByTestId('house-about-text')).toHaveText('Coastal dramas, shot on location.');
  } finally {
    await other.close();
  }

  await page.getByTestId('house-tab-projects').click();
  await expect(page.getByTestId('house-project')).toHaveCount(2);
  await expect(page.locator(`[data-testid="house-project"][data-project="${second}"]`)).toHaveAttribute('href', `/projects/${second}`);
  await expect(page.getByTestId('house-tab-projects-count')).toHaveText('2');
  await page.getByTestId('house-project-new').click();
  await expect(page).toHaveURL(new RegExp(`/projects/new\\?house=${house}$`));
  await expect(page.getByTestId('setup-house')).toHaveValue(house);

  await page.goto(`/houses/${house}?tab=people`);
  await seedRecord(page, org.projectId, 'details', { producer: 'Meera Iyer' });
  await seedRecord(page, org.projectId, 'team', [keptMember('m-lead', 'Asha Rao', '', 'Costume designer')]);
  await page.reload();
  await expect(page.locator('[data-testid="house-person"][data-role="director"]')).toContainText('A. Rao');
  await expect(page.locator('[data-testid="house-person"][data-role="producer"]')).toContainText('Meera Iyer');
  await expect(page.locator('[data-testid="house-costume-member"][data-member="m-lead"]')).toContainText('Asha Rao');

  await page.goto(`/houses/${house}?tab=stats`);
  await expect(page.getByTestId('house-stats-productions')).toHaveText('2');
  await expect(page.getByTestId('house-stats-characters')).toHaveText('1');
  // Second Light has no script: it has no scenes to count, which is not the same as unread.
  await expect(page.getByTestId('house-stats-scenes')).toHaveText('2');
  await expect(page.locator(`[data-testid="house-stats-row"][data-project="${second}"]`)).toContainText('No script read yet');
});

test('a house that is not in this organisation is "not found"', async ({ page, context }) => {
  const org = await seedOrg('house-missing');
  await useSession(context, org);
  await page.goto('/houses/11111111-1111-4111-8111-111111111111');
  await expect(page.getByTestId('house-not-found')).toBeVisible();
});
