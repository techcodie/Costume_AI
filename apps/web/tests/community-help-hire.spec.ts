/**
 * ══ COMMUNITY'S HELP NAMES THE HIRE REQUESTS AT THE TOP ══
 * (before the deploy — the leftover clutter, 23 November 2026)
 *
 * Community lists, at its top, the requests other studios send to hire your
 * freelancers ("Before the deploy — the user-visible fixes", item 8), and its
 * Help did not mention them. Help's "What this page is for" now says so in
 * one sentence, and the helper's guides carry it (help-guides-current).
 *
 * The test checks the sentence against the page it describes: a received
 * request is listed, above the talent library, and Help says where to find
 * it. The request is found by its id, never by its words.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, pageReady, seedOrg, useSession } from './fixtures';

const SENTENCE = 'When another studio wants to hire one of your freelancers, the request is listed at the top.';

test('Community’s Help says hire requests are listed at the top, where a received one is', async ({ page, context }) => {
  const org = await seedOrg('community-help-hire');
  const asker = await seedOrg('community-help-asker');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let request = '';
  try {
    request = (await sql<{ id: string }[]>`insert into hire_requests (poster_org_id, requester_org_id, requester_user_id, requester_name, profile_name, message, status)
      values (${org.orgId}, ${asker.orgId}, ${asker.userId}, 'Dragutin Milosavljevic', 'Vesna', 'Two weeks of fittings, from March.', 'new') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto('/graphic-designers');
  const row = page.locator(`[data-testid="hire-request"][data-request="${request}"]`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId('talent')).toBeVisible();
  // At the top: the hire requests come before the talent library on the page.
  const first = await page.getByTestId('hire-requests').evaluate((panel) => {
    const talent = document.querySelector('[data-testid="talent"]');
    return talent === null ? 'no talent library' : (panel.compareDocumentPosition(talent) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 ? 'requests first' : 'talent first';
  });
  expect(first).toBe('requests first');

  await pageReady(page);
  await page.getByTestId('help-button').click();
  const help = page.getByTestId('help-panel');
  await expect(help).toBeVisible();
  await expect(help).toContainText(SENTENCE);
});
