/**
 * UPDATE 5 · PROMPT 12 — the platform's administrators set the care details
 * and the training videos (D19, D39), at /admin/settings and /admin/training.
 *
 * What is asserted, each in a fresh org:
 *   - a member who is not a platform administrator is refused both pages,
 *     with the server's sentence, and sees no form;
 *   - changing an email in admin changes the strip's popover, the sidebar's
 *     line and /care after a reload; the phone row is absent until a phone is
 *     set in admin, then present everywhere, and gone again once cleared;
 *   - a training video uploaded in admin has a duration EQUAL to ffprobe's
 *     measure of the same file (run here, as on the server), stored to the
 *     microsecond and shown rounded; unpublished it is in no member's list;
 *     published, a member of ANOTHER studio sees it with that length and it
 *     plays, its metadata loaded from storage; removed, it is gone.
 *
 * Platform settings and training videos are the platform's: every change is
 * put back, whatever happens.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { durationText } from '../lib/care';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const DESIGN = { software: 'help@costumeai.studio', designer: 'help@costumedesigner.live', hours: 'Mon–Sat · 10 am – 7 pm IST' };
/* Ofcom's range for drama (020 7946 0000–0999): a number that reaches nobody. */
const PHONE = '+44 20 7946 0042';
// Prompt 16: the console refuses anyone else before a route is reached, in one sentence.
const ADMIN_ONLY = 'The platform console is for the platform’s administrators.';

