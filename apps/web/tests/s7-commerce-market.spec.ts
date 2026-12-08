/**
 * SIR'S 7 DECEMBER MARKETPLACE (0178): one studio lists a piece to rent through his "List an item", another studio
 * books it on his calendar, the seller accepts, and a third studio sees those dates struck through and cannot book
 * them. Every write is read back from the database; the money on screen is checked against the database's own
 * rule (app.market_rental_rules()) and the listing's stored day rate and deposit. Rows are found by identity
 * (data-item, data-day, data-booking), text fields are typed more than one character, and every read waits.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Rupees as his page writes them: Indian grouping, paise only when there are some. */
const inr = (minor: number): string => {
  const r = minor / 100;
  const whole = Number.isInteger(r);
  return `₹${r.toLocaleString('en-IN', { maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 })}`;
};

/**
 * His calendar opens on today's month (the server's today, app.cms_today()); a later day is that many months'
 * "Next month" away. The calendar is waited for before anything in it is read: it renders when the listing's own
 * fetch resolves, and a count taken before that is a read of nothing.
 */
function calendarOf(page: Page, today: string): { pick: (day: string) => Promise<void>; cell: (day: string) => Promise<Locator> } {
  let shown = 0;
  const offset = (day: string): number => (Number(day.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(today.slice(5, 7));
  const cell = async (day: string): Promise<Locator> => {
    await expect(page.getByTestId('market-calendar')).toBeVisible();
    const want = offset(day);
    while (shown < want) { await page.getByRole('button', { name: 'Next month' }).click(); shown += 1; }
    while (shown > want) { await page.getByRole('button', { name: 'Previous month' }).click(); shown -= 1; }
    const found = page.locator(`[data-testid="market-calendar"] [data-day="${day}"]`);
    await expect(found).toBeVisible();
    return found;
  };
  return { cell, pick: async (day: string) => { await (await cell(day)).click(); } };
}

test('list a piece to rent; another studio books it; accepted dates are struck through for a third', async ({ browser }) => {
  test.setTimeout(180_000);
  const seller = await seedOrg('s7-market-seller');
  const renter = await seedOrg('s7-market-renter');
  const third = await seedOrg('s7-market-third');
  const [t] = await withOwner((sql) => sql<{ today: string; d: string; rules: { minDays: number; coverPercent: number } }[]>`
    select to_char(app.cms_today(), 'YYYY-MM-DD') as today, to_char(app.cms_today() + 20, 'YYYY-MM-DD') as d, app.market_rental_rules() as rules`);
  const today = t?.today ?? '';
  const start = t?.d ?? '';
  const end = await withOwner(async (sql) => (await sql<{ d: string }[]>`select to_char(${start}::date + 2, 'YYYY-MM-DD') as d`)[0]?.d ?? '');
  const rules = t?.rules ?? { minDays: 2, coverPercent: 6 };

  // ── the seller lists a piece to rent, with his form ──
  const sellerContext = await browser.newContext();
  const sp = await sellerContext.newPage();
  await useSession(sellerContext, seller);
  await sp.goto('/marketplace?sell=1');
  await pageReady(sp);
  await expect(sp.getByTestId('market-form')).toBeVisible();
  await sp.getByTestId('market-form-mode-rent').click();
  await expect(sp.getByTestId('market-form-mode-rent')).toHaveAttribute('aria-pressed', 'true');
  await sp.getByTestId('market-form-title').pressSequentially('Mughal court angarkha', { delay: 10 });
  await sp.getByTestId('market-form-category').selectOption('royal');
  await sp.getByTestId('market-form-size').pressSequentially('Free size', { delay: 10 });
  await sp.getByTestId('market-form-city').pressSequentially('Chennai', { delay: 10 });
  await sp.getByTestId('market-form-description').pressSequentially('Silk with zari, worn once.', { delay: 5 });
  await sp.getByTestId('market-form-rent').fill('2230');
  await sp.getByTestId('market-form-deposit').fill('7100');
  await sp.getByTestId('market-form-seller').pressSequentially('Heritage Wardrobe', { delay: 10 });
  // Without the terms ticked, his sentence, and nothing is written.
  await sp.getByTestId('market-form-submit').click();
  await expect(sp.getByTestId('market-form-error')).toHaveText('Please confirm the terms.');
  expect((await withOwner((sql) => sql`select id from market_listings where org_id = ${seller.orgId}::uuid`)).length).toBe(0);
  await sp.getByTestId('market-form-agree').check();
  await sp.getByTestId('market-form-submit').click();
  // The review switch is off by default, so it goes live, and the page says Listed rather than "sent for review".
  await expect(sp.getByTestId('market-done')).toContainText('Listed');
  const [listing] = await withOwner((sql) => sql<{ id: string; price_minor: string; deposit_minor: string; offer: string; shop_name: string; category: string }[]>`
    select id, price_minor::text, deposit_minor::text, offer, shop_name, category from market_listings where org_id = ${seller.orgId}::uuid`);
  expect(listing).toMatchObject({ price_minor: '223000', deposit_minor: '710000', offer: 'rent', shop_name: 'Heritage Wardrobe', category: 'royal' });
  const [pub] = await withOwner((sql) => sql<{ id: string; review: string }[]>`select id, review from public_listings where listing_id = ${listing?.id ?? ''}::uuid`);
  expect(pub?.review).toBe('approved');
  const key = `pub.${pub?.id ?? ''}`;

  // ── another studio finds it and books three days, with damage cover ──
  const renterContext = await browser.newContext();
  const rp = await renterContext.newPage();
  await useSession(renterContext, renter);
  await rp.goto('/marketplace?view=browse');
  await pageReady(rp);
  const card = rp.locator(`[data-testid="market-card"][data-item="${key}"]`);
  await expect(card).toContainText('Mughal court angarkha');
  await expect(card.getByTestId('market-card-price')).toHaveText('₹2,230');
  await card.click();
  await expect(rp.locator(`[data-testid="market-item"][data-item="${key}"]`)).toBeVisible();
  const renterCalendar = calendarOf(rp, today);
  // One day is under his minimum: Request to book stays off.
  await renterCalendar.pick(start);
  await renterCalendar.pick(start);
  await expect(rp.getByTestId('market-book')).toBeDisabled();
  await expect(rp.getByTestId('market-box')).toContainText(`Minimum rental is ${rules.minDays} days.`);
  // A third click starts the span again; the end date closes it.
  await renterCalendar.pick(start);
  await renterCalendar.pick(end);
  await expect(rp.getByTestId('market-book')).toBeEnabled();
  await rp.getByTestId('market-cover').check();
  const fee = 3 * 223000;
  const cover = Math.round((fee * rules.coverPercent) / 100);
  await expect(rp.getByTestId('market-total')).toHaveText(inr(fee + cover + 710000));
  await rp.getByTestId('market-booking-note').pressSequentially('For a three-day shoot.', { delay: 5 });
  await rp.getByTestId('market-book').click();
  await expect(rp.getByTestId('market-booked')).toContainText('No payment is taken here');
  const [booking] = await withOwner((sql) => sql<{ id: string; status: string; days: number; fee_minor: string; cover_minor: string; total_minor: string; message: string }[]>`
    select id, status, days, fee_minor::text, cover_minor::text, total_minor::text, message from listing_bookings where listing_id = ${listing?.id ?? ''}::uuid`);
  expect(booking).toMatchObject({ status: 'requested', days: 3, fee_minor: String(fee), cover_minor: String(cover), total_minor: String(fee + cover + 710000), message: 'For a three-day shoot.' });

  // ── a message to the seller is an enquiry of its kind ──
  await rp.getByTestId('market-message').click();
  await rp.getByTestId('market-ask-text').pressSequentially('Is the hem original?', { delay: 5 });
  await rp.getByTestId('market-ask-send').click();
  await expect.poll(async () => (await withOwner((sql) => sql<{ kind: string }[]>`select kind from listing_enquiries where enquirer_org_id = ${renter.orgId}::uuid`)).map((r) => r.kind)).toEqual(['message']);

  // ── the seller accepts it from the listing ──
  await sp.goto(`/marketplace?item=own.${listing?.id ?? ''}`);
  await pageReady(sp);
  const request = sp.locator(`[data-testid="market-requests"] [data-booking="${booking?.id ?? ''}"]`);
  await expect(request).toHaveAttribute('data-status', 'requested');
  await request.getByTestId('market-accept').click();
  await expect(request).toHaveAttribute('data-status', 'accepted');
  expect((await withOwner((sql) => sql<{ status: string }[]>`select status from listing_bookings where id = ${booking?.id ?? ''}::uuid`))[0]?.status).toBe('accepted');

  // ── a third studio sees those days struck through and cannot ask for them ──
  const thirdContext = await browser.newContext();
  const tp = await thirdContext.newPage();
  await useSession(thirdContext, third);
  await tp.goto(`/marketplace?item=${key}`);
  await pageReady(tp);
  const bookedCell = await calendarOf(tp, today).cell(start);
  await expect(bookedCell).toHaveAttribute('data-booked', 'true');
  await expect(bookedCell).toBeDisabled();
  // Asked through the API anyway, the server refuses the overlap by its sentence.
  const refused = await tp.request.post('/api/market/bookings', { data: { key, startsOn: start, endsOn: end } });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe('Those dates are already booked.');
  expect((await withOwner((sql) => sql`select id from listing_bookings where booker_org_id = ${third.orgId}::uuid`)).length).toBe(0);

  await Promise.all([sellerContext.close(), renterContext.close(), thirdContext.close()]);
});

test('his rental terms come from the stored rule, and his My listings shows the person’s own', async ({ page, context }) => {
  const org = await seedOrg('s7-market-terms');
  await useSession(context, org);
  const [rules] = await withOwner((sql) => sql<{ v: { minDays: number; coverPercent: number; freeCancelHours: number } }[]>`select app.market_rental_rules() as v`);
  await withOwner((sql) => sql`insert into market_listings (org_id, title, price_minor, currency, category, status, offer, deposit_minor, created_by)
    values (${org.orgId}::uuid, 'Victorian bustle gown', 150000, 'INR', 'period', 'draft', 'rent', 500000, ${org.userId}::uuid)`);
  await page.goto('/marketplace');
  await pageReady(page);
  await page.getByTestId('market-terms').click();
  const terms = page.getByTestId('market-terms-list');
  await expect(terms).toContainText(`Minimum rental is ${rules?.v.minDays ?? 0} days.`);
  await expect(terms).toContainText(`${rules?.v.coverPercent ?? 0}% of the rental fee`);
  await expect(terms).toContainText('No payment is taken on CostumeAI yet');
  await page.keyboard.press('Escape');
  await page.getByTestId('market-mine').click();
  await expect(page.getByTestId('market-mine-list')).toContainText('Victorian bustle gown');
  await expect(page.getByTestId('market-mine-list')).toContainText('draft');
});
