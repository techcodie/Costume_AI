/**
 * PREVIEW36 COMPLETION — a tailor's own account opens its workshop's desk
 * (D34): keep the desk a studio's link opens, once, while signed in; from then
 * on the account's sidebar (the design's Workshop group) and its Tailor
 * Requests open it.
 *
 * What is asserted, and why it is the claim worth checking:
 *   - the keep is on the server (a claim row for this account and this link),
 *     not a cookie that happens to still be there: the desk's own cookie is
 *     cleared before the account opens the desk again;
 *   - one click from the account's sidebar lands on the desk page it names;
 *   - Tailor Requests lists what the studio sent that workshop, by request id;
 *   - the private link still opens the desk for someone with no account;
 *   - a second tailor cannot keep the same link, keeps nothing, and a crafted
 *     address for the first one's desk does not open it; a designer is never
 *     offered keeping;
 *   - the new screens fit 320px without the page scrolling sideways.
 */
import { createHash, randomBytes } from 'node:crypto';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { clickSideItem, pageReady, type Seeded, seedOrg, useSession } from './fixtures';
/* The desk's landing is not a PageShell page, so it has no hydration marker: its buttons are disabled until it
   hydrates, and an enabled button is the first touch there (pageReady is for the member's pages). */
import { withOwner } from './moodboard-helpers';

interface Studio { org: Seeded; vendor: string; link: string; token: string; request: string }

/** A designer's studio with a workshop, a live desk link to it, and one request sent to it. */
async function studio(label: string): Promise<Studio> {
  const org = await seedOrg(label);
  return withOwner(async (sql) => {
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${org.orgId}::uuid, 'Needle Row', 'Mumbai', ${org.userId}::uuid) returning id`;
    const secret = randomBytes(32).toString('base64url');
    const [l] = await sql<{ id: string }[]>`insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${org.orgId}::uuid, ${v?.id ?? ''}::uuid, ${createHash('sha256').update(secret).digest('hex')}, 'Sent to the master tailor', ${org.userId}::uuid) returning id`;
    const [r] = await sql<{ id: string }[]>`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${v?.id ?? ''}::uuid, 'manual', 'Greatcoat for Vesna', 'new', ${org.userId}::uuid) returning id`;
    return { org, vendor: v?.id ?? '', link: l?.id ?? '', token: `${org.orgId}.${secret}`, request: r?.id ?? '' };
  });
}

/** A tailor's own account: a studio of its own, persona tailor. */
async function tailor(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner((sql) => sql`update users set persona = 'tailor' where id = ${org.userId}::uuid`);
  return org;
}

async function as(browser: Browser, who: Seeded | null, width?: number): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext(width === undefined ? {} : { viewport: { width, height: 800 } });
  if (who !== null) await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

const claims = (userId: string, linkId: string) => withOwner(async (sql) =>
  (await sql<{ n: number }[]>`select count(*)::int as n from workshop_desk_claims where user_id = ${userId}::uuid and link_id = ${linkId}::uuid`)[0]?.n ?? -1);

async function noSidewaysScroll(page: Page, where: string): Promise<void> {
  const w = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(w.scroll, `${where} at 320px scrolls sideways (${w.scroll} > ${w.client})`).toBeLessThanOrEqual(w.client + 1);
}

test('a tailor keeps the desk once; afterwards the account’s sidebar and Tailor Requests open it — and the link still does', async ({ browser }) => {
  const s = await studio('wa-studio');
  const tara = await tailor('wa-tara');
  const t = await as(browser, tara);
  try {
    const page = t.page;
    await page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(page.getByTestId('desk-enter-keep')).toBeEnabled();
    await expect(page.getByTestId('desk-enter-keep')).toBeVisible();
    await page.getByTestId('desk-enter-keep').click();
    await expect(page.getByTestId('desk-hero')).toHaveAttribute('data-vendor', s.vendor);
    expect(await claims(tara.userId, s.link)).toBe(1);

    // The desk's own cookie goes; what opens the desk now is the account's keep, on the server.
    expect((await page.request.post('/api/tailor-signout')).ok()).toBe(true);
    await page.goto('/tailor');
    await expect(page.getByTestId('desk-no-session')).toBeVisible();

    // The design's Workshop group, in the account's own sidebar.
    await page.goto('/home');
    await pageReady(page);
    const workshop = ['tailor-desk', 'desk-clientele', 'desk-gallery', 'desk-vendors', 'desk-proposals', 'desk-team'];
    await expect(page.locator(workshop.map((k) => `[data-testid="nav-${k}"]`).join(', '))).toHaveCount(workshop.length);
    await clickSideItem(page, 'desk-clientele');
    await expect(page).toHaveURL(/\/tailor\/clientele$/);
    await expect(page.getByTestId('desk-hero')).toHaveAttribute('data-vendor', s.vendor);
    await expect(page.getByTestId('desk-screen-clientele')).toBeVisible();

    // Tailor Requests: what the studio sent this workshop, by request id, each opening in the desk.
    await page.goto('/tailor-requests');
    const desk = page.locator(`[data-testid="workshop-desk"][data-link="${s.link}"]`);
    await expect(desk).toHaveCount(1);
    await expect(desk.getByTestId('workshop-request')).toHaveCount(1);
    await desk.locator(`[data-testid="workshop-request"][data-request="${s.request}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/tailor/requests/${s.request}$`));
    await expect(page.getByTestId('desk-hero')).toHaveAttribute('data-vendor', s.vendor);
  } finally {
    await t.close();
  }

  // The private link, for someone with no account: exactly as before — one button, and the desk.
  const anon = await as(browser, null);
  try {
    await anon.page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(anon.page.getByTestId('desk-enter-open')).toBeEnabled();
    await expect(anon.page.getByTestId('desk-enter-keep')).toHaveCount(0);
    await anon.page.getByTestId('desk-enter-open').click();
    await expect(anon.page.getByTestId('desk-hero')).toHaveAttribute('data-vendor', s.vendor);
  } finally {
    await anon.close();
  }
});

