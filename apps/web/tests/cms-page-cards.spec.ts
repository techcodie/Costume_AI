/**
 * SIR'S PROFILE CARDS (14 December, 0216) — the design chosen in the CMS is
 * what the real page draws. Fresh orgs; the admin is made by SQL as
 * cms-site.spec.ts does.
 *
 * Asserted where a user reads it: an admin restyles the Design Studio
 * library's cards (a title colour, the button hidden), sees it on the real
 * card in the CMS, saves; a member of another studio opening the library sees
 * that card with that title colour and without its button. Reset design gives
 * the member the page's own card again.
 *
 * The design is the platform's, shared by every test: it is reset whatever
 * happens.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const RED = 'rgb(170, 0, 0)';

test('a card design saved in the CMS is what the Design Studio library draws for another studio', async ({ page, context, browser }) => {
  const a = await seedOrg('cms-pcards');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const title = `Pleat study ${randomUUID().slice(0, 8)}`;
  const [row] = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_designs (title, category, price_rupees, status, created_by) values (${title}, 'Style board', 0, 'Published', ${a.userId}::uuid) returning id`);
  const id = row?.id ?? '';
  await useSession(context, a);
  const member = await browser.newContext();
  try {
    await page.goto('/admin/pcards');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('pk').locator('[data-tab="ds"]').click();
    await page.getByTestId('pk-pick').selectOption(id);
    const staged = page.getByTestId('pk-stage').locator(`[data-testid="design-card"][data-design="${id}"]`);
    await expect(staged).toHaveCount(1);
    await expect(staged.locator('h4')).not.toHaveCSS('color', RED);

    await page.getByTestId('pk-tc').fill('#aa0000');
    // His switch draws the box over a 0×0 input, so it is clicked where a person clicks it: on the switch.
    const part = page.getByTestId('pk-part-button');
    await expect(part.getByRole('checkbox')).toBeChecked();
    await part.locator('label').click();
    await expect(part.getByRole('checkbox')).not.toBeChecked();
    await expect(staged.locator('h4')).toHaveCSS('color', RED);
    await expect(staged.getByTestId('design-download')).toBeHidden();
    await expect(page.getByTestId('pk-unsaved')).toBeVisible();
    await page.getByTestId('pk-save').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved.' })).toHaveCount(1);
    const saved = await withOwner(async (sql) => sql<{ design: unknown }[]>`select design from cms_page_card_designs where page = 'ds'`);
    expect(saved).toEqual([{ design: { tc: '#aa0000', hide: ['button'] } }]);

    await useSession(member, await seedOrg('cms-pcards-member'));
    const mp = await member.newPage();
    await mp.goto('/design-library');
    const card = mp.locator(`[data-testid="design-card"][data-design="${id}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator('h4')).toHaveCSS('color', RED);
    await expect(card.getByTestId('design-download')).toBeHidden();

    await page.getByTestId('pk-reset').click();
    await page.getByTestId('cms-confirm-yes').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Design reset' })).toHaveCount(1);
    await mp.reload();
    await expect(card).toHaveCount(1);
    await expect(card.locator('h4')).not.toHaveCSS('color', RED);
    await expect(card.getByTestId('design-download')).toBeVisible();
    await expect(mp.getByTestId('page-cards')).toHaveCount(0);
  } finally {
    await member.close();
    await withOwner(async (sql) => {
      await sql`delete from cms_page_card_designs where page = 'ds'`;
      await sql`delete from cms_designs where id = ${id}::uuid`;
    });
  }
});
