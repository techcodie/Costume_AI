/**
 * THE MEASUREMENT LIBRARY'S FOLDER CARD (the teacher's design, 29 November 2026).
 *
 * The person page's top is a folder: Profile, then three measuring tabs, each
 * a short coded list drawn on guide photographs. A value typed on a tab saves
 * through the same routes as the lower panel and shows on the profile's
 * figure. A new set is the same folder: named on Profile, measured on the
 * tabs, and written only on Save. Rows are found by identity — a person's
 * `data-person`, a field's key — never by position.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function actor(page: Page, context: BrowserContext, label: string, gender: 'female' | 'male'): Promise<{ org: Seeded; performerId: string }> {
  const org = await seedOrg(label);
  await useSession(context, org);
  const performerId = await withSql(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Mara Quill', ${org.userId}::uuid) returning id`;
    await sql`insert into size_profiles (org_id, performer_id, gender, groups, group_notes, created_by)
      values (${org.orgId}, ${p?.id ?? ''}, ${gender}, array['Principal cast'], '{}'::jsonb, ${org.userId}::uuid)`;
    return p?.id ?? '';
  });
  await page.goto('/designer/measurements');
  await pageReady(page);
  await page.locator(`[data-testid="ml-card"][data-person="performer:${performerId}"]`).click();
  await expect(page.getByTestId('ml-page')).toHaveAttribute('data-person', `performer:${performerId}`);
  return { org, performerId };
}

const tab = (page: Page, id: string) => page.locator(`[data-testid="ml-tab"][data-tab="${id}"]`);

test('a measuring tab draws its measurements on the photographs, with codes, and what is typed there saves and reaches the profile', async ({ page, context }) => {
  const { performerId } = await actor(page, context, 'mlf-tabs', 'female');
  const folder = page.getByTestId('ml-folder');
  await expect(folder).toHaveAttribute('data-tab', 'profile');
  await expect(tab(page, 'profile')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-testid="ml-callout"][data-k="hipsCm"]')).toContainText('—');

  await tab(page, 'fb').click();
  await expect(folder).toHaveAttribute('data-tab', 'fb');
  await expect(page.getByTestId('ml-m-pane')).toHaveAttribute('data-tab', 'fb');
  await expect(page.locator('[data-testid="ml-view"][data-view="fbFront"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="ml-view"][data-view="fbBack"]')).toHaveCount(1);
  await expect(page.getByTestId('ml-m-row')).toHaveCount(4);
  await expect(page.locator('[data-testid="ml-m-row"][data-k="shoulderWidthCm"]')).toContainText('FB1');
  await expect(page.locator('[data-testid="ml-m-row"][data-k="lowWaistCm"]')).toContainText('FB4');
  // The photograph's label carries the same code as the row.
  await expect(page.locator('[data-testid="ml-view"][data-view="fbFront"]')).toHaveAttribute('aria-label', /FB4 Low waist round/);
  // Nothing typed: the first row shows a worked example, labelled as one; no other row shows anything.
  await expect(page.locator('[data-testid="ml-m-cv"][data-k="shoulderWidthCm"]')).toContainText('Example');
  await expect(page.locator('[data-testid="ml-m-cv"][data-k="waistCm"]')).toHaveText('');

  await tab(page, 'tops').click();
  await expect(page.getByTestId('ml-m-row')).toHaveCount(8);
  await expect(page.locator('[data-testid="ml-m-row"][data-k="underBustCm"]')).toContainText('T2');
  await expect(page.locator('[data-testid="ml-view"][data-view="tops"]')).toHaveAttribute('aria-label', /T2 Under bust round/);
  // One key at a time: a field that lost focus after the first key would hold "1".
  await page.getByTestId('ml-m-highWaistCm').pressSequentially('71.5');
  await expect(page.getByTestId('ml-m-highWaistCm')).toHaveValue('71.5');
  await expect(page.locator('[data-testid="ml-m-cv"][data-k="highWaistCm"]')).toHaveText('28.1 in');

  await tab(page, 'bottoms').click();
  await expect(page.getByTestId('ml-m-row')).toHaveCount(5);
  await expect(page.locator('[data-testid="ml-m-row"][data-k="shoulderToAnkleCm"]')).toContainText('B4');
  await page.getByTestId('ml-m-hipsCm').fill('98');
  await page.getByTestId('ml-m-shoulderToAnkleCm').fill('137');
  // Typed in inches, kept in centimetres.
  await page.locator('[data-testid="ml-m-unit"][data-unit="in"]').click();
  await page.getByTestId('ml-m-ankleCm').fill('9');
  await expect(page.locator('[data-testid="ml-m-cv"][data-k="ankleCm"]')).toHaveText('22.90 cm');
  await page.locator('[data-testid="ml-m-unit"][data-unit="cm"]').click();

  const saved = () => withSql((sql) => sql<{ hw: string | null; hips: string | null; hps: string | null; ankle: string | null }[]>`
    select high_waist_cm::text as hw, hips_cm::text as hips, shoulder_to_ankle_cm::text as hps, ankle_cm::text as ankle from performer_measurements where performer_id = ${performerId}`)
    .then((r) => r.map((x) => [x.hw, x.hips, x.hps, x.ankle].map((v) => (v === null ? null : Number(v)))));
  await expect.poll(saved).toEqual([[71.5, 98, 137, 22.9]]);
  await expect(page.getByTestId('ml-saved')).toHaveAttribute('data-state', 'saved');

  // The lower panel is the same value, under the same code.
  await expect(page.getByTestId('ml-in-hipsCm')).toHaveValue('98');
  await expect(page.getByTestId('ml-in-highWaistCm')).toHaveAttribute('aria-label', 'T3 High waist round');

  await tab(page, 'profile').click();
  await expect(page.locator('[data-testid="ml-callout"][data-k="hipsCm"]')).toContainText('98 cm');
  await expect(page.getByTestId('ml-done')).toHaveText('4 / 34');
});

test('for men the tabs hide the under-bust and call the bust a chest, on the row and on the photograph', async ({ page, context }) => {
  await actor(page, context, 'mlf-men', 'male');
  await tab(page, 'tops').click();
  await expect(page.getByTestId('ml-m-row')).toHaveCount(7);
  await expect(page.locator('[data-testid="ml-m-row"][data-k="underBustCm"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="ml-m-row"][data-k="chestCm"]')).toContainText('Chest round');
  const view = page.locator('[data-testid="ml-view"][data-view="tops"]');
  await expect(view).toHaveAttribute('aria-label', /T1 Chest round/);
  await expect(view).not.toHaveAttribute('aria-label', /Under bust/);
  // The code stays the tab's own: T3 is still the high waist with the under-bust hidden.
  await expect(page.locator('[data-testid="ml-m-row"][data-k="highWaistCm"]')).toContainText('T3');
});

test('a new set is the same folder: named on Profile, measured on a tab, and written only on Save', async ({ page, context }) => {
  const { org, performerId } = await actor(page, context, 'mlf-set', 'female');
  await withSql((sql) => sql`insert into performer_measurements (performer_id, org_id, chest_cm, preferred_unit, updated_by) values (${performerId}, ${org.orgId}, 90, 'cm', ${org.userId}::uuid)`);
  await page.reload();
  await page.locator(`[data-testid="ml-card"][data-person="performer:${performerId}"]`).click();
  await page.getByTestId('ml-new-set').click();
  const modal = page.getByTestId('ml-set-modal');
  await expect(modal).toHaveAttribute('data-tab', 'profile');
  await expect(modal.getByTestId('ml-set-label')).toHaveText('Project name needed to save');
  // No name: Start measuring stays on Profile and says why.
  await modal.getByTestId('ml-set-go').click();
  await expect(modal).toHaveAttribute('data-tab', 'profile');
  await expect(modal.getByTestId('ml-set-error')).toHaveText('Give the project a name');
  await modal.getByTestId('ml-set-project').pressSequentially('Ballroom');
  await expect(modal.getByTestId('ml-set-project')).toHaveValue('Ballroom');
  await modal.getByTestId('ml-set-scene').fill('Scene 14');
  await expect(modal.getByTestId('ml-set-label')).toHaveText('Ballroom · Scene 14');
  await modal.getByTestId('ml-set-go').click();
  await expect(modal).toHaveAttribute('data-tab', 'fb');
  await modal.locator('[data-testid="ml-set-tab"][data-tab="tops"]').click();
  // Copied from what is open: the chest is already there.
  await expect(modal.getByTestId('ml-nd-chestCm')).toHaveValue('90');
  await modal.getByTestId('ml-nd-neckDepthCm').pressSequentially('7.5');
  await expect(modal.getByTestId('ml-nd-neckDepthCm')).toHaveValue('7.5');
  const sets = () => withSql((sql) => sql<{ label: string; scene: string | null; m: Record<string, number> }[]>`
    select project_label as label, scene, measurements as m from measurement_sets where performer_id = ${performerId}`);
  expect(await sets()).toEqual([]);

  await modal.getByTestId('ml-set-save').click();
  await expect(modal).toHaveCount(0);
  await expect.poll(sets).toEqual([{ label: 'Ballroom', scene: 'Scene 14', m: { chestCm: 90, neckDepthCm: 7.5 } }]);
  await expect(page.locator('[data-testid="ml-set"][aria-pressed="true"]')).toHaveText('Ballroom · Scene 14');
  await expect(page.getByTestId('ml-folder')).toHaveAttribute('data-tab', 'profile');
  await expect(page.getByTestId('ml-in-neckDepthCm')).toHaveValue('7.5');
  // The default set is untouched.
  const [own] = await withSql((sql) => sql<{ nd: string | null }[]>`select neck_depth_cm::text as nd from performer_measurements where performer_id = ${performerId}`);
  expect(own?.nd).toBeNull();
});

test('at 320px the folder, each measuring tab and the new-set dialog scroll nothing sideways', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await actor(page, context, 'mlf-320', 'female');
  const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await expect(page.getByTestId('ml-figure')).toBeVisible();
  expect(await overflow(), 'the profile').toBeLessThanOrEqual(0);
  for (const id of ['fb', 'tops', 'bottoms']) {
    await tab(page, id).click();
    await expect(page.getByTestId('ml-m-pane')).toHaveAttribute('data-tab', id);
    expect(await overflow(), `the ${id} tab`).toBeLessThanOrEqual(0);
  }
  await tab(page, 'profile').click();
  await page.getByTestId('ml-new-set').click();
  await expect(page.getByTestId('ml-set-modal')).toBeVisible();
  expect(await overflow(), 'the new-set dialog').toBeLessThanOrEqual(0);
});
