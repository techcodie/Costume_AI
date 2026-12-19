/**
 * A PAGE IN LIVE EDITING DOES NOTHING BUT TAKE ITS WORDS (components/site/Words.tsx useInertPage, lib/site-words.ts
 * guardEvent) — and Live editing says so when the page in its frame stops being the page being edited.
 *
 * Asserted where it shows:
 *   - in the Shop, opened in Live editing, the order button never hears a press, its address field takes no typing,
 *     and no order is made; the text inside the button types (more than one character) without pressing it; a tab
 *     and a card marked as only changing what is shown still work, so the words behind them can be reached;
 *   - in the Marketplace, a link is never followed; "My listings" and its dialog's title are one text, so typed over
 *     on the opener the dialog reads it, and once published a visitor's dialog is NAMED by it too;
 *   - a page that reloads in the frame is said to have left edit mode, with the typing it lost, and reopens; a save
 *     the page does not answer gives the buttons back within its time and says nothing was saved;
 *   - the Movie Merchandise tabs read the words /merchandise published on every page that draws them, and a saved
 *     text the frame does not draw is said to be "not shown in this view", not gone.
 *
 * What the page itself hears is read from a listener of the page's own (in the document, so after the guard on the
 * window); a press that is refused never reaches it. Every refusal is followed by a press that is let through and
 * waited for, so a refusal is read after the page has heard everything before it: events reach it in order.
 * Texts are found by their key (lib/site-words.ts textKey), controls by their test ids, never by words or position.
 */
import { expect, test, type FrameLocator } from '@playwright/test';

import { SILENT_LINE, leftLine, textKey, unshownLine } from '../lib/site-words';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Every click, key, typing and change the page's own document hears, as `type:what` (a link's address, else the nearest test id). */
async function listen(frame: FrameLocator): Promise<() => Promise<string[]>> {
  await frame.locator('html').evaluate(() => {
    const w = window as unknown as { heard: string[] };
    w.heard = [];
    for (const type of ['click', 'submit', 'keydown', 'input', 'change']) {
      document.addEventListener(type, (e) => {
        const t = e.target instanceof Element ? e.target : null;
        const what = t?.closest('a[href]')?.getAttribute('href') ?? t?.closest('[data-testid]')?.getAttribute('data-testid') ?? '';
        w.heard.push(`${e.type}:${what}`);
      }, true);
    }
  });
  return () => frame.locator('html').evaluate(() => [...(window as unknown as { heard: string[] }).heard]);
}

