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
 * His Sections (0218), asserted the same way: in the CMS's Sections view an
 * admin adds a section of their own after the Name band (its text typed key
 * by key, with a card detail in it), renames it, hides the Tag band, moves the
 * new section up, drags the price above the name, gives the name a
 * background, and saves; the member's library card draws exactly those bands
 * in that order, the hidden one not at all, the text filled with that card's
 * own title, and none of the CMS's outlines. Bands are found by their ids
 * (data-band), never by their text or place. A Shop design with sections is
 * drawn by the Shop's own product card too, the other way a card is drawn.
 *
 * Each design is the platform's, shared by every test: it is reset whatever
 * happens.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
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

const bandsOf = (card: import('@playwright/test').Locator) => card.locator('[data-band]').evaluateAll((els) => els.map((e) => e.getAttribute('data-band')));

test("sections built in the CMS are the bands the Design Studio library draws for another studio", async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const a = await seedOrg('cms-pcards-sec');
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
    // Without sections the card is drawn as it always was: no bands of ours in it.
    await expect(staged.locator('[data-band]')).toHaveCount(0);

    await page.getByTestId('pk-mode-sections').click();
    await expect(staged.getByTestId('pcs-chip')).toHaveCount(6);
    await expect.poll(() => bandsOf(staged)).toEqual(['photo', 'tag', 'title', 'sub', 'price', 'button']);

    // His "Add a section": a name, where it goes (offered by id), the first thing inside.
    await page.getByTestId('pk-sec-add').click();
    await page.getByTestId('pk-as-name').fill('Fitting note');
    await page.getByTestId('pk-as-after').selectOption('title');
    await page.getByTestId('pk-as-first').selectOption('text');
    await page.getByTestId('pk-add-section-go').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Section added' })).toHaveCount(1);
    const panel = page.getByTestId('pk-sec-panel');
    await expect(panel).toHaveAttribute('data-sec', /^x[a-z0-9]{8}$/);
    const sid = await panel.getAttribute('data-sec') ?? '';
    await expect.poll(() => bandsOf(staged)).toEqual(['photo', 'tag', 'title', sid, 'sub', 'price', 'button']);

    // Typed key by key: a field that lost its focus on the first key would hold one character.
    const text = panel.getByTestId('pk-blk-v');
    await text.fill('');
    await text.pressSequentially('Made for {title}');
    await expect(text).toHaveValue('Made for {title}');
    // The band carries his chip and "+ Add a section here" in this view, so the text line is read on its own.
    await expect(staged.locator(`[data-band="${sid}"] .pcs-tx`)).toHaveText(`Made for ${title}`);
    // The name is typed key by key from empty too: the row and the chip are keyed by the section's id, not its name.
    const name = panel.getByTestId('pk-sec-name');
    await name.fill('');
    await name.pressSequentially('Fitting note card');
    await expect(name).toHaveValue('Fitting note card');
    await expect(page.locator(`[data-testid="pk-sec-row"][data-sec="${sid}"]`)).toContainText('Fitting note card (yours)');

    await page.locator('[data-testid="pk-sec-row"][data-sec="tag"]').getByTestId('pk-sec-hide').click();
    await expect(staged.locator('[data-band="tag"]')).toContainText('Hidden section');
    await page.getByTestId('pk-sections').getByRole('button', { name: 'Move Fitting note card up', exact: true }).click();
    await expect.poll(() => bandsOf(staged)).toEqual(['photo', 'tag', sid, 'title', 'sub', 'price', 'button']);
    // His drag: the price's grip dropped on the top half of the Name band puts it just above.
    await staged.locator('[data-band="price"]').getByTestId('pcs-grip').dragTo(staged.locator('[data-band="title"]'), { targetPosition: { x: 40, y: 4 } });
    await expect.poll(() => bandsOf(staged)).toEqual(['photo', 'tag', sid, 'price', 'title', 'sub', 'button']);

    await page.locator('[data-testid="pk-sec-row"][data-sec="title"]').click();
    await expect(panel).toHaveAttribute('data-sec', 'title');
    await panel.getByTestId('pk-sec-bg').fill('#fff1d6');
    await expect(staged.locator('[data-band="title"]')).toHaveCSS('background-color', 'rgb(255, 241, 214)');

    await page.getByTestId('pk-save').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved.' })).toHaveCount(1);
    const saved = await withOwner(async (sql) => sql<{ design: unknown }[]>`select design from cms_page_card_designs where page = 'ds'`);
    expect(saved).toEqual([{ design: { sec: {
      order: ['photo', 'tag', sid, 'price', 'title', 'sub', 'button'],
      hide: { tag: true },
      st: { title: { bg: '#fff1d6' } },
      custom: [{ id: sid, name: 'Fitting note card', blocks: [{ t: 'text', v: 'Made for {title}', sz: 13, col: '#666666' }] }],
    } } }]);

    await useSession(member, await seedOrg('cms-pcards-sec-member'));
    const mp = await member.newPage();
    await mp.goto('/design-library');
    const card = mp.locator(`[data-testid="design-card"][data-design="${id}"]`);
    await expect(card).toHaveCount(1);
    await expect.poll(() => bandsOf(card)).toEqual(['photo', sid, 'price', 'title', 'sub', 'button']);
    await expect(card.locator(`[data-band="${sid}"]`)).toHaveText(`Made for ${title}`);
    await expect(card.locator('[data-band="title"]')).toHaveCSS('background-color', 'rgb(255, 241, 214)');
    await expect(card.locator('[data-band="title"] h4')).toHaveText(title);
    await expect(card.getByTestId('design-download')).toBeVisible();
    await expect(card.getByTestId('pcs-chip')).toHaveCount(0);

    await page.getByTestId('pk-reset').click();
    await page.getByTestId('cms-confirm-yes').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Design reset' })).toHaveCount(1);
    await mp.reload();
    await expect(card).toHaveCount(1);
    await expect(card.locator('h4')).toHaveText(title);
    await expect(card.locator('[data-band]')).toHaveCount(0);
  } finally {
    await member.close();
    await withOwner(async (sql) => {
      await sql`delete from cms_page_card_designs where page = 'ds'`;
      await sql`delete from cms_designs where id = ${id}::uuid`;
    });
  }
});

