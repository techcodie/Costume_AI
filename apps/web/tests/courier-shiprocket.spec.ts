/**
 * COURIER PARTNERS' SHIPROCKET CONNECTION (preview36 7834–7857), on the screen.
 *
 * Against the suite's fake Shiprocket (tests/fake-sources.mts), which insists
 * on its token as the real one does. Pinned:
 *   - not connected: the banner says so, and says in one sentence what the
 *     studio must provide; no shipment offers a booking;
 *   - an owner connects with the API user; the banner says Connected;
 *   - a booking stores the AWB the fake returned on THAT shipment, by id —
 *     the row shows it, the database holds it, and the other shipment has
 *     none; then the pickup, the label (opened from its address) and the
 *     tracking, each on that row;
 *   - a refusal from Shiprocket is on the shipment, in its words;
 *   - at 320px nothing scrolls sideways, connected and with the form open.
 *
 * Each test seeds its own studio; rows are addressed by `data-shipment`;
 * at least one field per form is typed key by key.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { SHIPROCKET_TEST_USER } from '../playwright.config';
import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { FAKE_SOURCES_ORIGIN } from './ports';

/* The fake's one-shot refusals are shared by every request it serves, so these run one at a time. */
test.describe.configure({ mode: 'serial' });

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(context: BrowserContext, label: string, role: 'owner' | 'designer'): Promise<Seeded> {
  const org = await seedOrg(label);
  if (role === 'owner') await withSql((sql) => sql`update memberships set role = 'owner' where org_id = ${org.orgId} and user_id = ${org.userId}::uuid`);
  await useSession(context, org);
  return org;
}

