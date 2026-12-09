/**
 * UPDATE 5 · PROMPT 12 — customer care, help and training, where the
 * teacher's 30 November design draws them (D19). Each test in a fresh org,
 * as a member.
 *
 * What is asserted:
 *   - his top bar carries Support, Post a lead and My Library;
 *   - his Support panel gives the help address as a mail link and the hours,
 *     and NO WhatsApp row while the phone is not set — never a placeholder
 *     number; Escape closes it and gives focus back to Support;
 *   - a value changed in the platform's settings is what the panel, the chat
 *     corner and /care show after a reload, and a phone, once set, brings the
 *     WhatsApp row and the corner's phone;
 *   - the training videos — from the Library's folder and /care — are the
 *     published ones, with their lengths, and an unpublished one is nowhere;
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

test('his Support panel gives the help address and hours, with no WhatsApp row until a phone is set', async ({ page, context }) => {
  const org = await seedOrg('care-strip');
  await useSession(context, org);
  await page.goto('/dashboard');

  const support = page.getByTestId('care-strip-care');
  await expect(support).toHaveAccessibleName('Support');
  await expect(page.getByTestId('studio-post-lead')).toBeVisible();
  await expect(page.getByTestId('menu-library')).toBeVisible();

  await support.click();
  const panel = page.getByTestId('support-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('h5')).toHaveText('How can we help?');
  await expect(panel).toContainText(DESIGN.hours);
  await expect(page.getByTestId('support-email')).toHaveAttribute('href', `mailto:${DESIGN.software}`);
  await expect(page.getByTestId('support-whatsapp')).toHaveCount(0);
  await expect(panel).not.toContainText('98200');
  await expect(support).toHaveAttribute('aria-expanded', 'true');

  // Escape closes it and gives focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('support-panel')).toHaveCount(0);
  await expect(support).toBeFocused();
});

test('a changed setting is what the panel, the chat corner and /care show after a reload; a phone brings its rows', async ({ page, context }) => {
  const org = await seedOrg('care-change');
  await useSession(context, org);
  try {
    await setCare('care.emailSoftware', 'software@studio.example');
    await setCare('care.emailDesigner', 'designers@studio.example');
    await setCare('care.phone', PHONE);
    await page.goto('/library?tab=saved');
    await page.getByTestId('care-strip-care').click();
    await expect(page.getByTestId('support-email')).toHaveAttribute('href', 'mailto:software@studio.example');
    await expect(page.getByTestId('support-whatsapp')).toContainText(PHONE);
    await expect(page.getByTestId('support-whatsapp')).toHaveAttribute('href', 'https://wa.me/442079460018');
    await page.keyboard.press('Escape');
    await page.getByTestId('ai-helper-toggle').click();
    await expect(page.locator('[data-testid="ai-helper"] .sv-cph')).toHaveAttribute('href', 'tel:+442079460018');

    await page.goto('/care');
    await expect(page.getByTestId('care-contact')).toHaveCount(4);
    await expect(page.locator('[data-testid="care-contact"][data-contact="designer"]')).toContainText('designers@studio.example');
    await expect(page.locator('[data-testid="care-contact"][data-contact="phone"] a')).toHaveAttribute('href', 'tel:+442079460018');
    await expect(page.locator('[data-testid="care-contact"][data-contact="hours"]')).toContainText(DESIGN.hours);
  } finally {
    await setCare('care.emailSoftware', DESIGN.software);
    await setCare('care.emailDesigner', DESIGN.designer);
    await setCare('care.phone', null);
  }
});

test('the training videos are the published ones, with their lengths: from the Library and /care', async ({ page, context }) => {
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

    await page.goto('/library?tab=saved');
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

test('Post a lead, in the top bar, opens the leads form', async ({ page, context }) => {
  const org = await seedOrg('care-post');
  await useSession(context, org);
  await page.goto('/dashboard');
  await page.getByTestId('studio-post-lead').click();
  await page.getByTestId('care-strip-post').click();
  await expect(page).toHaveURL(/\/gigs\?post=1&/);
  await expect(page.getByTestId('gig-form')).toBeVisible();
});

test('signed out, /care gives the addresses and hours above the sign-in panel, and no strip', async ({ page }) => {
  await page.goto('/care');
  await expect(page.getByTestId('no-session')).toBeVisible();
  await expect(page.getByTestId('care-contact')).toHaveCount(3);
  await expect(page.locator('[data-testid="care-contact"][data-contact="software"] a')).toHaveAttribute('href', `mailto:${DESIGN.software}`);
  await expect(page.locator('[data-testid="care-contact"][data-contact="hours"]')).toContainText(DESIGN.hours);
  await expect(page.getByTestId('care-strip-care')).toHaveCount(0);
});

test('on a phone the addresses stay inside their card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/care');
  await expect(page.getByTestId('care-contact')).toHaveCount(3);
  // Beside its label, the designer help address ran past the card's right edge, though not past the window's, so
  // this measures against the card (the UI sweep, 9 December 2026).
  await expect.poll(() => page.getByTestId('care-reach').evaluate((card) => {
    const edge = card.getBoundingClientRect().right;
    return Array.from(card.querySelectorAll('a, dd, dt')).filter((el) => el.getBoundingClientRect().right > edge + 1).map((el) => el.textContent);
  })).toEqual([]);
});
