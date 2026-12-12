/**
 * SIR'S 7 DECEMBER TAILOR REQUESTS (components/people/TailorStudio.tsx, 0177).
 *
 * What is asserted: the directory lists the studio's tailoring workshops and
 * nothing else; a workshop's rating is the average of its reviews and says
 * how many, its orders are its purchase orders, and a workshop with neither
 * says "New to your network"; the search (typed key by key) and the city
 * filter narrow the cards; a card opens the workshop's page; Catalogues shows
 * each piece with its workshop and asks a quote of that workshop; Send
 * requests lists what was sent, Track orders the purchase orders — each by
 * its id. The app's own inbox is at `?tab=requests`.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

interface Seeded { rated: string; quiet: string; fabric: string; po: string; request: string; piece: string }

async function seedWorkshops(org: { orgId: string; userId: string; projectId: string }): Promise<Seeded> {
  return withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
    const rated = await one(sql`insert into vendors (org_id, name, kind, city, speciality, created_by)
      values (${org.orgId}, 'Lakshmi Embroidery Works', 'tailor', 'Chennai', 'Zari and zardozi embroidery', ${org.userId}::uuid) returning id`);
    const quiet = await one(sql`insert into vendors (org_id, name, kind, city, created_by)
      values (${org.orgId}, 'Karan Menswear', 'tailor', 'Delhi', ${org.userId}::uuid) returning id`);
    const fabric = await one(sql`insert into vendors (org_id, name, kind, city, created_by)
      values (${org.orgId}, 'Surat Fabric House', 'fabric', 'Surat', ${org.userId}::uuid) returning id`);
    // One review per member per workshop (reviews_one_per_member_per_vendor): the second is a second member's.
    const second = await one(sql`insert into users (email, display_name) values (${`second-${org.orgId}@e2e.test`}, 'Second Reviewer') returning id`);
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${second}::uuid, 'designer')`;
    await sql`insert into reviews (org_id, vendor_id, rating, created_by) values (${org.orgId}, ${rated}::uuid, 5, ${org.userId}::uuid)`;
    await sql`insert into reviews (org_id, vendor_id, rating, comment, created_by) values (${org.orgId}, ${rated}::uuid, 4, 'Neat finishing', ${second}::uuid)`;
    const po = await one(sql`insert into purchase_orders (org_id, project_id, vendor_id, title, currency, status, ordered_on, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, ${rated}::uuid, 'Gold bugle-bead bustier', 'INR', 'sent', current_date, ${org.userId}::uuid) returning id`);
    const request = await one(sql`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, ${rated}::uuid, 'pattern', 'Bodice pattern, size M', 'new', ${org.userId}::uuid) returning id`);
    const piece = await one(sql`insert into library_items (org_id, library, vendor_id, title, category, created_by)
      values (${org.orgId}, 'vendor_work', ${rated}::uuid, 'Gold sequin blazer', 'Coats & jackets', ${org.userId}::uuid) returning id`);
    return { rated, quiet, fabric, po, request, piece };
  });
}

test('the directory: tailoring workshops only, a rating from reviews, orders from purchase orders, and a search', async ({ page, context }) => {
  const org = await seedOrg('s7-tailor-dir');
  const s = await seedWorkshops(org);
  await useSession(context, org);
  await page.goto('/tailor-requests');
  await pageReady(page);
  await expect(page.locator('[data-testid="s7-tailor"][data-pill="dir"][data-hydrated="true"]')).toBeVisible();

  await expect(page.getByTestId('s7-tailor-card')).toHaveCount(2);
  await expect(page.locator(`[data-testid="s7-tailor-card"][data-vendor="${s.fabric}"]`)).toHaveCount(0);
  const rated = page.locator(`[data-testid="s7-tailor-card"][data-vendor="${s.rated}"]`);
  const avg = await withOwner(async (sql) => (await sql<{ a: string; n: number }[]>`
    select round(avg(rating)::numeric, 1)::text as a, count(*)::int as n from reviews where vendor_id = ${s.rated}::uuid`)[0]);
  await expect(rated.locator('.sv-tn-star b')).toHaveText(Number(avg?.a ?? -1).toFixed(1));
  await expect(rated.getByTestId('s7-tailor-reviews')).toHaveText(`${avg?.n ?? -1} reviews`);
  await expect(rated.getByTestId('s7-tailor-orders')).toHaveText('1 order');
  await expect(page.locator(`[data-testid="s7-tailor-card"][data-vendor="${s.quiet}"]`)).toContainText('New to your network');

  await page.getByTestId('s7-tailor-search').pressSequentially('zardozi');
  await expect(page.getByTestId('s7-tailor-card')).toHaveCount(1);
  await expect(rated).toBeVisible();
  await page.getByTestId('s7-tailor-search').fill('');
  await page.getByTestId('s7-tailor-city').selectOption('Delhi');
  await expect(page.getByTestId('s7-tailor-card')).toHaveCount(1);
  await page.locator(`[data-testid="s7-tailor-card"][data-vendor="${s.quiet}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/vendors/${s.quiet}$`));
});

test('Catalogues, Send requests and Track orders read the records, each row by its id', async ({ page, context }) => {
  const org = await seedOrg('s7-tailor-pills');
  const s = await seedWorkshops(org);
  await useSession(context, org);
  await page.goto('/tailor-requests');
  await pageReady(page);

  await page.locator('[data-testid="s7-tailor-pill"][data-pill="cats"]').click();
  const piece = page.locator(`[data-testid="s7-tailor-piece"][data-piece="${s.piece}"]`);
  await expect(piece).toContainText('Lakshmi Embroidery Works');
  await expect(piece.getByTestId('s7-tailor-quote')).toHaveAttribute('href', `/tailor-requests?pill=req&new=1&vendorId=${s.rated}&like=${s.piece}`);

  await page.locator('[data-testid="s7-tailor-pill"][data-pill="req"]').click();
  await expect(page.locator(`[data-testid="s7-tailor-sent"][data-request="${s.request}"]`)).toContainText('Bodice pattern, size M');

  await page.locator('[data-testid="s7-tailor-pill"][data-pill="trk"]').click();
  await expect(page.locator(`[data-testid="s7-tailor-order"][data-order="${s.po}"]`)).toContainText('Gold bugle-bead bustier');
  // Track orders opens that purchase order itself, not the workshop's page.
  await expect(page.locator(`[data-testid="s7-tailor-order"][data-order="${s.po}"]`)).toHaveAttribute('href', `/designer/billing/orders/${s.po}/print`);
  await expect(page.getByTestId('s7-tailor-shipment')).toHaveCount(0);

  // The app's own inbox, with its replies, gallery and orders board, is one link away.
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
});
