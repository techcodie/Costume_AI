/**
 * UPDATE 5 · PROMPT 9 — what is shared across studios, in browsers.
 *
 * What is asserted, and why it is the claim worth checking:
 *   - Community: studio A publishes a freelancer; studio B sees them under A's
 *     name, without their email, and Hire emails the freelancer (Mailpit),
 *     Reply-To B; nothing is public until A publishes.
 *   - Marketplace: a draft cannot be published, a listed piece can; B enquires
 *     and A sees who asked.
 *   - Shop: a workshop publishes its own piece; B adds the workshop to its
 *     network once.
 *   - Report and moderation: B reports the profile; a platform admin takes it
 *     down everywhere; A's panel says it was taken down; a non-admin is refused.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;

async function mailTo(to: string): Promise<{ Subject: string; ReplyTo?: { Address: string }[] } | null> {
  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages?: { ID: string }[] };
  const id = list.messages?.[0]?.ID;
  return id === undefined ? null : await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { Subject: string; ReplyTo?: { Address: string }[] };
}

test('community, marketplace and shop cross studios only when published; a report is taken down everywhere', async ({ page, context, browser }) => {
  const a = await seedOrg('share-a');
  const b = await seedOrg('share-b');
  const mod = await seedOrg('share-mod');
  const freelancerEmail = `rafiq-${Date.now()}@share.e2e`;
  const ids = await withOwner(async (sql) => {
    await sql`update users set persona = 'tailor' where id = ${a.userId}::uuid`;
    await sql`update users set is_platform_admin = true where id = ${mod.userId}::uuid`;
    const [t] = await sql<{ id: string }[]>`insert into talent_profiles (org_id, name, role, headline, email, created_by) values (${a.orgId}::uuid, 'Master Rafiq', 'pattern_making', 'Forty years of bridal cuts', ${freelancerEmail}, ${a.userId}::uuid) returning id`;
    const [l] = await sql<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, status, created_by) values (${a.orgId}::uuid, 'Film-used sherwani', 4500000, 'INR', 'heritage', 'draft', ${a.userId}::uuid) returning id`;
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${a.orgId}::uuid, ${`Kalbadevi Stitch ${a.orgId.slice(0, 6)}`}, 'Mumbai', ${a.userId}::uuid) returning id`;
    const [i] = await sql<{ id: string }[]>`insert into library_items (org_id, library, vendor_id, title, price_minor, currency, created_by) values (${a.orgId}::uuid, 'vendor_work', ${v?.id ?? ''}::uuid, 'Hand-embroidered yoke', 250000, 'INR', ${a.userId}::uuid) returning id`;
    return { talent: t?.id ?? '', listing: l?.id ?? '', item: i?.id ?? '' };
  });
  await useSession(context, a);

  // Nothing is public before A publishes.
  const other = await browser.newContext();
  const bp = await other.newPage();
  await useSession(other, b);
  try {
    await bp.goto('/graphic-designers');
    await expect(bp.getByTestId('community-shared')).toBeVisible();
    await expect(bp.locator('[data-testid="public-profile"]').filter({ hasText: 'Master Rafiq' })).toHaveCount(0);

    // Sir's 7 December Marketplace and Shop open on his storefronts; the studio's publishing and the shared
    // boards are their `?tab=studio` and `?tab=workshops` views.
    // A publishes the freelancer, the listing (after listing it) and the workshop piece.
    await page.goto('/graphic-designers');
    const talentRow = page.locator(`[data-testid="publish-row"][data-item="${ids.talent}"]`);
    await expect(talentRow).toHaveAttribute('data-state', 'private');
    await talentRow.getByTestId('publish-go').click();
    await expect(talentRow).toHaveAttribute('data-state', 'published');

    await page.goto('/marketplace?tab=studio');
    const listingRow = page.locator(`[data-testid="publish-row"][data-item="${ids.listing}"]`);
    await expect(listingRow.getByTestId('publish-go')).toBeDisabled();
    await withOwner((sql) => sql`update market_listings set status = 'listed' where id = ${ids.listing}::uuid`);
    await page.reload();
    await listingRow.getByTestId('publish-go').click();
    await expect(listingRow).toHaveAttribute('data-state', 'published');

    await page.goto('/shop?tab=workshops');
    const pieceRow = page.locator(`[data-testid="publish-row"][data-item="${ids.item}"]`);
    await pieceRow.getByTestId('publish-go').click();
    await expect(pieceRow).toHaveAttribute('data-state', 'published');

    // B hires the freelancer: the freelancer is emailed, B never sees the address.
    await bp.reload();
    const profile = bp.locator('[data-testid="public-profile"]').filter({ hasText: 'Master Rafiq' });
    await expect(profile).toHaveCount(1);
    await expect(bp.getByTestId('community-shared')).not.toContainText(freelancerEmail);
    await profile.getByTestId('hire-open').click();
    const message = profile.getByTestId('hire-message');
    await message.pressSequentially('Free for a December shoot?');
    await expect(message).toHaveValue('Free for a December shoot?');
    await profile.getByTestId('hire-send').click();
    await expect(profile.getByTestId('hire-said')).toContainText('Master Rafiq was emailed');
    await expect.poll(async () => (await mailTo(freelancerEmail))?.Subject ?? '', { timeout: 30_000 }).toMatch(/would like to hire you$/);
    expect((await mailTo(freelancerEmail))?.ReplyTo?.[0]?.Address).toBe(`share-b-${b.orgId}@e2e.test`);

    // B enquires about the listing; A sees who asked.
    await bp.goto('/marketplace?tab=studio');
    const listing = bp.locator('[data-testid="public-listing"]').filter({ hasText: 'Film-used sherwani' });
    await expect(listing).toHaveCount(1);
    await listing.getByTestId('enquire-open').click();
    await listing.getByTestId('enquire-message').pressSequentially('Still for sale?');
    await listing.getByTestId('enquire-send').click();
    await expect(listing.getByTestId('enquire-said')).toContainText('Sent to');
    await page.goto('/marketplace?tab=studio');
    await expect(page.getByTestId('public-enquiry')).toHaveCount(1);
    await expect(page.getByTestId('public-enquiry')).toContainText(`share-b-${b.orgId}@e2e.test`);

    // B adds the workshop to its network, once.
    await bp.goto('/shop?tab=workshops');
    const piece = bp.locator('[data-testid="public-piece"]').filter({ hasText: 'Hand-embroidered yoke' });
    await expect(piece).toHaveCount(1);
    await piece.getByTestId('piece-network').click();
    await expect(piece.getByTestId('piece-said')).toContainText('is in your network now');
    await piece.getByTestId('piece-network').click();
    await expect(piece.getByTestId('piece-said')).toContainText('was already in your network');
    const vendors = await withOwner((sql) => sql<{ name: string }[]>`select name from vendors where org_id = ${b.orgId}::uuid`);
    expect(vendors.map((v) => v.name)).toEqual([`Kalbadevi Stitch ${a.orgId.slice(0, 6)}`]);

    // B reports the profile; a non-admin cannot moderate; the admin takes it down.
    await bp.goto('/graphic-designers');
    await profile.getByTestId('report-open').click();
    await profile.getByTestId('report-reason').selectOption('misleading');
    await profile.getByTestId('report-note').pressSequentially('Not a real workshop');
    await profile.getByTestId('report-send').click();
    await expect(profile.getByTestId('report-said')).toContainText('Reported');
    await bp.goto('/admin/moderation');
    // Prompt 16: the console refuses anyone else before a route is reached, in one sentence (sir's CMS says it for the whole panel).
    await expect(bp.getByTestId('admin-refused')).toHaveText('The platform console is for the platform’s administrators.');
  } finally {
    await other.close();
  }

  const admin = await browser.newContext();
  try {
    await useSession(admin, mod);
    const ap = await admin.newPage();
    // The console's moderation is sir's Approval queue, Reports (the old address leads there).
    await ap.goto('/admin/moderation');
    await expect(ap).toHaveURL(/\/admin\/approvals/);
    await ap.getByRole('tab', { name: /Reports/ }).click();
    const report = ap.locator('[data-report]').filter({ hasText: 'Not a real workshop' });
    await expect(report).toHaveCount(1);
    // Prompt 16: a take-down carries its reason, kept in the audit log.
    await report.getByRole('button', { name: 'Remove content' }).click();
    await ap.locator('#cms-confirm-why').pressSequentially('Reported as not a real workshop');
    await ap.getByTestId('cms-confirm-yes').click();
    await expect(report).toHaveCount(0);
  } finally {
    await admin.close();
  }

  // Taken down: A's panel says so.
  await page.goto('/graphic-designers');
  await expect(page.locator(`[data-testid="publish-row"][data-item="${ids.talent}"]`)).toHaveAttribute('data-state', 'hidden');
  await expect(page.locator(`[data-testid="publish-row"][data-item="${ids.talent}"]`)).toContainText('Taken down by the platform');
});
