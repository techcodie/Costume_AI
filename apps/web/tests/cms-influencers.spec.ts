/**
 * SIR'S 14 DECEMBER INFLUENCERS: the four full pages his file renders (0212; pages/Influencers.tsx).
 *
 *   - Registered influencers: Add influencer with channels and an application, the card it makes, Approve, the filter;
 *   - his Send: pick a script, Preview mail, Send; the mail is in the outbox and the brief on Briefs sent;
 *   - Influencer scripts: write one, Placeholder becomes Ready, Copy and Delete;
 *   - Influencer coupons: New coupon with a personal code, the live timer, Pause, Email with each person's own code;
 *   - Influencer conversions: figures computed from orders that carried a coupon, and Mark paid.
 *
 * Every row and card is found by its id (read from the database by a name minted here), never by position. Every
 * text field is typed a character at a time.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const tag = (): string => Math.random().toString(36).slice(2, 8);
const n = async (q: string): Promise<number> => withOwner(async (sql) => Number((await sql.unsafe<{ n: string }[]>(q))[0]?.n ?? '-1'));
const one = async (q: string): Promise<string> => withOwner(async (sql) => (await sql.unsafe<{ id: string }[]>(q))[0]?.id ?? '');

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Creator Desk' where id = ${org.userId}::uuid`; });
  return org;
}
async function openPage(page: Page, k: 'infl' | 'inscr' | 'incp' | 'incv'): Promise<void> {
  await page.goto(`/admin/${k}`);
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId(`cms-page-${k}`)).toBeVisible();
}
const toast = (page: Page, text: string) => page.getByTestId('cms-toast').filter({ hasText: text });
/** One influencer, written straight to the table: the pages after the first need someone to send to. */
const influencer = (name: string, email: string): Promise<string> => withOwner(async (sql) => (await sql<{ id: string }[]>`
  insert into cms_influencers (name, email, city, country, payout_method) values (${name}, ${email}, 'Mumbai', 'India', 'UPI') returning id`)[0]?.id ?? '');

test('Add influencer makes his card: channels, followers, engagement and the application; Approve decides it', async ({ page, context }) => {
  const boss = await admin('cms-infl-add');
  await useSession(context, boss);
  const t = tag();
  const name = `Vesna Petrovic ${t}`;
  const email = `vesna.${t}@creators.test`;
  await openPage(page, 'infl');
  await page.getByTestId('infl-add').click();
  const form = page.getByTestId('infl-form');
  await form.locator('#infl-f-name').pressSequentially(name);
  await form.locator('#infl-f-email').pressSequentially(email);
  await form.locator('#infl-f-city').pressSequentially('Mumbai');
  await form.locator('#infl-f-niche').selectOption('Costume history');
  await page.getByTestId('infl-f-add-channel').click();
  await page.getByTestId('infl-f-add-channel').click();
  // Typed a character at a time: a channel row keyed by what is being typed would lose focus after the first.
  await form.getByLabel('Instagram handle').pressSequentially('@vesna_wears');
  await form.getByLabel('Instagram followers').pressSequentially('30000');
  await form.getByLabel('Instagram engagement').pressSequentially('5');
  await form.getByLabel('YouTube handle').pressSequentially('vesnawears');
  await form.getByLabel('YouTube followers').pressSequentially('10000');
  await form.getByLabel('YouTube engagement').pressSequentially('1');
  await form.locator('#infl-f-campaign').pressSequentially('Festive lookbook reel');
  await form.locator('#infl-f-rate').pressSequentially('5000');
  await page.getByTestId('infl-form-save').click();
  await expect(toast(page, `${name} added`)).toHaveCount(1);

  await expect.poll(() => one(`select id from cms_influencers where email = '${email}'`)).not.toBe('');
  const id = await one(`select id from cms_influencers where email = '${email}'`);
  expect(await n(`select count(*)::text as n from cms_influencer_channels where influencer_id = '${id}' and ((platform = 'Instagram' and handle = '@vesna_wears' and followers = 30000) or (platform = 'YouTube' and handle = 'vesnawears' and followers = 10000))`)).toBe(2);
  const card = page.locator(`[data-influencer="${id}"]`);
  await expect(card).toContainText(name);
  await expect(card).toContainText('@vesna_wears');
  await expect(card).toContainText('30.0K');
  // (5 × 30,000 + 1 × 10,000) / 40,000 followers = 4%.
  await expect(card.locator('[class~="cms-ifer"] b')).toHaveText('4%');
  await expect(card).toContainText('Applied: Festive lookbook reel');
  await expect(card).toContainText('Asking ₹5,000 per post');
  await expect(card.getByTestId('infl-status')).toHaveText('Waiting');
  await expect(page.locator('[data-nav="infl"] em')).toHaveText(String(await n('select count(*)::text as n from cms_influencers')));

  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(toast(page, `${name} approved`)).toHaveCount(1);
  await expect(card.getByTestId('infl-status')).toHaveText('Approved');
  expect(await n(`select count(*)::text as n from cms_influencers where id = '${id}' and app_status = 'approved'`)).toBe(1);

  await page.getByTestId('infl-q').pressSequentially(t);
  await expect(page.getByTestId('infl-shown')).toHaveText('1 influencer shown');
  await expect(card).toBeVisible();
});