test("a Shop design's sections are drawn by the Shop's own product card", async ({ page, context }) => {
  const org = await seedOrg('cms-pcards-shop');
  await useSession(context, org);
  const tag = randomUUID().slice(0, 8);
  const brand = `Loom and Lore ${tag}`;
  const ids = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, channel, instagram, created_by)
      values (${brand}, 'budding_designer', 'verified', 'instagram', 'loom.and.lore', ${org.userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${b?.id ?? ''}::uuid, ${`Silk stole ${tag}`}, 'Accessories', 220000, 5, 'ready_to_ship', 'live', ${org.userId}::uuid) returning id`;
    return { brand: b?.id ?? '', product: p?.id ?? '' };
  });
  const design = { sec: {
    order: ['title', 'photo', 'xshop1234', 'price', 'seller'], hide: { mtm: true },
    custom: [{ id: 'xshop1234', name: 'Maker line', blocks: [{ t: 'text', v: 'Made by {seller} for {price}' }] }],
  } };
  await withOwner(async (sql) => { await sql`insert into cms_page_card_designs (page, design) values ('shop', ${JSON.stringify(design)}::text::jsonb)`; });
  try {
    await page.goto('/shop?tab=all');
    await pageReady(page);
    const card = page.locator(`[data-testid="shop-card"][data-prod="${ids.product}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('shop-card-price')).toHaveText('₹2,200');
    await expect.poll(() => bandsOf(card)).toEqual(['title', 'photo', 'xshop1234', 'price', 'seller']);
    await expect(card.locator('[data-band="xshop1234"]')).toHaveText(`Made by ${brand} for ₹2,200`);
    await expect(card.locator('[data-band="seller"]')).toContainText(brand);
  } finally {
    await withOwner(async (sql) => {
      await sql`delete from cms_page_card_designs where page = 'shop'`;
      await sql`delete from cms_shop_products where id = ${ids.product}::uuid`;
      await sql`delete from cms_brands where id = ${ids.brand}::uuid`;
    });
  }
});