async function admin(label: string): Promise<{ userId: string; seeded: Awaited<ReturnType<typeof seedOrg>> }> {
  const seeded = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${seeded.userId}::uuid`; });
  return { userId: seeded.userId, seeded };
}

async function pageId(slug: string): Promise<string> {
  const rows = await withOwner(async (sql) => sql<{ id: string }[]>`select id::text as id from cms_pages where slug = ${slug}`);
  const id = rows[0]?.id ?? '';
  expect(id, `the CMS page "${slug}" exists`).not.toBe('');
  return id;
}

test('in Live editing the Shop orders nothing, takes no typing in its fields, and its button’s text types without pressing it', async ({ page, context }) => {
  test.setTimeout(180_000);
  const { userId, seeded } = await admin('cms-live-inert-shop');
  const tag = Math.random().toString(36).slice(2, 8);
  const product = await withOwner(async (sql) => {
    const [br] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by)
      values (${`Inert Ateliers ${tag}`}, 'brand', 'verified', ${userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${br?.id ?? ''}::uuid, ${`Gota trim ${tag}`}, 'Accessories', 90000, 5, 'ready_to_ship', 'live', ${userId}::uuid) returning id`;
    return p?.id ?? '';
  });
  expect(product).not.toBe('');
  // -1 when the count cannot be read, which the assertion below refuses.
  const orders = async (): Promise<number> => (await withOwner(async (sql) => sql<{ n: number }[]>`
    select count(*)::int as n from cms_orders where user_id = ${userId}::uuid`))[0]?.n ?? -1;
  const buyWords = textKey('shop.product', 'Buy now · cash on delivery');

  await useSession(context, seeded);
  await page.goto(`/admin/live?page=${await pageId('shop')}`);
  const frame = page.frameLocator('[data-testid="lv-frame"]');
  await expect(frame.locator('[data-testid="words-editing"][data-page="shop"]')).toBeAttached();
  await expect(page.getByTestId('lv-state')).toHaveText(/^(Published|Draft)$/);
  const heard = await listen(frame);

  // A control that only changes what is shown works: Brands, then the product's card (both by the keyboard, so the
  // press lands on the control and not on a text inside it). The page hears them: the listener is live.
  await frame.getByTestId('shop-way-brands').press('Enter');
  await expect.poll(heard).toContain('click:shop-way-brands');
  await frame.locator(`[data-testid="shop-card"][data-prod="${product}"]`).press('Enter');
  const shown = frame.locator(`[data-testid="shop-product"][data-prod="${product}"]`);
  await expect(shown).toBeVisible();

  // Its own field takes no typing…
  const address = frame.getByTestId('shop-order-address');
  await address.pressSequentially('12 Film City Road');
  await expect(address).toHaveValue('');
  // …and its order button, pressed beside its text, is never pressed. The press lands in the middle of the button's
  // rounded left end: its box's corner is outside the pill, where the browser hands a click to the button's parent.
  const buy = frame.getByTestId('shop-buy');
  const buyBox = await buy.boundingBox();
  expect(buyBox, 'the order button has a box').not.toBeNull();
  const h = buyBox?.height ?? 0;
  await buy.click({ position: { x: h / 2, y: h / 2 } });

  // The button's text is a place to type: clicked and typed over, it changes, and the button is still not pressed.
  const buyText = frame.locator(`[data-testid="shop-buy"] [data-w="${buyWords}"]`);
  await expect(buyText).toHaveText('Buy now · cash on delivery');
  await buyText.click();
  await buyText.fill('');
  await buyText.pressSequentially('Order now');
  await buyText.press('Enter');
  await expect(buyText).toHaveText('Order now');
  await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');

  // A press that is let through, waited for: everything before it has been heard by now.
  await frame.getByTestId('shop-orders').press('Enter');
  await expect.poll(heard).toContain('click:shop-orders');
  const all = await heard();
  expect(all.filter((h) => h === 'click:shop-buy'), 'the order button heard a press').toEqual([]);
  expect(all.filter((h) => h.endsWith(':shop-order-address')), 'the address field heard typing').toEqual([]);
  await expect(shown).toBeAttached();
  await expect(frame.getByTestId('shop-order-said')).toHaveCount(0);
  expect(await orders()).toBe(0);
  await expect(frame.locator('[data-testid="words-editing"][data-page="shop"]')).toBeAttached();
  await expect(page.getByTestId('lv-lost')).toHaveCount(0);

  // Nothing typed here is kept.
  await page.getByTestId('lv-discard').click();
  await expect(buyText).toHaveText('Buy now · cash on delivery');
});

