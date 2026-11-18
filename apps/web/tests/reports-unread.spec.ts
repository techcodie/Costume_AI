/**
 * UPDATE 5 · PROMPT 1b — REPORTS NEVER SHOWS AN UNREAD COUNT AS ZERO.
 *
 * `counts[r.count] ?? 0` rendered "0 exist" for a key `/v1/reports/counts` did
 * not carry. The card's count is now `ReportCount`, which says "Could not be
 * read" for a missing key.
 *
 * HOW THE MISSING KEY IS PRODUCED, WITHOUT MOCKING THE APP. CLAUDE.md forbids
 * request interception and mocks of the app's own code, and the real endpoint
 * always returns every key. So the missing-key case calls the real decision —
 * `reportCountText`, the function the page's `ReportCount` renders — with an
 * `undefined` count. The second test walks the real page on a fresh org and
 * checks every card read its count from the server.
 */
import { expect, test } from '@playwright/test';

import { reportCountText } from '../lib/report-count';
import { seedOrg, useSession } from './fixtures';

test('a count the server did not carry says "Could not be read", never 0', () => {
  expect(reportCountText(undefined)).toEqual({ text: 'Could not be read', unread: true });
  // A real zero is still a zero: "none" and "not read" are different facts.
  expect(reportCountText(0)).toEqual({ text: '0 exist', unread: false });
  expect(reportCountText(1)).toEqual({ text: '1 exists', unread: false });
});

test('on a fresh org every report card shows the count the server read', async ({ page, context }) => {
  const org = await seedOrg('reports-unread');
  await useSession(context, org);
  await page.goto('/reports');
  const cards = page.getByTestId('report');
  await expect(cards).toHaveCount(12);
  // Nothing on the real page is unread: every key was carried.
  await expect(page.locator('[data-unread="true"]')).toHaveCount(0);
  // seedOrg makes exactly one production; the summary card counts productions.
  await expect(page.getByTestId('report-count-summary')).toHaveText('1 exists');
  await expect(page.getByTestId('report-count-po')).toHaveText('0 exist');
});