test('a second tailor cannot keep or open the first one’s desk; a designer is never offered keeping', async ({ browser }) => {
  const s = await studio('wa-studio-2');
  const tara = await tailor('wa-tara-2');
  const tom = await tailor('wa-tom-2');
  const first = await as(browser, tara);
  try {
    await first.page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(first.page.getByTestId('desk-enter-keep')).toBeEnabled();
    await first.page.getByTestId('desk-enter-keep').click();
    await expect(first.page.getByTestId('desk-hero')).toHaveAttribute('data-vendor', s.vendor);
  } finally {
    await first.close();
  }

  const second = await as(browser, tom);
  try {
    const page = second.page;
    await page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(page.getByTestId('desk-enter-keep')).toBeEnabled();
    await page.getByTestId('desk-enter-keep').click();
    await expect(page.getByTestId('desk-enter-error')).toContainText('already kept on another account');
    expect(await claims(tom.userId, s.link)).toBe(0);
    await page.goto('/tailor/open');
    await expect(page.getByTestId('desk-open-none')).toBeVisible();
    // An address naming the first tailor's desk opens nothing for the second.
    await page.goto(`/api/workshop-desks/open?desk=${s.link}&next=%2Ftailor`);
    await expect(page.getByTestId('desk-open-closed')).toBeVisible();
    await page.goto('/tailor');
    await expect(page.getByTestId('desk-no-session')).toBeVisible();
  } finally {
    await second.close();
  }

  const designer = await as(browser, s.org);
  try {
    await designer.page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(designer.page.getByTestId('desk-enter-open')).toBeEnabled();
    await expect(designer.page.getByTestId('desk-enter-open')).toBeVisible();
    await expect(designer.page.getByTestId('desk-enter-keep')).toHaveCount(0);
  } finally {
    await designer.close();
  }
});

test('the account’s desk pages fit 320px', async ({ browser }) => {
  const s = await studio('wa-studio-320');
  const tara = await tailor('wa-tara-320');
  await withOwner((sql) => sql`insert into workshop_desk_claims (org_id, link_id, user_id) values (${s.org.orgId}::uuid, ${s.link}::uuid, ${tara.userId}::uuid)`);
  const lone = await tailor('wa-lone-320');
  const a = await as(browser, tara, 320);
  const b = await as(browser, lone, 320);
  try {
    await a.page.goto('/tailor-requests');
    await expect(a.page.getByTestId('workshop-request')).toHaveCount(1);
    await noSidewaysScroll(a.page, '/tailor-requests');
    await a.page.goto(`/tailor/enter?t=${encodeURIComponent(s.token)}`);
    await expect(a.page.getByTestId('desk-enter-keep')).toBeVisible();
    await noSidewaysScroll(a.page, '/tailor/enter');
    await b.page.goto('/tailor/open');
    await expect(b.page.getByTestId('desk-open-none')).toBeVisible();
    await noSidewaysScroll(b.page, '/tailor/open');
  } finally {
    await a.close();
    await b.close();
  }
});