test('a dialog’s title is its opener’s text: typed over once, both read it, and a visitor’s dialog is named by it', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const { seeded } = await admin('cms-live-inert-market');
  const clear = async (): Promise<void> => { await withOwner(async (sql) => { await sql`delete from site_words where page = 'marketplace'`; }); };
  const stored = async (): Promise<Record<string, string> | undefined> =>
    (await withOwner(async (sql) => sql<{ words: Record<string, string> }[]>`select words from site_words where page = 'marketplace'`))[0]?.words;
  await clear();
  const mine = textKey('marketplace.nav', 'My listings');
  await useSession(context, seeded);
  const member = await browser.newContext();
  try {
    await page.goto(`/admin/live?page=${await pageId('marketplace')}`);
    const frame = page.frameLocator('[data-testid="lv-frame"]');
    const editing = frame.locator('[data-testid="words-editing"][data-page="marketplace"]');
    await expect(editing).toBeAttached();
    await expect(page.getByTestId('lv-state')).toHaveText(/^(Published|Draft)$/);
    const heard = await listen(frame);

    // A link is never followed while the page is edited. His ✕ Close: the nav's own links (Shop among them) are not
    // drawn below 1,250px (studio.css), and the frame is narrower than that. Pressed in its padding, inside its rounded
    // left end, so the press is the link's and not its word's (a word inside a link takes a press as a place to type).
    const close = frame.locator('.sv-mk-nav a.sv-mk-x[href="/studio/my-space"]');
    const closeBox = await close.boundingBox();
    expect(closeBox, 'the close link has a box').not.toBeNull();
    await close.click({ position: { x: 6, y: (closeBox?.height ?? 0) / 2 } });

    // The opener's text, typed over (more than one character): the opener is not pressed by it.
    const opener = frame.locator(`[data-testid="market-mine"] [data-w="${mine}"]`);
    await expect(opener).toHaveText('My listings');
    await opener.click();
    await opener.fill('');
    await opener.pressSequentially('Your pieces');
    await opener.press('Enter');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');
    const dialog = frame.locator('.sv-mk-md[role="dialog"]');
    await expect(dialog).toHaveCount(0);

    // Opened from the keyboard, the dialog's title is the same text, typed over the same.
    await frame.getByTestId('market-mine').press('Enter');
    await expect.poll(heard).toContain('click:market-mine');
    await expect(dialog).toHaveCount(1);
    await expect(dialog.locator(`h4 [data-w="${mine}"]`)).toHaveText('Your pieces');
    const all = await heard();
    expect(all.filter((h) => h === 'click:/studio/my-space'), 'the link was pressed').toEqual([]);
    await expect(editing).toBeAttached();
    await expect(page.getByTestId('lv-lost')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByTestId('lv-publish').click();
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    expect(await stored()).toEqual({ [mine]: 'Your pieces' });

    // A visitor reads it on the opener, and the dialog is named by it: its spoken name says what its title says.
    await useSession(member, await seedOrg('cms-live-inert-market-member'));
    const mp = await member.newPage();
    await mp.goto('/marketplace');
    await pageReady(mp);
    await expect(mp.getByTestId('market-mine')).toHaveText('Your pieces');
    await mp.getByTestId('market-mine').click();
    const named = mp.getByRole('dialog', { name: 'Your pieces' });
    await expect(named).toBeVisible();
    // The dialog's own title is its direct h4; the sections inside its body carry h4s of their own.
    await expect(named.locator(':scope > h4')).toHaveText('Your pieces');
    await expect(mp.locator('[data-w]')).toHaveCount(0);
  } finally {
    await member.close();
    await clear();
  }
});

