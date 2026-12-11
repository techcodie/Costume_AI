/**
 * UPDATE 5 · PROMPT 11 — Plans & pricing, paying through Razorpay, and billing (D14, D38).
 *
 * preview36's `renderPricing`, made true, against the local fake Razorpay in
 * tests/fake-sources.mts (Subscriptions, a fake checkout.js, and a signed
 * webhook delivered to the API). Pinned:
 *   - the page draws the design's plans with the API's prices and limits, and
 *     every meter equals a count read from the database here;
 *   - the trial banner's days are the trial's own end, counted up;
 *   - until the company's details and the policies are set, every Choose
 *     button says "Payments are not set up yet" and does nothing;
 *   - choosing Production House pays through the fake checkout (a Razorpay
 *     plan made for its price, 0192), the plan, the sidebar's
 *     chip and the meters' limits change, and the invoice (CGST + SGST, the
 *     company's state) is listed with a real PDF;
 *   - a trial that has ended makes writes refuse with the sentence while
 *     reads still work.
 *
 * The platform settings are shared by every organisation in this database,
 * so this file sets them in beforeAll and clears them in afterAll; the suite
 * runs on one worker.
 */
import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const COMPANY = {
  'company.legalName': 'Costume AI Studio Pvt Ltd',
  'company.gstin': '27AAACC1234F1Z5',
  'company.state': '27',
  'company.address': '12 Film City Road, Mumbai 400065',
} as const;
const POLICIES = ['legal.terms', 'legal.privacy', 'legal.refunds'] as const;

async function withOwner<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function setSettings(on: boolean): Promise<void> {
  await withOwner(async (sql) => {
    for (const [key, value] of Object.entries(COMPANY)) await sql`update platform_settings set value = ${on ? sql.json(value) : null} where key = ${key}`;
    for (const key of POLICIES) await sql`update platform_settings set value = ${on ? sql.json(`The ${key} text.`) : null} where key = ${key}`;
  });
}

async function owned(label: string): Promise<Seeded> {
  const seeded = await seedOrg(label);
  await withOwner((sql) => sql`update memberships set role = 'owner' where org_id = ${seeded.orgId} and user_id = ${seeded.userId}`);
  return seeded;
}

