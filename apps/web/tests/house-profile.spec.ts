/**
 * A PRODUCTION HOUSE'S PROFILE — the teacher's design (2 December 2026),
 * components/hb/HouseProfile.tsx, replacing preview36's (layer 20).
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the directory's card opens the house by id;
 *   - his Edit profile saves the house's own columns (the city — changed in the
 *     database, not only on screen) and its profile (description, contact,
 *     website, categories) for the team: a second browser context reads them;
 *   - his Projects tab lists its productions by id, each opening its budget,
 *     and a production with no script has no scenes to count ("—", never 0);
 *   - People keeps what the profile showed before his design: the director
 *     from the production's column, the producer and costume team the setup
 *     keeps.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, seedWarnedScript, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

test('a house’s profile: its place and description, its productions, the people they keep', async ({ page, context, browser }) => {
  const org = await seedOrg('house-prof');
  await useSession(context, org);
  const { scriptId } = await seedWarnedScript(org);
  const { house, second } = await withOwner(async (sql) => {
    const [h] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by, city, founded_year)
      values (${org.orgId}, 'Harbourside Pictures', ${org.userId}::uuid, 'Kochi', 2011) returning id`;
    const houseId = h?.id ?? '';
    await sql`update projects set production_house_id = ${houseId}::uuid, director = 'A. Rao' where id = ${org.projectId}::uuid`;
    const [p] = await sql<{ id: string }[]>`
      insert into projects (org_id, title, production_house_id, created_at)
      values (${org.orgId}, 'Second Light', ${houseId}::uuid, now() + interval '1 minute') returning id`;
    // In a scene of the current reading, as a parse would leave her: a character no current scene names is one only
    // an earlier reading printed, and the house's count leaves such a row out (apps/api/src/cast/in-script.ts).
    const [vesna] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 1, 1) returning id`;
    const [scene] = await sql<{ id: string }[]>`select id from scenes where script_id = ${scriptId}::uuid order by id limit 1`;
    if (vesna === undefined || scene === undefined) throw new Error('the seeded script must have a scene to put Vesna in');
    await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
              values (${org.orgId}::uuid, ${scene.id}::uuid, ${vesna.id}::uuid, 'VESNA', true, true, 1)`;
    return { house: houseId, second: p?.id ?? '' };
  });

  await page.goto('/houses');
  await pageReady(page);
  await page.locator(`[data-testid="hb-house-card"][data-house="${house}"]`).getByTestId('hb-house-profile').click();
  await expect(page).toHaveURL(new RegExp(`/houses/${house}$`));
  const profile = page.locator(`[data-testid="hb-house-profile"][data-house="${house}"]`);
  await expect(profile).toHaveAttribute('data-state', 'ready');
  await expect(profile).toContainText('Kochi · est. 2011 · Active');
  await expect(profile).toContainText('No description yet.');

  await page.getByTestId('hb-house-edit').click();
  const form = page.getByTestId('hb-house-form');
  await form.getByTestId('hb-f-city').fill('');
  await form.getByTestId('hb-f-city').pressSequentially('Fort Kochi');
  await form.getByTestId('hb-f-about').pressSequentially('Coastal dramas, shot on location.');
  await form.getByTestId('hb-f-person').pressSequentially('Leela Menon');
  await form.getByTestId('hb-f-web').pressSequentially('harbourside.example');
  await form.locator('[data-testid="hb-f-category"][data-category="Series / OTT"]').click();
  await form.getByTestId('hb-f-save').click();
  await expect(page.getByTestId('hb-toast')).toHaveText('Profile saved');
  await expect(profile).toContainText('Fort Kochi · est. 2011');
  // The city is the house's column: changed in the database, not only on screen.
  const rows = await withOwner((sql) => sql<{ city: string }[]>`select city from production_houses where id = ${house}::uuid`);
  expect(rows).toEqual([{ city: 'Fort Kochi' }]);

  // Saved for the team: a second browser context, with nothing in its own storage, reads it.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const elsewhere = await other.newPage();
    await elsewhere.goto(`/houses/${house}`);
    const theirs = elsewhere.locator(`[data-testid="hb-house-profile"][data-house="${house}"]`);
    await expect(theirs).toContainText('Coastal dramas, shot on location.');
    await expect(theirs).toContainText('Series / OTT');
    await expect(theirs).toContainText('https://harbourside.example');
    await expect(theirs).toContainText('Leela Menon');
  } finally {
    await other.close();
  }

  await page.getByTestId('hb-profile-tab-projects').click();
  await expect(page).toHaveURL(/\?tab=projects$/);
  const table = page.getByTestId('hb-house-projects-table');
  await expect(table.locator('tr[data-project]')).toHaveCount(2);
  // Second Light has no script: no scenes to count, which is "—", never 0. Its roster is empty: 0 characters.
  const secondRow = table.locator(`tr[data-project="${second}"]`);
  await expect(secondRow.locator('td.hb-r').first()).toHaveText('—');
  await expect(secondRow.locator('a')).toHaveAttribute('href', `/budget?project=${second}`);
  await expect(table.locator(`tr[data-project="${org.projectId}"] td.hb-r`).nth(1)).toHaveText('1');

  await page.goto(`/houses/${house}?tab=people`);
  await seedRecord(page, org.projectId, 'details', { producer: 'Meera Iyer' });
  await seedRecord(page, org.projectId, 'team', [keptMember('m-lead', 'Asha Rao', '', 'Costume designer')]);
  await page.reload();
  await expect(page.locator('[data-testid="house-person"][data-role="director"]')).toContainText('A. Rao');
  await expect(page.locator('[data-testid="house-person"][data-role="producer"]')).toContainText('Meera Iyer');
  await expect(page.locator('[data-testid="house-costume-member"][data-member="m-lead"]')).toContainText('Asha Rao');
  await expect(page.getByTestId('hb-house-profile')).toContainText('Leela Menon');
});

test('a house that is not in this organisation is "not found"', async ({ page, context }) => {
  const org = await seedOrg('house-missing');
  await useSession(context, org);
  await page.goto('/houses/11111111-1111-4111-8111-111111111111');
  await expect(page.getByTestId('house-not-found')).toBeVisible();
});