test('a page that leaves edit mode is said, with what it lost, and reopens; a save it does not answer gives the buttons back', async ({ page, context }) => {
  test.setTimeout(180_000);
  const { seeded } = await admin('cms-live-inert-left');
  const clear = async (): Promise<void> => { await withOwner(async (sql) => { await sql`delete from site_words where page = 'innovations'`; }); };
  const stored = async (): Promise<{ words: Record<string, string>; draft: Record<string, string> | null } | undefined> =>
    (await withOwner(async (sql) => sql<{ words: Record<string, string>; draft: Record<string, string> | null }[]>`
      select words, draft from site_words where page = 'innovations'`))[0];
  await clear();
  const together = textKey('inn.close', 'Put together');
  await useSession(context, seeded);
  // A switch that makes a page deaf to Live editing. It must be in place before the page's own listener: for a
  // message on the window, listeners run in the order they were added, capturing or not, so one added afterwards
  // hears the message only after the page has answered it.
  await page.addInitScript(() => {
    window.addEventListener('message', (e) => {
      const m = e.data as { type?: unknown } | null;
      if ((window as unknown as { deaf?: boolean }).deaf === true && m !== null && typeof m === 'object' && typeof m.type === 'string' && m.type.startsWith('cms-words:')) {
        e.stopImmediatePropagation();
      }
    });
  });
  try {
    await page.goto(`/admin/live?page=${await pageId('innovations')}`);
    const frame = page.frameLocator('[data-testid="lv-frame"]');
    const text = frame.locator(`[data-testid="about-put-together"] [data-w="${together}"]`);
    await expect(frame.locator('[data-testid="words-editing"][data-page="innovations"]')).toBeVisible();
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    await expect(page.getByTestId('lv-lost')).toHaveCount(0);

    await text.fill('');
    await text.pressSequentially('Brought together');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');

    // The page stops hearing Live editing: Save draft is not waited on for ever, and nothing is saved.
    await frame.locator('html').evaluate(() => { (window as unknown as { deaf?: boolean }).deaf = true; });
    await page.getByTestId('lv-draft').click();
    const lost = page.getByTestId('lv-lost');
    await expect(lost).toHaveAttribute('data-why', 'silent', { timeout: 15_000 });
    await expect(lost).toContainText(SILENT_LINE);
    await expect(page.getByTestId('lv-draft')).toBeEnabled();
    expect(await stored()).toBeUndefined();

    // The page reloads in the frame: it is said to have left edit mode, with the change it lost, and nothing can be saved.
    await frame.locator('html').evaluate(() => { window.setTimeout(() => { window.location.reload(); }, 0); });
    await expect(lost).toHaveAttribute('data-why', 'left');
    await expect(lost).toContainText(leftLine(1));
    await expect(page.getByTestId('lv-state')).toHaveText('Left edit mode');
    await expect(page.getByTestId('lv-draft')).toBeDisabled();
    await expect(page.getByTestId('lv-publish')).toBeDisabled();

    // Reopened, it is the page being edited again, with the words it has.
    await page.getByTestId('lv-reopen').click();
    await expect(lost).toHaveCount(0);
    await expect(frame.locator('[data-testid="words-editing"][data-page="innovations"]')).toBeVisible();
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    await expect(text).toHaveText('Put together');
    await text.fill('');
    await text.pressSequentially('Brought together');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');
    await page.getByTestId('lv-draft').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved as draft' })).toHaveCount(1);
    expect(await stored()).toEqual({ words: {}, draft: { [together]: 'Brought together' } });
  } finally {
    await clear();
  }
});

test('the Movie Merchandise tabs read /merchandise’s published words on every page; a saved text not drawn is “not shown in this view”', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const { seeded } = await admin('cms-live-inert-merch');
  const clear = async (): Promise<void> => { await withOwner(async (sql) => { await sql`delete from site_words where page = 'merchandise'`; }); };
  await clear();
  const library = textKey('merchandise.tabs', 'My movie merchandise library');
  // A key of the page's that no view of it draws: what a text in a closed dialog or a later step looks like from here.
  const unseen = textKey('merchandise.later', 'A text drawn only in a later step');
  await withOwner(async (sql) => { await sql`insert into site_words (page, words, published_at)
    values ('merchandise', ${JSON.stringify({ [library]: 'Your merch library', [unseen]: 'Later words' })}::text::jsonb, now())`; });
  const member = await browser.newContext();
  try {
    await useSession(member, await seedOrg('cms-live-inert-merch-member'));
    const mp = await member.newPage();
    for (const path of ['/merchandise', '/merchandise/shop', '/merchandise/selected', '/merchandise/designs']) {
      await mp.goto(path);
      await pageReady(mp);
      await expect(mp.getByTestId('merch-tab-library'), path).toContainText('Your merch library');
      await expect(mp.getByTestId('merch-tab-library'), path).not.toContainText('My movie merchandise library');
    }

    await useSession(context, seeded);
    await page.goto(`/admin/live?page=${await pageId('merchandise')}`);
    const frame = page.frameLocator('[data-testid="lv-frame"]');
    await expect(frame.locator('[data-testid="words-editing"][data-page="merchandise"]')).toBeAttached();
    await expect(frame.locator(`[data-testid="merch-tab-library"] [data-w="${library}"]`)).toHaveText('Your merch library');
    const hint = page.getByTestId('lv-designed-hint');
    await expect(hint).toContainText(unshownLine(1));
    await expect(hint).not.toContainText('design’s words for it changed');
  } finally {
    await member.close();
    await clear();
  }
});
