/**
 * SIZE UNIVERSE (preview36 `size-universe`; D21) — Update 5, Prompt 13f.
 *
 * What is asserted, in a fresh organisation:
 *   - it sits in My Space right after Sizes & Measurements in the inventory
 *     (lib/nav.ts), in Resources right after Tailor Network in a designer's
 *     side menu (sir's 7 December file), and every role sees it, a tailor too;
 *   - the banner is "Size guides · Body types · Conversions";
 *   - every table shown names its source: the count of sources equals the
 *     count of tables, and every listed table has a name, number and year.
 *     NO table is shipped today (lib/size-systems.ts says why), so the page
 *     must say so — that notice is the non-vacuous half of this check;
 *   - the body types and kinds of measurement are the app's own, counted
 *     against the modules that define them;
 *   - your cast's sizes list every character, a measured one with its sizes
 *     and an unmeasured one as "Not measured yet", each linking to its
 *     character by id, and the production filter narrows the list.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { BODY_TYPES } from '../lib/body-types';
import { GROUPS } from '../lib/nav';
import { SIZE_TABLES, hasSource } from '../lib/size-systems';
import { seedOrg, signToken, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('Size Universe: in every role’s menu, where sir puts it; its tables name their sources; the cast’s sizes are the records', async ({ page, context, browser }) => {
  // Every table that is listed names its standard: name, number and year.
  for (const t of SIZE_TABLES) expect(hasSource(t), `${t.id} has no complete source`).toBe(true);

  const items = GROUPS.find((g) => g.label === 'My Space')?.items.map((i) => i.key) ?? [];
  expect(items.indexOf('size-universe'), 'Size Universe follows Sizes & Measurements').toBe(items.indexOf('sizes') + 1);

  const org = await seedOrg('size-universe');
  await useSession(context, org);
  const w = await withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id ?? '';
    const second = await one(sql<{ id: string }[]>`insert into projects (org_id, title, created_at) values (${org.orgId}::uuid, 'size-universe Second', now() + interval '1 minute') returning id`);
    const vesna = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 5) returning id`);
    const dragutin = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'DRAGUTIN', 'Dragutin', 2) returning id`);
    const elsewhere = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${second}::uuid, 'VESNA', 'Vesna') returning id`);
    await sql`insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, hips_cm, shoe_size, body_type)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 168.5, 88, 70, 96, '38 EU', 'Curvy')`;
    return { second, vesna, dragutin, elsewhere };
  });

  await page.goto('/size-universe');
  await expect(page.getByTestId('size-universe')).toBeVisible();
  // The teacher's Size Universe (2 December 2026) opens the page, and the three parts follow it.
  await expect(page.getByTestId('hb-size').getByRole('heading', { level: 1 })).toHaveText('Size Universe');
  // Both are waited on first: the order read below is one-shot.
  await expect(page.getByTestId('size-systems')).toBeAttached();
  expect(await page.evaluate(() => {
    const his = document.querySelector('[data-testid="hb-size"]');
    const systems = document.querySelector('[data-testid="size-systems"]');
    return his !== null && systems !== null && (his.compareDocumentPosition(systems) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }), 'his charts come before the size systems').toBe(true);
  await expect(page.getByTestId('nav-size-universe')).toHaveAttribute('aria-current', 'page');
  // In the sidebar as drawn. A designer's side menu is sir's (lib/studio.ts), and his 7 December menu moves Size
  // Universe from My Space to Resources, right after Tailor Network. The other roles' lists (lib/nav.ts, checked
  // above) keep it after Sizes & Measurements.
  const order = await page.locator('[data-testid^="nav-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(order.indexOf('nav-vendors')).toBeGreaterThanOrEqual(0);
  expect(order.indexOf('nav-size-universe')).toBe(order.indexOf('nav-vendors') + 1);
  // One page heading: his.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Size Universe');

  // Tables and their sources: the same count. None is shipped, and the page says so.
  const shown = page.getByTestId('size-table');
  await expect(page.getByTestId('size-systems')).toBeVisible();
  await expect(shown).toHaveCount(SIZE_TABLES.length);
  await expect(page.getByTestId('size-table-source')).toHaveCount(SIZE_TABLES.length);
  await expect(page.getByTestId('size-systems-none')).toHaveCount(SIZE_TABLES.length === 0 ? 1 : 0);

  // Body shapes: the app's own body types, every one.
  await expect(page.getByTestId('body-type')).toHaveCount(BODY_TYPES.length);
  for (const t of BODY_TYPES) await expect(page.locator(`[data-testid="body-type"][data-type="${t.id}"]`)).toContainText(t.displayName);
  await expect(page.locator('[data-testid="measurement-kind"][data-kind="circumference"]')).toContainText('Bust');

  // Your cast's sizes: every character, measured or not, linked by id.
  const rows = page.getByTestId('size-cast-row');
  await expect(rows).toHaveCount(3);
  const vesnaRow = page.locator(`[data-testid="size-cast-row"][data-character="${w.vesna}"]`);
  await expect(vesnaRow).toHaveAttribute('data-measured', 'true');
  await expect(vesnaRow).toContainText('168.5 cm');
  await expect(vesnaRow).toContainText('38 EU');
  await expect(vesnaRow.getByTestId('size-cast-link')).toHaveAttribute('href', `/characters/${w.vesna}`);
  const dragutinRow = page.locator(`[data-testid="size-cast-row"][data-character="${w.dragutin}"]`);
  await expect(dragutinRow.getByTestId('size-cast-unmeasured')).toHaveText('Not measured yet');
  // The filter: the second production alone.
  await page.getByTestId('size-cast-filter').selectOption(w.second);
  await expect(rows).toHaveCount(1);
  await expect(page.locator(`[data-testid="size-cast-row"][data-character="${w.elsewhere}"]`)).toBeVisible();

  // Every role sees it: a tailor's sidebar too.
  const tailor = await withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona) values (${`tailor-${randomBytes(4).toString('hex')}@sizes.e2e`}, 'Tara', 'tailor') returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'designer')`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  });
  const tailorContext = await browser.newContext();
  try {
    await useSession(tailorContext, tailor);
    const tailorPage = await tailorContext.newPage();
    await tailorPage.goto('/tailor-requests');
    await expect(tailorPage.getByTestId('nav-size-universe')).toHaveAttribute('href', '/size-universe');
  } finally {
    await tailorContext.close();
  }
});
