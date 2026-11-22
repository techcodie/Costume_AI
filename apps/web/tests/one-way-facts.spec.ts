/**
 * ══ ONE WAY TO SHOW EACH KIND OF FACT, ON THE EIGHT HUBS (Update 5, Prompt 15h) ══
 *
 * Every hub page is rendered. On each:
 *   - every money figure the page marks (the Connected rail's totals) carries
 *     its currency, and figures in two currencies are never added together;
 *   - every date the page marks (`<time>`) reads in the shared format —
 *     "18 Nov 2026" or "18 Nov 2026, 14:05 IST" — never an ISO string.
 *
 * Not vacuous: the money check asserts it found figures in both currencies
 * before checking them.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';
import { seedHubs } from './hub-seed';

const SHARED_DATE = /^(since )?\d{1,2} [A-Z][a-z]{2} \d{4}(, \d{2}:\d{2} IST)?$/;
const CURRENCY = /^(₹|\$|€|£|[A-Z]{3}\s)/;

async function checkPage(page: Page, url: string, hub: string): Promise<string[]> {
  await page.goto(url);
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', hub);
  await expect(page.getByTestId('connected').locator('[data-section]').first()).toBeVisible();
  const money = await page.locator('.conn__total dd').allTextContents();
  for (const m of money) if (m !== '—') expect(m.trim(), `${url}: a money figure without its currency`).toMatch(CURRENCY);
  const dates = await page.locator('time').allTextContents();
  for (const d of dates) expect(d.trim(), `${url}: a date not in the shared format`).toMatch(SHARED_DATE);
  return money.filter((m) => m !== '—');
}

test('money carries its currency and dates read one way, on every hub', async ({ page, context }) => {
  const org = await seedOrg('one-way-facts');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(context, org);
  const made = await page.request.post(`/api/characters/${s.vesna}/costumes`, { data: { name: 'Wedding', sceneId: s.scenes[1] } });
  expect(made.status()).toBe(201);
  const costume = (await made.json() as { id: string }).id;
  // Two currencies on this costume's ledger and this workshop's payments.
  const db = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const key = (await db<{ scene_key: string }[]>`select scene_key from costumes where id = ${costume}`)[0]?.scene_key ?? '';
    await db`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by, vendor_id, reference) values
      (${org.orgId}, ${s.script}, ${`c:VESNA:${key}`}, 120000, 'INR', '2026-11-01', ${org.userId}, ${s.vendor}, 'INV-1'),
      (${org.orgId}, ${s.script}, ${`c:VESNA:${key}`}, 3000, 'USD', '2026-11-02', ${org.userId}, ${s.vendor}, 'INV-2')`;
  } finally {
    await db.end({ timeout: 5 });
  }

  const found: string[] = [];
  found.push(...await checkPage(page, `/projects/${org.projectId}`, 'production'));
  found.push(...await checkPage(page, `/characters/${s.vesna}`, 'character'));
  found.push(...await checkPage(page, `/actors/${s.performer}`, 'performer'));
  found.push(...await checkPage(page, `/characters/${s.vesna}/costumes/${costume}/sheet`, 'costume'));
  found.push(...await checkPage(page, `/vendors/${s.vendor}`, 'vendor'));
  found.push(...await checkPage(page, `/tailor-requests/${s.request}`, 'tailor-request'));
  found.push(...await checkPage(page, `/moodboards?board=${s.board}`, 'moodboard'));
  found.push(...await checkPage(page, `/measurements/specs/${s.spec}`, 'specification'));
  // Not vacuous: both currencies were shown, each as itself.
  expect(found.some((m) => m.startsWith('₹')), 'no rupee figure was found on any hub').toBe(true);
  expect(found.some((m) => m.startsWith('$')), 'no dollar figure was found on any hub').toBe(true);
});