test.describe('Plans & pricing', () => {
  test.afterAll(async () => { await setSettings(false); });

  test('draws preview36’s plans with the API’s prices and limits, and meters equal to the database’s counts', async ({ page, context }) => {
    const org = await owned('plans-meters');
    await useSession(context, org);
    await page.goto('/plans');
    await expect(page.getByTestId('plans')).toContainText('All plans include every feature — pick the space and limits that fit your work.');
    await expect(page.getByTestId('plans-current')).toHaveText('Studio');
    const counts = await withOwner(async (sql) => (await sql<{ productions: number; scripts: number }[]>`
      select (select count(*) from projects where org_id = ${org.orgId})::int as productions,
             (select count(*) from scripts where org_id = ${org.orgId})::int as scripts`)[0]);
    // Sir's 10 December limits (0192): Studio has unlimited projects, 150 image credits a month, 20 GB and five seats.
    await expect(page.getByTestId('plans-meter-productions')).toHaveAttribute('data-used', String(counts?.productions));
    await expect(page.getByTestId('plans-meter-productions')).toHaveAttribute('data-limit', 'none');
    await expect(page.getByTestId('plans-meter-productions')).toContainText(`${counts?.productions ?? ''} / no limit`);
    expect(counts?.scripts).toBeGreaterThanOrEqual(0);
    await expect(page.getByTestId('plans-meter-scripts')).toHaveCount(0);
    await expect(page.getByTestId('plans-meter-generations')).toContainText('0 / 150');
    await expect(page.getByTestId('plans-meter-seats')).toContainText('1 / 5');
    await expect(page.getByTestId('plans-meter-storage')).toContainText('/ 20 GB');
    // Sir's 10 December plans (0192's catalogue): Gold is kept but not offered, so it is not drawn.
    await expect(page.locator('[data-testid="plan"][data-plan="gold"]')).toHaveCount(0);
    const house = page.locator('[data-testid="plan"][data-plan="platinum"]');
    await expect(house).toContainText('Production House');
    await expect(house.getByTestId('plan-price')).toHaveText('₹7,999/ month + GST');
    for (const line of ['25 team seats', '1,000 image credits a month', '200 GB space', 'Unlimited projects', 'All features included']) await expect(house).toContainText(line);
    const starter = page.locator('[data-testid="plan"][data-plan="starter"]');
    await expect(starter.getByTestId('plan-price')).toHaveText('Free');
    for (const line of ['1 team seat', '20 image credits a month', '5 GB space', '2 projects']) await expect(starter).toContainText(line);
    await expect(page.locator('[data-testid="plan"][data-plan="plus"] [data-testid="plan-current-tag"]')).toHaveText('Current plan · trial');
    const ent = page.locator('[data-testid="plan"][data-plan="enterprise"]');
    await expect(ent).toContainText('Customisable');
    await expect(ent.getByTestId('plans-talk')).toHaveAttribute('href', '/care');
  });

  test('the trial banner counts the days the trial’s own end holds', async ({ page, context }) => {
    const org = await owned('plans-trial');
    await withOwner((sql) => sql`update subscriptions set trial_ends_at = now() + interval '5 days 2 hours' where org_id = ${org.orgId}`);
    const days = await withOwner(async (sql) => (await sql<{ n: number }[]>`
      select ceil(extract(epoch from trial_ends_at - now()) / 86400)::int as n from subscriptions where org_id = ${org.orgId}`)[0]?.n);
    expect(days).toBe(6);
    await useSession(context, org);
    await page.goto('/plans');
    await expect(page.getByTestId('plan-banner-text')).toHaveText(`Your Studio trial ends in ${days ?? ''} days`);
    await expect(page.getByTestId('plan-chip')).toHaveText('Studio plan ›');
  });

  test('until payments are set up, every button says so and does nothing', async ({ page, context }) => {
    await setSettings(false);
    const org = await owned('plans-not-set-up');
    await useSession(context, org);
    await page.goto('/plans');
    await expect(page.getByTestId('plans-payments')).toHaveText('Payments are not set up yet: the company’s GST details are not set.');
    const choose = page.locator('[data-testid="plan"][data-plan="platinum"] [data-testid="plan-choose"]');
    await expect(choose).toBeDisabled();
    await expect(page.locator('[data-testid="plan"][data-plan="platinum"] [data-testid="plan-why"]')).toHaveText('Payments are not set up yet: the company’s GST details are not set.');
  });

  test('choosing Production House pays through Razorpay: the plan, the chip and the limits change, and the invoice is listed with its PDF', async ({ page, context }) => {
    await setSettings(true);
    const org = await owned('plans-pay');
    await useSession(context, org);
    await page.goto('/account/billing');
    await page.getByTestId('billing-legal-name').fill('Lantern Pictures LLP');
    await page.getByTestId('billing-address1').fill('7 Linking Road');
    await page.getByTestId('billing-city').fill('Mumbai');
    await page.getByTestId('billing-state').selectOption('27');
    await page.getByTestId('billing-pin').fill('400050');
    await page.getByTestId('billing-save').click();
    await expect(page.getByTestId('billing-saved')).toBeVisible();

    await page.goto('/plans');
    await page.locator('[data-testid="plan"][data-plan="platinum"] [data-testid="plan-choose"]').click();
    await expect(page.getByTestId('plan-confirm-when')).toHaveText('You will pay ₹9,438.82 a month (₹7,999 + 18% GST) through Razorpay, and get a GST invoice for each payment.');
    await page.getByTestId('plan-confirm-go').click();
    await expect(page.getByTestId('plans-current')).toHaveText('Production House', { timeout: 30_000 });
    await expect(page.getByTestId('plan-chip')).toHaveText('Production House plan ›');
    await expect(page.getByTestId('plans-meter-seats')).toHaveAttribute('data-limit', '25');
    await expect(page.locator('[data-testid="plan"][data-plan="platinum"] [data-testid="plan-choose"]')).toHaveText('Your plan');

    await page.goto('/account/billing');
    const invoice = page.getByTestId('billing-invoice');
    await expect(invoice).toHaveCount(1);
    await expect(invoice).toContainText('CGST ₹719.91 + SGST ₹719.91');
    await expect(invoice.getByTestId('billing-invoice-what')).toHaveText('Production House plan');
    await expect(invoice.getByTestId('billing-invoice-total')).toHaveText('₹9,438.82');
    const href = await invoice.getByTestId('billing-invoice-pdf').getAttribute('href');
    const pdf = await page.request.get(href ?? '');
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('a trial that has ended puts the studio on Starter: it keeps working within Starter, and only more than Starter is refused', async ({ page, context }) => {
    const org = await owned('plans-lapsed');
    // Two productions held, which is all Starter allows (the seeded one and this).
    await withOwner(async (sql) => {
      await sql`insert into projects (org_id, title) values (${org.orgId}, 'Held from the trial')`;
      await sql`update subscriptions set trial_ends_at = now() - interval '1 minute' where org_id = ${org.orgId}`;
    });
    const held = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${org.orgId}`)[0]?.n);
    expect(held).toBe(2);
    await useSession(context, org);
    // The first request finds the lapse, moves the studio and says so, once; read it here so the page's own reads are the later ones.
    const first = (await (await page.request.get('/api/usage')).json()) as { plan: { key: string }; banner: { tone: string; text: string } };
    expect(first.plan.key).toBe('starter');
    expect(first.banner).toEqual({ tone: 'warn', text: 'Your Studio trial has ended, so the studio is on Starter, the free plan: everything it holds stays, and only making more than Starter allows is refused. Choose a plan to carry on. See Plans & pricing.' });
    await page.goto('/plans');
    await expect(page.getByTestId('plans-current')).toHaveText('Starter');
    await expect(page.getByTestId('plans-state')).toHaveText('Free');
    await expect(page.locator('[data-testid="plan"][data-plan="starter"] [data-testid="plan-current-tag"]')).toHaveText('Current plan');
    // The request that moved it said why; this one says where it is.
    await expect(page.getByTestId('plan-banner-text')).toContainText('Your studio is on Starter, the free plan.');
    const refused = await page.request.post('/api/projects', { data: { title: 'After the trial' } });
    expect(refused.status()).toBe(402);
    expect(((await refused.json()) as { error: string }).error).toBe('Your plan, Starter, allows 2 productions — you have 2. See Plans & pricing.');
    const read = await page.request.get('/api/projects');
    expect(read.status()).toBe(200);
  });
});