async function seedShipment(org: Seeded, title: string): Promise<string> {
  return withSql(async (sql) => {
    const [s] = await sql<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, created_by)
      values (${org.orgId}, ${org.projectId}, ${title}, 'Workshop', 'Stage 4', ${org.userId}::uuid) returning id`;
    return s?.id ?? '';
  });
}

const row = (page: Page, shipmentId: string) => page.locator(`[data-testid="shipping-row"][data-shipment="${shipmentId}"]`);

async function openCouriers(page: Page): Promise<void> {
  await page.goto('/designer/couriers');
  await pageReady(page);
}

async function connect(page: Page): Promise<void> {
  await page.getByTestId('shipping-shiprocket-connect').click();
  await page.getByTestId('shipping-shiprocket-email').pressSequentially(SHIPROCKET_TEST_USER.email);
  await page.getByTestId('shipping-shiprocket-password').fill(SHIPROCKET_TEST_USER.password);
  await page.getByTestId('shipping-shiprocket-token').fill('e2e-updates-token-0042');
  await page.getByTestId('shipping-shiprocket-save').click();
  await expect(page.getByTestId('shipping-shiprocket')).toHaveAttribute('data-state', 'connected');
}

async function fillBooking(page: Page, shipmentId: string): Promise<void> {
  const r = row(page, shipmentId);
  await r.getByTestId('shipping-sr-book').click();
  await expect(r.getByTestId('shipping-sr-form')).toBeVisible();
  // The account has one pickup address, so it is the answer — never a guess by position.
  await expect(r.getByTestId('shipping-sr-pickupLocation')).toHaveValue('E2E Workshop');
  await expect(r.getByTestId('shipping-sr-name')).toHaveValue('Stage 4');
  await r.getByTestId('shipping-sr-phone').fill('98765 43210');
  await r.getByTestId('shipping-sr-email').fill('wardrobe@e2e-studio.test');
  await r.getByTestId('shipping-sr-address').fill('Stage 4, Film City Road');
  await r.getByTestId('shipping-sr-city').pressSequentially('Mumbai');
  await expect(r.getByTestId('shipping-sr-city')).toHaveValue('Mumbai');
  await r.getByTestId('shipping-sr-state').fill('Maharashtra');
  await r.getByTestId('shipping-sr-pincode').fill('400065');
  await r.getByTestId('shipping-sr-lengthCm').fill('60');
  await r.getByTestId('shipping-sr-widthCm').fill('45');
  await r.getByTestId('shipping-sr-heightCm').fill('30');
  await r.getByTestId('shipping-sr-weightKg').fill('6');
  await r.getByTestId('shipping-sr-value').fill('18000');
}

test('not connected: the banner says so and what the studio must provide; no shipment offers a booking', async ({ page, context }) => {
  const org = await signedIn(context, 'srs-off', 'designer');
  const id = await seedShipment(org, 'Capes to set');
  await openCouriers(page);
  await expect(page.getByTestId('shipping-shiprocket')).toHaveAttribute('data-state', 'not-connected');
  await expect(page.getByTestId('shipping-shiprocket-status')).toHaveText('Not connected');
  await expect(page.getByTestId('shipping-shiprocket-line'))
    .toHaveText('To connect, the studio’s owner or an admin needs a Shiprocket account and its API user.');
  // A designer does not connect, and nothing pretends to be connected.
  await expect(page.getByTestId('shipping-shiprocket-connect')).toHaveCount(0);
  await expect(page.getByTestId('shipping-shiprocket-dashboard')).toHaveCount(0);
  await expect(row(page, id)).toBeVisible();
  await expect(row(page, id).getByTestId('shipping-sr-book')).toHaveCount(0);
});

test('an owner connects; a booking stores the AWB on THAT shipment, by id; pickup, label and tracking follow on its row', async ({ page, context }) => {
  const org = await signedIn(context, 'srs-on', 'owner');
  const id = await seedShipment(org, 'Capes to set');
  const other = await seedShipment(org, 'Toiles back');
  await openCouriers(page);
  await expect(page.getByTestId('shipping-shiprocket-line')).toHaveText('To connect, the studio needs a Shiprocket account and its API user.');
  await connect(page);
  await expect(page.getByTestId('shipping-shiprocket-status')).toHaveText('Connected');
  await expect(page.getByTestId('shipping-shiprocket-dashboard')).toHaveAttribute('href', 'https://app.shiprocket.in/');

  await expect(row(page, id).getByTestId('shipping-sr-book')).toBeVisible();
  await expect(row(page, other).getByTestId('shipping-sr-book')).toBeVisible();
  await fillBooking(page, id);
  await row(page, id).getByTestId('shipping-sr-submit').click();

  const awb = row(page, id).getByTestId('shipping-sr-awb');
  await expect(awb).toHaveText(/^AWB E2E\d+$/);
  const shown = ((await awb.textContent()) ?? '').replace('AWB ', '');
  const stored = await withSql(async (sql) => {
    const [b] = await sql<{ awb_code: string | null }[]>`select awb_code from shiprocket_bookings where shipment_id = ${id}::uuid`;
    const [s] = await sql<{ tracking_ref: string | null }[]>`select tracking_ref from shipments where id = ${id}::uuid`;
    const [o] = await sql<{ n: number }[]>`select count(*)::int as n from shiprocket_bookings where shipment_id = ${other}::uuid`;
    return { awb: b?.awb_code ?? null, ref: s?.tracking_ref ?? null, otherBookings: o?.n ?? -1 };
  });
  expect(stored).toEqual({ awb: shown, ref: shown, otherBookings: 0 });
  await expect(row(page, id).getByTestId('shipping-sr-booked')).toContainText('E2E Test Courier');
  await expect(row(page, other).getByTestId('shipping-sr-awb')).toHaveCount(0);
  // The AWB is the shipment's tracking reference now.
  await expect(row(page, id).getByTestId(`shipping-copy-${id}`)).toBeVisible();

  await row(page, id).getByTestId('shipping-sr-pickup').click();
  await expect(row(page, id).getByTestId('shipping-sr-pickup-on')).toHaveText('Pickup 2026-11-24 12:00');

  await row(page, id).getByTestId('shipping-sr-label').click();
  const label = row(page, id).getByTestId('shipping-sr-label-open');
  await expect(label).toHaveAttribute('href', new RegExp(`^${FAKE_SOURCES_ORIGIN.replace(/[.]/g, '\\.')}/__fake/shiprocket/docs/label-\\d+\\.pdf$`));
  /*
   * Opening it fetches exactly that address. Asserted on the request, not on the new tab's address: headless
   * Chromium saves a PDF rather than showing it, so the tab itself stays at about:blank.
   */
  const href = await label.getAttribute('href');
  const [opened] = await Promise.all([context.waitForEvent('request', (r) => r.url() === href), label.click()]);
  expect(opened.url()).toBe(href);
  for (const tab of context.pages()) if (tab !== page) await tab.close();

  await row(page, id).getByTestId('shipping-sr-track').click();
  await expect(row(page, id).getByTestId('shipping-sr-state')).toHaveText('In Transit');
  await expect(row(page, id)).toHaveAttribute('data-status', 'in_transit');
  await row(page, id).getByTestId('shipping-sr-tracking').locator('summary').click();
  await expect(row(page, id).getByTestId('shipping-sr-scan')).toHaveCount(2);
  await expect(row(page, id).getByTestId('shipping-sr-scan').first()).toContainText('In Transit - Shipment added in bag');
  await expect(page.getByTestId('shipping-shiprocket-status')).toHaveText('Connected');
  // The other shipment was never touched.
  await expect(row(page, other)).toHaveAttribute('data-status', 'pickup_pending');
});

test('a refusal from Shiprocket is on the shipment, in its words', async ({ page, context, request }) => {
  const org = await signedIn(context, 'srs-refused', 'owner');
  const id = await seedShipment(org, 'Hats to the trailer');
  await openCouriers(page);
  await connect(page);
  await fillBooking(page, id);
  const armed = await request.post(`${FAKE_SOURCES_ORIGIN}/__fake/shiprocket/next`, { data: {
    path: '/v1/external/orders/create/adhoc', status: 422,
    body: { message: 'Oops! Invalid Data.', errors: { pickup_location: ['Pickup location is not active.'] }, status_code: 422 },
  } });
  expect(armed.ok()).toBe(true);
  await row(page, id).getByTestId('shipping-sr-submit').click();
  await expect(row(page, id).getByTestId('shipping-sr-refusal')).toHaveText('Booking: Oops! Invalid Data. Pickup location is not active.');
  await expect(row(page, id).getByTestId('shipping-sr-refusal')).toHaveAttribute('data-step', 'book');
  await expect(row(page, id).getByTestId('shipping-sr-awb')).toHaveCount(0);
});

test('at 320px nothing scrolls sideways — not connected, connected, and with the booking form open', async ({ page, context }) => {
  const org = await signedIn(context, 'srs-320', 'owner');
  const id = await seedShipment(org, 'Capes to set');
  await page.setViewportSize({ width: 320, height: 800 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await openCouriers(page);
  await expect(page.getByTestId('shipping-shiprocket')).toHaveAttribute('data-state', 'not-connected');
  await expect(row(page, id)).toBeVisible();
  expect(await overflow(), 'not connected').toBeLessThanOrEqual(0);
  await connect(page);
  expect(await overflow(), 'connected').toBeLessThanOrEqual(0);
  await fillBooking(page, id);
  expect(await overflow(), 'the booking form open').toBeLessThanOrEqual(0);
  await page.getByTestId('shipping-shiprocket-updates').locator('summary').click();
  await expect(page.getByTestId('shipping-shiprocket-updates')).toContainText('/v1/courier-updates/');
  expect(await overflow(), 'the tracking-updates address open').toBeLessThanOrEqual(0);
});