test('his Send: a script, Preview mail with their first name, Send; the mail is queued and the brief is on Briefs sent', async ({ page, context }) => {
  const boss = await admin('cms-infl-send');
  await useSession(context, boss);
  const t = tag();
  const email = `dragutin.${t}@creators.test`;
  const id = await influencer(`Dragutin Milosavljevic ${t}`, email);
  const title = `Period drama wardrobe tour ${t}`;
  const script = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into cms_influencer_scripts (title, format, body) values (${title}, 'YouTube video', 'Open on the armour.') returning id`)[0]?.id ?? '');
  await openPage(page, 'infl');
  await page.getByTestId('infl-tab-all').click();
  const card = page.locator(`[data-influencer="${id}"]`);
  await card.getByLabel(`Select Dragutin Milosavljevic ${t}`).check();
  await page.getByTestId('infl-send-selected').click();
  const modal = page.getByTestId('infl-send');
  await modal.locator(`[data-pick-script="${script}"] input`).check();
  const subject = `Creator brief ${t}`;
  await modal.locator('#infl-send-subject').fill('');
  await modal.locator('#infl-send-subject').pressSequentially(subject);
  await page.getByTestId('infl-send-wa').check();
  await expect(modal).toContainText('WhatsApp is not connected yet');
  await page.getByTestId('infl-send-preview').click();
  const preview = page.getByTestId('infl-preview-text');
  await expect(preview).toContainText('Hi Dragutin, we would love to work with you');
  await expect(preview).toContainText(title);
  await expect(preview).toContainText('Fixed fee per post: ₹8,000');
  // Back keeps what was chosen.
  await page.getByTestId('infl-preview-back').click();
  await expect(modal.locator('#infl-send-subject')).toHaveValue(subject);
  await page.getByTestId('infl-send-go').click();
  await expect(toast(page, 'Sent to 1 influencer: 1 email queued; WhatsApp waits for a provider')).toHaveCount(1);
  expect(await n(`select count(*)::text as n from mail_outbox where to_email = '${email}' and subject = '${subject}'`)).toBe(1);
  expect(await n(`select count(*)::text as n from cms_messages where channel = 'WhatsApp' and to_label = 'Dragutin Milosavljevic ${t}' and status = 'Failed'`)).toBe(1);

  const brief = await one(`select id from cms_influencer_briefs where subject = '${subject}'`);
  await page.getByTestId('infl-tab-briefs').click();
  const row = page.getByTestId('cms-table-ifb').locator(`tr[data-row="${brief}"]`);
  await expect(row).toContainText(title);
  await expect(row.locator('td').filter({ hasText: /^1$/ })).toHaveCount(1);
});

test('Influencer scripts: written it is Ready; Copy is never sent; Delete removes it', async ({ page, context }) => {
  const boss = await admin('cms-infl-scripts');
  await useSession(context, boss);
  const title = `Festive lookbook reel ${tag()}`;
  await openPage(page, 'inscr');
  await page.getByTestId('ifs-new').click();
  await page.locator('#ifs-title').pressSequentially(title);
  await expect(page.getByTestId('ifs-heading')).toHaveText(title);
  await page.locator('#ifs-campaign').pressSequentially('Festive lookbook reel');
  await page.locator('#ifs-format').selectOption('Story set');
  await page.getByTestId('ifs-save').click();
  await expect(toast(page, 'Script saved')).toHaveCount(1);
  await expect.poll(() => one(`select id from cms_influencer_scripts where title = '${title}'`)).not.toBe('');
  const id = await one(`select id from cms_influencer_scripts where title = '${title}'`);
  await page.locator('#ifs-body').pressSequentially('Open on the dupatta.');
  await page.getByTestId('ifs-save').click();
  await expect.poll(() => n(`select count(*)::text as n from cms_influencer_scripts where id = '${id}' and body = 'Open on the dupatta.' and format = 'Story set'`)).toBe(1);
  await page.getByTestId('ifs-back').click();
  const card = page.locator(`[data-script="${id}"]`);
  await expect(card.getByTestId('ifs-status')).toHaveText('Ready');
  await expect(card).toContainText('Open on the dupatta.');

  await card.getByRole('button', { name: 'Copy' }).click();
  await expect(toast(page, 'Copied')).toHaveCount(1);
  await expect.poll(() => one(`select id from cms_influencer_scripts where title = '${title} (copy)'`)).not.toBe('');
  const copy = await one(`select id from cms_influencer_scripts where title = '${title} (copy)'`);
  const copied = page.locator(`[data-script="${copy}"]`);
  await expect(copied.getByTestId('ifs-meta')).toHaveText('Festive lookbook reel · Story set');
  await copied.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('cms-confirm')).toContainText(`Delete "${title} (copy)"?`);
  await page.getByTestId('cms-confirm-yes').click();
  await expect(copied).toHaveCount(0);
  expect(await n(`select count(*)::text as n from cms_influencer_scripts where id = '${copy}'`)).toBe(0);
  await expect(card).toBeVisible();
});

test('Influencer coupons: a personal-code coupon given to one person, its timer, Pause, and Email with their own code', async ({ page, context }) => {
  const boss = await admin('cms-infl-coupons');
  await useSession(context, boss);
  const t = tag();
  const email = `rohan.${t}@creators.test`;
  const person = await influencer(`Rohan Desai ${t}`, email);
  const code = `STY${t.toUpperCase()}`;
  await openPage(page, 'incp');
  await page.getByTestId('cms-add-icp').click();
  const editor = page.getByTestId('icp-editor');
  await editor.locator('#icp-name').pressSequentially('Festive Pro offer');
  await editor.locator('#icp-code').pressSequentially(code.toLowerCase());
  await expect(editor.locator('#icp-code')).toHaveValue(code);
  await editor.locator('#icp-value').fill('');
  await editor.locator('#icp-value').pressSequentially('20');
  await editor.locator('#icp-scope').selectOption('Shop');
  await page.getByTestId('icp-personal').check();
  /* Sir's editor starts a new coupon at the next full hour, so until then it reads Scheduled. Start this one an
     hour ago, in the browser's own time zone, so it is live while the test runs. */
  const hourAgo = await page.evaluate(() => {
    const ms = Date.now() - 36e5;
    return new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  });
  await editor.locator('#icp-start').fill(hourAgo);
  await editor.getByLabel('Search influencers').pressSequentially(t);
  await editor.locator(`[data-give="${person}"] input`).check();
  await page.getByTestId('icp-save').click();
  await expect(toast(page, 'Coupon saved')).toHaveCount(1);
  await expect.poll(() => one(`select id from cms_coupons where code = '${code}'`)).not.toBe('');
  const id = await one(`select id from cms_coupons where code = '${code}'`);
  expect(await n(`select count(*)::text as n from cms_coupon_influencers where coupon_id = '${id}' and influencer_id = '${person}' and code = '${code}-ROHAN'`)).toBe(1);
  expect(await n(`select count(*)::text as n from cms_coupons where id = '${id}' and starts_at < now() and ends_at > now()`)).toBe(1);

  const row = page.getByTestId('cms-table-icp').locator(`tr[data-row="${id}"]`);
  await expect(row).toContainText('20% off');
  await expect(row).toContainText('1 influencer');
  await expect(row.getByTestId('icp-timer')).toContainText('Ends in');
  await expect(row.getByTestId('icp-status')).toHaveText('Active');
  await row.locator('[data-action="Pause"]').click();
  await expect(row.getByTestId('icp-status')).toHaveText('Paused');
  await row.locator('[data-action="Resume"]').click();
  await expect(row.getByTestId('icp-status')).toHaveText('Active');

  await row.locator('[data-action="Email"]').click();
  const mail = page.getByTestId('icp-email');
  await expect(mail).toContainText(`${code}-ROHAN`);
  await mail.locator('#icp-email-subject').fill('');
  await mail.locator('#icp-email-subject').pressSequentially(`Your coupon ${t}`);
  await page.getByTestId('icp-email-go').click();
  await expect(toast(page, 'Coupon sent to 1 influencer: 1 email queued')).toHaveCount(1);
  expect(await n(`select count(*)::text as n from mail_outbox where to_email = '${email}' and subject = 'Your coupon ${t}' and text_body like '%${code}-ROHAN%'`)).toBe(1);
});

test('Influencer conversions are computed from orders that carried a coupon, and Mark paid pays what is due', async ({ page, context }) => {
  const boss = await admin('cms-infl-conv');
  await useSession(context, boss);
  const t = tag();
  const person = await influencer(`Tara Iyer ${t}`, `tara.${t}@creators.test`);
  const code = `CNV${t.toUpperCase()}`;
  const ids = await withOwner(async (sql) => {
    const coupon = (await sql<{ id: string }[]>`insert into cms_coupons (code, name, kind, value, scope, commission_pct, starts_at, ends_at)
      values (${code}, 'Launch', 'pct', 20, 'Shop', 10, now() - interval '1 day', now() + interval '1 day') returning id`)[0]?.id ?? '';
    const order = async (status: 'paid' | 'pending', amount: number): Promise<string> => (await sql<{ id: string }[]>`
      insert into cms_orders (org_id, customer_name, source, items, amount_minor, mode, status, deliver_to, paid_at)
      values (${boss.orgId}, 'Buyer', 'shop', ${sql.json([{ name: 'Hand-block kurta', qty: 1, priceMinor: amount }])}, ${amount}, 'upi', ${status},
        '12 Hill Road, Bandra, Mumbai', ${status === 'paid' ? new Date() : null}) returning id`)[0]?.id ?? '';
    const paid = await order('paid', 100000), pending = await order('pending', 50000);
    await sql`insert into cms_coupon_orders (order_id, coupon_id, influencer_id, code, discount_minor) values
      (${paid}, ${coupon}, ${person}, ${`${code}-TARA`}, 25000), (${pending}, ${coupon}, ${person}, ${`${code}-TARA`}, 12500)`;
    return { coupon, paid, pending };
  });
  await openPage(page, 'incv');
  await page.getByLabel('Coupon').selectOption(ids.coupon);
  await expect(page.getByTestId('icv-n')).toHaveText('2');
  // Paid ₹1,000 and ₹500 after discounts; commission 10% of the confirmed ₹1,000 only.
  await expect(page.getByTestId('icv-net')).toHaveText('₹1,500');
  await expect(page.getByTestId('icv-comm')).toHaveText('₹100');

  await page.getByTestId('icv-tab-list').click();
  const paidRow = page.getByTestId('cms-table-icv').locator(`tr[data-row="${ids.paid}"]`);
  await expect(paidRow).toContainText(`${code}-TARA`);
  await expect(paidRow).toContainText('₹1,250');
  await expect(paidRow).toContainText('Confirmed');
  await expect(page.getByTestId('cms-table-icv').locator(`tr[data-row="${ids.pending}"]`)).toContainText('Pending');

  await page.getByTestId('icv-tab-pay').click();
  const pay = page.locator(`[data-payout="${person}"]`);
  await expect(pay.getByTestId('icv-row-due')).toHaveText('₹100');
  await pay.getByTestId('icv-mark-paid').click();
  await expect(page.getByTestId('cms-confirm')).toContainText(`Mark ₹100 as paid to Tara Iyer ${t} by UPI?`);
  await page.getByTestId('cms-confirm-yes').click();
  await expect(toast(page, 'Marked as paid')).toHaveCount(1);
  await expect(pay.getByTestId('icv-row-due')).toHaveText('₹0');
  await expect(pay.getByTestId('icv-mark-paid')).toBeDisabled();
  expect(await n(`select count(*)::text as n from cms_influencer_payouts where influencer_id = '${person}' and amount_minor = 10000 and method = 'UPI'`)).toBe(1);
});
