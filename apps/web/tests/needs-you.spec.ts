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

/*
 * Before the deploy, 23 November 2026: a hire request in Needs you had nothing to click. It now opens on
 * Community, where the request is listed with its words and marked as the one opened.
 */
test('a hire request in Needs you opens on Community, marked, with the asker’s words', async ({ page, context }) => {
  const org = await seedOrg('needs-hire');
  const asker = await seedOrg('needs-hire-asker');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let request = '';
  try {
    request = (await sql<{ id: string }[]>`insert into hire_requests (poster_org_id, requester_org_id, requester_user_id, requester_name, profile_name, message, status)
      values (${org.orgId}, ${asker.orgId}, ${asker.userId}, 'Dragutin Milosavljevic', 'Vesna', 'Six weeks of costume sketches, from January.', 'new') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await page.goto('/home');
  const source = page.getByTestId('needs-you').locator('[data-source="hires"]');
  await expect(source).toHaveAttribute('data-state', 'ok');
  const link = source.locator(`[data-item="${request}"]`).getByTestId('needs-link');
  await expect(link).toHaveAttribute('data-identity', request);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/graphic-designers\\?request=${request}$`));
  await expect(page.getByTestId('hire-request')).toHaveCount(1);
  const row = page.locator(`[data-testid="hire-request"][data-request="${request}"]`);
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toContainText('Six weeks of costume sketches, from January.');
  await expect(row).toBeInViewport();
});