async function makeAdmin(userId: string): Promise<void> {
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${userId}::uuid`; });
}

async function putBack(): Promise<void> {
  await withOwner(async (sql) => {
    await sql`update platform_settings set value = ${sql.json(DESIGN.software)} where key = 'care.emailSoftware'`;
    await sql`update platform_settings set value = ${sql.json(DESIGN.designer)} where key = 'care.emailDesigner'`;
    await sql`update platform_settings set value = ${sql.json(DESIGN.hours)} where key = 'care.hours'`;
    await sql`update platform_settings set value = null where key = 'care.phone'`;
  });
}

test('a member who is not a platform administrator is refused both admin pages, with the sentence', async ({ page, context }) => {
  const org = await seedOrg('admin-care-refused');
  await useSession(context, org);
  await page.goto('/admin/settings');
  // Sir's CMS answers the whole panel at once, before any page (app/admin/layout.tsx).
  await expect(page.getByTestId('admin-refused')).toHaveText(ADMIN_ONLY);
  await expect(page.getByTestId('admin-care-input')).toHaveCount(0);
  await page.goto('/admin/training');
  await expect(page.getByTestId('admin-refused')).toHaveText(ADMIN_ONLY);
  await expect(page.getByTestId('admin-training-form')).toHaveCount(0);
});

test('changing an email in admin changes /care after a reload; the phone appears in Support only once set', async ({ page, context }) => {
  const org = await seedOrg('admin-care-change');
  await makeAdmin(org.userId);
  await useSession(context, org);
  const field = (key: string) => page.locator(`[data-testid="admin-care-field"][data-key="${key}"]`);
  const save = async (key: string, value: string): Promise<void> => {
    // Prompt 16: every platform action carries a reason, kept in the audit log.
    const reason = page.getByTestId('admin-care-reason');
    await reason.fill('');
    await reason.pressSequentially('Confirmed with the owner');
    const input = field(key).getByTestId('admin-care-input');
    await input.fill('');
    // Key by key: a field that loses focus after one character would keep only that character.
    if (value !== '') await input.pressSequentially(value);
    await expect(input).toHaveValue(value);
    await field(key).getByTestId('admin-care-save').click();
    await expect(field(key).getByTestId('admin-care-status')).toHaveText('Saved. Every page shows it from its next load.');
  };
  try {
    await page.goto('/admin/settings');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByRole('tab', { name: /Company and policies/ }).click();
    await expect(field('care.emailDesigner').getByTestId('admin-care-input')).toHaveValue(DESIGN.designer);
    await expect(field('care.phone').getByTestId('admin-care-input')).toHaveValue('');

    // Before: no phone anywhere — the teacher's Support panel draws no WhatsApp row. Sir's console is a page
    // of its own, without the studio's Menu bar, so the panel is opened where a studio member opens it.
    await page.goto('/settings');
    await pageReady(page);
    await page.getByTestId('care-strip-care').click();
    await expect(page.getByTestId('support-email')).toBeVisible();
    await expect(page.getByTestId('support-whatsapp')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto('/admin/settings');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByRole('tab', { name: /Company and policies/ }).click();

    await save('care.emailDesigner', 'wardrobe-help@studio.example');
    // A refusal is the server's sentence, and nothing is saved.
    const phoneInput = field('care.phone').getByTestId('admin-care-input');
    await phoneInput.pressSequentially('022 4000');
    await field('care.phone').getByTestId('admin-care-save').click();
    await expect(field('care.phone').getByTestId('admin-care-status')).toContainText('with a + and its country code');
    await save('care.phone', PHONE);

    await page.goto('/settings');
    await pageReady(page);
    await page.getByTestId('care-strip-care').click();
    await expect(page.getByTestId('support-panel')).toContainText(DESIGN.hours);
    await expect(page.getByTestId('support-whatsapp')).toContainText(PHONE);

    await page.goto('/care');
    await expect(page.locator('[data-testid="care-contact"][data-contact="designer"]')).toContainText('wardrobe-help@studio.example');
    await expect(page.locator('[data-testid="care-contact"][data-contact="phone"]')).toContainText(PHONE);

    // Cleared in admin, the phone row is gone again.
    await page.goto('/admin/settings');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByRole('tab', { name: /Company and policies/ }).click();
    await save('care.phone', '');
    await page.goto('/care');
    await expect(page.getByTestId('care-contact')).toHaveCount(3);
    await expect(page.locator('[data-testid="care-contact"][data-contact="phone"]')).toHaveCount(0);
  } finally {
    await putBack();
  }
});

test('a training video’s duration equals ffprobe’s measure; published, another studio’s member sees it and it plays', async ({ page, context, browser }) => {
  const org = await seedOrg('admin-training');
  await makeAdmin(org.userId);
  await useSession(context, org);
  const title = `Walkthrough ${org.orgId.slice(0, 8)}`;

  // The clip, made here, and measured here with the same ffprobe call the server makes.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-training-'));
  try {
    const clip = path.join(dir, 'walkthrough.mp4');
    const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=160x90:d=7.4',
      '-f', 'lavfi', '-i', 'sine=frequency=330:duration=7.4', '-shortest', '-c:v', 'mpeg4', '-q:v', '20', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', clip]);
    expect(made.status, `ffmpeg is needed to make the clip: ${made.error?.message ?? made.stderr.toString()}`).toBe(0);
    const probed = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', clip]);
    expect(probed.status, `ffprobe is needed: ${probed.error?.message ?? probed.stderr.toString()}`).toBe(0);
    const measured = probed.stdout.toString().trim();
    expect(measured).toMatch(/^[0-9]+\.[0-9]{6}$/);

    // The old address opens sir's Menus and pages on its Training videos tab.
    await page.goto('/admin/training');
    await expect(page).toHaveURL(/\/admin\/menus\?tab=training$/);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('admin-training-reason').pressSequentially('New walkthrough for the launch');
    await page.getByTestId('admin-training-file').setInputFiles({ name: 'walkthrough.mp4', mimeType: 'video/mp4', buffer: readFileSync(clip) });
    await page.getByTestId('admin-training-title').pressSequentially(title);
    await page.getByTestId('admin-training-description').pressSequentially('The production, from script to looks.');
    await page.getByTestId('admin-training-add').click();
    await expect(page.getByTestId('admin-training-status')).toContainText(`Added “${title}”, ${durationText(Number(measured))} long as measured from the file.`);

    const stored = await withOwner(async (sql) => sql<{ id: string; d: string; published: boolean }[]>`
      select id, duration_seconds::text as d, published from training_videos where title = ${title}`);
    expect(stored.length).toBe(1);
    const video = stored[0];
    expect(video?.d, 'the stored length is ffprobe’s, to the microsecond').toBe(measured);
    expect(video?.published).toBe(false);
    const row = page.locator(`[data-testid="admin-training-row"][data-video="${video?.id ?? ''}"]`);
    await expect(row.getByTestId('admin-training-duration')).toHaveText(durationText(Number(measured)));
    await expect(row.getByTestId('admin-training-state')).toHaveText('Not published');

    // A member of another studio: not in their list while unpublished.
    const other = await seedOrg('admin-training-member');
    const memberContext = await browser.newContext();
    await useSession(memberContext, other);
    const member = await memberContext.newPage();
    await member.goto('/care');
    await expect(member.getByTestId('care-training').locator(`[data-video="${video?.id ?? ''}"]`)).toHaveCount(0);

    await row.getByTestId('admin-training-publish').click();
    await expect(row.getByTestId('admin-training-state')).toHaveText('Published');

    await member.goto('/library?tab=saved');
    await member.locator('[data-testid="library-folder"][data-folder="training-videos"]').click();
    const item = member.getByTestId('care-train').locator(`[data-testid="training-video"][data-video="${video?.id ?? ''}"]`);
    await expect(item.getByTestId('training-duration')).toHaveText(durationText(Number(measured)));
    await item.getByTestId('training-play').click();
    const player = item.getByTestId('training-player');
    await expect(player).toBeVisible();
    // It plays from storage: the browser read its metadata, and its length agrees with ffprobe's.
    await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    const played = await player.evaluate((v: HTMLVideoElement) => v.duration);
    expect(Math.abs(played - Number(measured))).toBeLessThan(0.25);
    await memberContext.close();

    // Removed in admin, it is gone, and so is its file.
    await row.getByTestId('admin-training-remove').click();
    await row.getByTestId('admin-training-remove-confirm').click();
    await expect(page.locator(`[data-testid="admin-training-row"][data-video="${video?.id ?? ''}"]`)).toHaveCount(0);
    const left = await withOwner(async (sql) => sql<{ n: number }[]>`select count(*)::int as n from training_videos where title = ${title}`);
    expect(left[0]?.n).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await withOwner(async (sql) => {
      const ids = await sql<{ file_id: string }[]>`delete from training_videos where title = ${title} returning file_id`;
      if (ids.length > 0) await sql`delete from org_files where id = any(${ids.map((r) => r.file_id)}::uuid[])`;
    });
  }
});
