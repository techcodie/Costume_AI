/**
 * UPDATE 5 · PROMPT 12 — customer care, help and training, where preview36
 * draws them (D19). Each test in a fresh org, as a member.
 *
 * What is asserted:
 *   - the care strip sits under the Menu bar: the care button, Post a lead,
 *     the Library;
 *   - the care popover gives the two help addresses as mail links and NO
 *     phone row while the phone is not set — never the design's placeholder
 *     number; the sidebar's line gives the Costume designer help address, and
 *     the sidebar's button opens the same popover;
 *   - a value changed in the platform's settings is what the popover, the
 *     sidebar and /care show after a reload, and a phone, once set, brings
 *     its row, labelled with the hours;
 *   - the training videos — from the Library's folder, the popover's button
 *     and /care — are the published ones, with their lengths, and an
 *     unpublished one is nowhere;
 *   - Post a lead opens Prompt 9's form;
 *   - signed out, /care still gives the addresses and hours.
 *
 * Platform settings and training videos are the platform's, not the org's,
 * so every test puts back what it changed, whatever happens.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const DESIGN = { software: 'help@costumeai.studio', designer: 'help@costumedesigner.live', hours: 'Mon–Sat · 10 am – 7 pm IST' };
/* Ofcom's range for drama (020 7946 0000–0999): a number that reaches nobody. */
const PHONE = '+44 20 7946 0018';

async function setCare(key: string, value: string | null): Promise<void> {
  await withOwner(async (sql) => {
    if (value === null) await sql`update platform_settings set value = null where key = ${key}`;
    else await sql`update platform_settings set value = ${sql.json(value)} where key = ${key}`;
  });
}

test('the strip, the popover and the sidebar give the care details, with no phone row until one is set', async ({ page, context }) => {
  const org = await seedOrg('care-strip');
  await useSession(context, org);
  await page.goto('/dashboard');

  await expect(page.getByTestId('care-strip')).toBeVisible();
  await expect(page.getByTestId('care-strip-care')).toHaveAccessibleName('Customer care');
  await expect(page.getByTestId('care-strip-post')).toHaveAttribute('href', '/gigs?post=1');
  await expect(page.getByTestId('care-strip-library')).toHaveAttribute('href', '/library');
  await expect(page.getByTestId('sidebar-care-mail')).toHaveText(`✉ ${DESIGN.designer}`);

  await page.getByTestId('care-strip-care').click();
  const pop = page.getByTestId('care-pop');
  await expect(pop).toBeVisible();
  await expect(pop.getByRole('heading')).toHaveText('We’re here to help');
  await expect(page.getByTestId('care-pop-row')).toHaveCount(2);
  await expect(page.getByTestId('care-pop-software')).toHaveAttribute('href', `mailto:${DESIGN.software}`);
  await expect(page.getByTestId('care-pop-designer')).toHaveAttribute('href', `mailto:${DESIGN.designer}`);
  await expect(page.locator('[data-testid="care-pop-row"][data-row="phone"]')).toHaveCount(0);
  await expect(pop).not.toContainText('98200');
  await expect(page.getByTestId('care-strip-care')).toHaveAttribute('aria-expanded', 'true');

  // Escape closes it and gives focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(page.getByTestId('care-strip-care')).toBeFocused();

  // The sidebar's care button opens the same popover.
  await page.getByTestId('sidebar-care').click();
  await expect(page.getByTestId('care-pop')).toBeVisible();
  await expect(page.getByTestId('care-pop-designer')).toHaveText(DESIGN.designer);
});

test('a changed setting is what the popover, the sidebar and /care show after a reload; a phone brings its row', async ({ page, context }) => {
  const org = await seedOrg('care-change');
  await useSession(context, org);
  try {
    await setCare('care.emailDesigner', 'designers@studio.example');
    await setCare('care.phone', PHONE);
    await page.goto('/library');
    await expect(page.getByTestId('sidebar-care-mail')).toHaveText('✉ designers@studio.example');
    await page.getByTestId('care-strip-care').click();
    await expect(page.getByTestId('care-pop-designer')).toHaveText('designers@studio.example');
    const phone = page.locator('[data-testid="care-pop-row"][data-row="phone"]');
    await expect(phone).toHaveCount(1);
    await expect(phone).toContainText(`Customer care · ${DESIGN.hours}`);
    await expect(page.getByTestId('care-pop-phone')).toHaveAttribute('href', 'tel:+442079460018');

    await page.goto('/care');
    await expect(page.getByTestId('care-contact')).toHaveCount(4);
    await expect(page.locator('[data-testid="care-contact"][data-contact="designer"]')).toContainText('designers@studio.example');
    await expect(page.locator('[data-testid="care-contact"][data-contact="phone"] a')).toHaveAttribute('href', 'tel:+442079460018');
    await expect(page.locator('[data-testid="care-contact"][data-contact="hours"]')).toContainText(DESIGN.hours);
  } finally {
    await setCare('care.emailDesigner', DESIGN.designer);
    await setCare('care.phone', null);
  }
});

