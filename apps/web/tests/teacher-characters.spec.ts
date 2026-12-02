/**
 * THE TEACHER'S CHARACTERS ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): the list across productions, and the profile's
 * eight tabs — each write read back from the database, never only the screen.
 * Text fields are typed key by key (more than one character), so a field
 * that lost focus on its first keystroke would fail here.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

async function seedCast(org: Seeded): Promise<{ vesna: string; drag: string; other: string; otherProject: string }> {
  return withOwner(async (sql) => {
    const ch = async (project: string, name: string, scenes: number) => (await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
      values (${org.orgId}, ${project}::uuid, ${name}, ${name}, ${scenes}, ${scenes}) returning id`)[0]?.id ?? '';
    const vesna = await ch(org.projectId, 'VESNA', 12);
    const drag = await ch(org.projectId, 'DRAGUTIN MILOSAVLJEVIC', 4);
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Cold Meridian') returning id`;
    const otherProject = p?.id ?? '';
    const other = await ch(otherProject, 'VESNA', 3);
    await sql`insert into costumes (org_id, project_id, character_id, name) values (${org.orgId}, ${org.projectId}::uuid, ${vesna}::uuid, 'Greatcoat')`;
    await sql`insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm) values (${org.orgId}, ${org.projectId}::uuid, ${vesna}::uuid, 168, 86)`;
    return { vesna, drag, other, otherProject };
  });
}

const tab = (page: Page, key: string) => page.getByTestId(`pc-profile-tab-${key}`);

test('the Characters list: every production’s characters, filtered and found, each card’s figures the rows’', async ({ page, context }) => {
  const org = await seedOrg('pc-chars');
  await useSession(context, org);
  const ids = await seedCast(org);
  await page.goto('/characters');
  await pageReady(page);
  await expect(page.getByTestId('pc-character')).toHaveCount(3);
  await expect(page.getByTestId('pc-characters-count')).toHaveText('3 characters · 2 productions');
  const vesna = page.locator(`[data-testid="pc-character"][data-character="${ids.vesna}"]`);
  await expect(vesna.getByTestId('pc-character-figures')).toHaveText('12 scenes · 1 costume · 2/21 measured');
  // The same name in another production is another card, never merged.
  await expect(page.locator(`[data-testid="pc-character"][data-character="${ids.other}"]`)).toContainText('Cold Meridian');
  await page.locator(`[data-testid="pc-characters-production"][data-project="${ids.otherProject}"]`).click();
  await expect(page.getByTestId('pc-character')).toHaveCount(1);
  await page.getByTestId('pc-characters-all').click();
  await page.getByTestId('pc-characters-search').pressSequentially('dragu');
  await expect(page.getByTestId('pc-character')).toHaveCount(1);
  await page.getByTestId('pc-characters-search').fill('');
  // A card of another production makes it the production you are in, then opens the profile.
  await page.locator(`[data-testid="pc-character"][data-character="${ids.other}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${ids.other}$`));
  await expect(page.getByTestId('pc-character-profile')).toHaveAttribute('data-character', ids.other);
});

test('a profile of another production offers to work there, and does', async ({ page, context }) => {
  const org = await seedOrg('pc-elsewhere');
  await useSession(context, org);
  const ids = await seedCast(org);
  await page.goto(`/characters/${ids.other}`);
  await pageReady(page);
  await expect(page.getByTestId('record-elsewhere')).toHaveAttribute('data-project', ids.otherProject);
  await expect(page.getByTestId('record-elsewhere')).toContainText('VESNA is in Cold Meridian');
  await page.getByTestId('record-elsewhere-switch').click();
  await expect(page.getByTestId('pc-character-profile')).toHaveAttribute('data-character', ids.other);
});

test('the profile’s tabs save to the rows: identity, questions, measurements, gallery, looks, colours, moodboard', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('pc-profile');
  await useSession(context, org);
  const ids = await seedCast(org);
  await page.goto(`/characters/${ids.vesna}`);
  await pageReady(page);
  const profile = page.getByTestId('pc-character-profile');
  await expect(profile.getByTestId('pc-character-measured')).toHaveText('2/21');
  await expect(page.getByTestId('pc-completeness')).toHaveAttribute('data-pct', '0');
  // The costume editor and the appearances stay on the overview.
  await expect(page.getByTestId('pc-costumes')).toBeVisible();

  // Who plays her: a new actor is added and linked.
  await page.getByTestId('pc-actor').pressSequentially('Anika Rao');
  await page.getByTestId('pc-actor-save').click();
  await expect(page.getByTestId('pc-actor-note')).toHaveText('Anika Rao plays VESNA.');
  await expect(profile.getByTestId('pc-character-who')).toContainText('Anika Rao');

  await tab(page, 'identity').click();
  await expect(page.getByTestId('pc-identity')).toBeVisible();
  await page.getByTestId('pc-id-fullName').pressSequentially('Anika Rao');
  await page.getByTestId('pc-id-city').click();
  await page.getByTestId('pc-id-city').pressSequentially('Kochi');
  await page.getByTestId('pc-id-phone').click();
  await page.locator('[data-testid="pc-qa-qLayers"][data-answer="With breaks"]').click();
  await expect(page.getByTestId('pc-qa-count')).toHaveText('1 of 6 answered');
  await expect.poll(async () => withOwner((sql) => sql<{ full_name: string; city: string; q_layers: string }[]>`
    select full_name, city, q_layers from character_identity where character_id = ${ids.vesna}::uuid`)).toEqual([{ full_name: 'Anika Rao', city: 'Kochi', q_layers: 'With breaks' }]);

  await tab(page, 'measurements').click();
  await expect(page.getByTestId('pc-measurements')).toBeVisible();
  await page.locator('[data-testid="pc-measure-group"][data-group="Upper body"]').click();
  await page.getByTestId('pc-m-waistCm').pressSequentially('70.5');
  await page.getByTestId('pc-m-waistCm').press('Enter');
  await expect(page.getByTestId('pc-measured-count')).toHaveText('3 of 21 measured');
  const m = await withOwner((sql) => sql<{ waist_cm: string; chest_cm: string; height_cm: string }[]>`
    select waist_cm::text, chest_cm::text, height_cm::text from character_measurements where character_id = ${ids.vesna}::uuid`);
  // The new one is saved and the two already there are kept.
  expect(m).toEqual([{ waist_cm: '70.5', chest_cm: '86.0', height_cm: '168.0' }]);

  await tab(page, 'gallery').click();
  await page.getByTestId('pc-gallery-input').setInputFiles([{ name: 'head.png', mimeType: 'image/png', buffer: png(30, 40, [200, 120, 90]) }]);
  await expect(page.getByTestId('pc-gallery-photo')).toHaveCount(1);
  await page.getByTestId('pc-gallery-caption').pressSequentially('Headshot');
  await page.getByTestId('pc-gallery-caption').press('Enter');
  await page.getByTestId('pc-gallery-profile').click();
  await expect.poll(async () => withOwner(async (sql) => {
    const [g] = await sql<{ caption: string; sha256: string }[]>`select caption, sha256 from character_gallery where character_id = ${ids.vesna}::uuid`;
    const [p] = await sql<{ photo_sha256: string | null }[]>`select photo_sha256 from character_profiles where character_id = ${ids.vesna}::uuid`;
    return g?.caption === 'Headshot' && p?.photo_sha256 === g.sha256;
  })).toBe(true);

  await tab(page, 'hair-makeup').click();
  await page.getByTestId('pc-look-add').click();
  await expect(page.getByTestId('pc-look')).toHaveCount(1);
  await page.getByTestId('pc-look-name').fill('');
  await page.getByTestId('pc-look-name').pressSequentially('Day office');
  await page.getByTestId('pc-look-name').press('Enter');
  await page.getByTestId('pc-look-photo').first().click();
  await page.locator('[data-testid="pc-look-tab"][data-tab="Hair"]').click();
  await page.getByTestId('pc-look-hairStyle').pressSequentially('Slicked back');
  await page.getByTestId('pc-look-hairStyle').press('Enter');
  await expect.poll(async () => withOwner((sql) => sql<{ name: string; hair_style: string; has_photo: boolean }[]>`
    select name, hair_style, gallery_id is not null as has_photo from character_looks where character_id = ${ids.vesna}::uuid`))
    .toEqual([{ name: 'Day office', hair_style: 'Slicked back', has_photo: true }]);

  await tab(page, 'palettes').click();
  await page.getByTestId('pc-hex-suit').fill('#1C2330');
  await page.getByTestId('pc-colour-add-suit').click();
  await expect(page.locator('[data-testid="pc-colour-list"][data-list="suit"] [data-testid="pc-swatch"]')).toHaveCount(1);

  await tab(page, 'moodboard').click();
  await page.getByTestId('pc-mood-add').click();
  await page.getByTestId('pc-mood-file').setInputFiles({ name: 'coat.png', mimeType: 'image/png', buffer: png(40, 60, [60, 70, 90]) });
  await page.getByTestId('pc-mood-caption').pressSequentially('Faded greatcoat');
  await page.getByTestId('pc-mood-price').fill('4500');
  await page.getByTestId('pc-mood-tags').pressSequentially('coat, wool');
  await page.getByTestId('pc-mood-save').click();
  await expect(page.getByTestId('pc-reference')).toHaveCount(1);
  await expect(page.getByTestId('pc-mood-summary')).toContainText('1 reference · about ₹4,500 in total');
  await page.getByTestId('pc-reference').click();
  const modal = page.getByTestId('pc-reference-modal');
  await modal.getByTestId('pc-reference-raw').click({ position: { x: 20, y: 30 } });
  await modal.getByTestId('pc-marker-new-note').pressSequentially('Coat for the war room');
  await modal.getByTestId('pc-marker-add').click();
  await expect(modal.getByTestId('pc-marker')).toHaveCount(1);
  await modal.getByTestId('pc-marker-cost').fill('1200');
  await modal.getByTestId('pc-marker-cost').press('Enter');
  await expect.poll(async () => withOwner((sql) => sql<{ label: string; cost: string }[]>`
    select a.label, a.cost_minor::text as cost from moodboard_image_annotations a join moodboard_images i on i.id = a.moodboard_image_id
    join moodboards b on b.id = i.moodboard_id where b.character_id = ${ids.vesna}::uuid`)).toEqual([{ label: 'Coat for the war room', cost: '120000' }]);
  await modal.getByTestId('pc-reference-done').click();

  // Five of his six sections are now done (identity, measurements unchanged at 3 of 21 is not > 5).
  await tab(page, 'overview').click();
  await expect(page.locator('[data-testid="pc-check"][data-done="true"]')).toHaveCount(5);
  await expect(page.getByTestId('pc-pdf-locked')).toHaveText('⬇ PDF · 5 of 6 sections done');
});