test('the training videos are the published ones, with their lengths: from the Library, the popover and /care', async ({ page, context }) => {
  const org = await seedOrg('care-training');
  await useSession(context, org);
  // A fixture for the READ path: the measuring is asserted with a real upload in admin-care.spec.ts.
  const seeded = await withOwner(async (sql) => {
    const made: { file: string; video: string }[] = [];
    for (const [n, title, published] of [[1, 'Getting started with CostumeAI', true], [2, 'Not ready yet', false]] as const) {
      const sha = `${org.orgId.replace(/-/g, '')}${'0'.repeat(31)}${n}`;
      const [f] = await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}::uuid, 'video', ${`orgs/${org.orgId}/projects/org/${sha}`}, ${sha}, 1000, 'video/mp4', 'walkthrough.mp4', ${org.userId}::uuid) returning id`;
      const [t] = await sql<{ id: string }[]>`insert into training_videos (file_id, title, duration_seconds, position_key, published, created_by, updated_by)
        values (${f?.id ?? ''}::uuid, ${title}, 260.04, ${`p90000${n}`}, ${published}, ${org.userId}::uuid, ${org.userId}::uuid) returning id`;
      made.push({ file: f?.id ?? '', video: t?.id ?? '' });
    }
    return made;
  });
  const [shown, hidden] = seeded;
  try {
    const published = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from training_videos where published`)[0]?.n ?? -1);
    expect(published).toBeGreaterThanOrEqual(1);

    await page.goto('/library');
    const folder = page.locator('[data-testid="library-folder"][data-folder="training-videos"]');
    await expect(folder.getByTestId('library-folder-count')).toHaveText(`${published} ${published === 1 ? 'video' : 'videos'}`);
    await folder.click();
    const pane = page.getByTestId('care-train');
    await expect(pane).toBeVisible();
    await expect(pane.getByTestId('training-video')).toHaveCount(published);
    await expect(pane.locator(`[data-testid="training-video"][data-video="${shown?.video ?? ''}"]`).getByTestId('training-duration')).toHaveText('4:20 min');
    await expect(pane.locator(`[data-video="${hidden?.video ?? ''}"]`)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(pane).toBeHidden();

    await page.getByTestId('care-strip-care').click();
    await page.getByTestId('care-pop-training').click();
    await expect(page.getByTestId('care-train')).toBeVisible();
    await expect(page.getByTestId('care-train').getByTestId('training-video')).toHaveCount(published);
    await page.getByTestId('care-train-close').click();
    await expect(page.getByTestId('care-train')).toBeHidden();

    await page.goto('/care');
    await expect(page.getByTestId('care-training').getByTestId('training-video')).toHaveCount(published);
    await expect(page.getByTestId('care-training').locator(`[data-video="${hidden?.video ?? ''}"]`)).toHaveCount(0);
  } finally {
    await withOwner(async (sql) => {
      await sql`delete from training_videos where id = any(${seeded.map((s) => s.video)}::uuid[])`;
      await sql`delete from org_files where id = any(${seeded.map((s) => s.file)}::uuid[])`;
    });
  }
});

test('Post a lead, on the strip, opens the leads form', async ({ page, context }) => {
  const org = await seedOrg('care-post');
  await useSession(context, org);
  await page.goto('/dashboard');
  await page.getByTestId('care-strip-post').click();
  await expect(page).toHaveURL(/\/gigs\?post=1$/);
  await expect(page.getByTestId('gig-form')).toBeVisible();
});

test('signed out, /care gives the addresses and hours above the sign-in panel, and no strip', async ({ page }) => {
  await page.goto('/care');
  await expect(page.getByTestId('no-session')).toBeVisible();
  await expect(page.getByTestId('care-contact')).toHaveCount(3);
  await expect(page.locator('[data-testid="care-contact"][data-contact="software"] a')).toHaveAttribute('href', `mailto:${DESIGN.software}`);
  await expect(page.locator('[data-testid="care-contact"][data-contact="hours"]')).toContainText(DESIGN.hours);
  await expect(page.getByTestId('care-strip')).toHaveCount(0);
});
