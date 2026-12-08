/**
 * GRAPHIC DESIGNERS AND THE MARKETPLACE (prototype parity, Prompt 10): both
 * bar items enabled; Hire creates a job with that person; ratings come from
 * reviews; an enquiry reaches the seller's inbox; ♥ persists per user; the
 * price sort follows the stored price; nothing says "verified".
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, signToken, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

async function secondMember(browser: Browser, org: Seeded): Promise<{ page: Page; context: BrowserContext; userId: string }> {
  const userId = randomUUID();
  await withSql(async (sql) => {
    await sql`insert into users (id, email, display_name) values (${userId}, ${`b-${userId}@e2e.test`}, 'Bo Lund')`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${userId}, 'designer')`;
  });
  const context = await browser.newContext();
  await useSession(context, { ...org, userId, token: signToken(userId) });
  return { page: await context.newPage(), context, userId };
}

test('both workspace items are enabled and lead to their pages', async ({ page, context }) => {
  await signedIn(page, context, 'tm-bar');
  // The teacher's Community and Marketplace (30 November 2026): each menu's "Open the page".
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/scene');
  await page.getByTestId('menu-com').click();
  await expect(page.getByTestId('workspace-graphic-designers')).toHaveAttribute('href', '/graphic-designers');
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-mkt').click();
  await page.getByTestId('workspace-marketplace').click();
  await expect(page).toHaveURL(/\/marketplace$/);
  // His 7 December Market: it says, where it explains selling, that no payment is taken.
  await expect(page.getByTestId('market-page')).toContainText('No payment is taken on CostumeAI yet');
  // The studio view this page drew before is one address away, and says the same.
  await page.goto('/marketplace?tab=studio');
  await expect(page.getByTestId('marketplace')).toContainText('no online payment');
  await page.goto('/marketplace');
  // His menu's "Sell" opens the page with the listing form open; Browse opens it closed.
  await expect(page.getByTestId('market-page')).toHaveAttribute('data-view', 'home');
  await expect(page.getByTestId('market-form')).toHaveCount(0);
  await page.goto('/marketplace?tab=studio&sell=1');
  await expect(page.getByTestId('market-form')).toBeVisible();
});

test('talent: a person added, rated by the team, and Hire starts a job with them; nothing says verified', async ({ page, context }) => {
  await signedIn(page, context, 'tm-talent');
  await page.goto('/graphic-designers');
  await expect(page.getByTestId('talent-empty')).toBeVisible();
  await page.getByTestId('talent-add').click();
  await page.getByTestId('talent-name').fill('Wren Hollis');
  await page.getByTestId('talent-role').selectOption('surface_design');
  await page.getByTestId('talent-skills').fill('repeat prints, ikat');
  await page.getByTestId('talent-rate').fill('₹4,000 / day, as quoted');
  await page.getByTestId('talent-save').click();
  const card = page.getByTestId('talent-card');
  await expect(card).toHaveCount(1);
  const id = await card.getAttribute('data-talent');
  await expect(page.getByTestId(`talent-rating-${id}`)).toHaveText('No reviews yet');
  // preview36's chips name the people, each with its real count.
  await expect(page.getByTestId('talent-chip-surface_design')).toHaveText('Surface designers 1');
  await expect(page.getByTestId('talent')).not.toContainText(/verified/i);
  // preview36's card, with the app's figures: no portfolio yet, no jobs yet, and the rate exactly as it was quoted.
  await expect(card).toContainText('Surface designer');
  await expect(page.getByTestId(`talent-portfolio-${id}`)).toHaveText('0');
  await expect(page.getByTestId(`talent-jobs-${id}`)).toHaveText('0');
  await expect(page.getByTestId(`talent-rate-${id}`)).toHaveText('₹4,000 / day, as quoted');
  await expect(page.getByTestId(`talent-view-${id}`)).toHaveAttribute('href', `/graphic-designers/${id}`);

  await page.getByTestId(`talent-hire-${id}`).click();
  await page.getByTestId('job-title').fill('Border repeat for the lead');
  await page.getByTestId('job-save').click();
  await expect(page.getByTestId('jobs-in_progress').getByTestId('job')).toContainText('Wren Hollis');
  // The job Hire started is counted on the person's card.
  await page.getByTestId('talent-tab-talent').click();
  await expect(page.getByTestId(`talent-jobs-${id}`)).toHaveText('1');

  await page.goto(`/graphic-designers/${id}`);
  await page.getByTestId('review-rating').selectOption('4');
  await page.getByTestId('review-save').click();
  await expect(page.getByTestId('talent-profile-rating')).toHaveText('★ 4.0 · 1 review by your team');
});

/* Before the deploy, 23 November 2026: "Shared with every studio" read the studio's freelancers once, so a person
   added above it was not there to publish until the page was opened again. */
test('a person added on Community is at once in “Shared with every studio”, ready to publish — no reload', async ({ page, context }) => {
  await signedIn(page, context, 'tm-shared-refresh');
  await page.goto('/graphic-designers');
  await pageReady(page);
  const shared = page.getByTestId('publish-profile');
  await expect(shared).toContainText('Nothing of yours to publish yet.');
  await expect(shared.getByTestId('publish-row')).toHaveCount(0);

  await page.getByTestId('talent-add').click();
  await page.getByTestId('talent-name').pressSequentially('Mira Basu');
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/talent');
  await page.getByTestId('talent-save').click();
  const answer = await created;
  expect(answer.status()).toBe(201);
  const id = ((await answer.json()) as { talent?: { id?: string } }).talent?.id ?? '';
  expect(id, 'the new person has no id').toMatch(/^[0-9a-f-]{36}$/);

  await expect(shared.getByTestId('publish-row')).toHaveCount(1);
  await expect(shared.locator(`[data-testid="publish-row"][data-item="${id}"]`)).toHaveAttribute('data-state', 'private');
});

test('marketplace: the price sort follows the stored price; ♥ is per person; an enquiry reaches the seller', async ({ page, context, browser }) => {
  const org = await signedIn(page, context, 'tm-market');
  await withSql((sql) => sql`insert into market_listings (org_id, title, price_minor, currency, category, status, created_by) values
    (${org.orgId}, 'Brocade waistcoat', 450000, 'INR', 'period', 'listed', ${org.userId}::uuid),
    (${org.orgId}, 'Linen tunic', 120000, 'INR', 'modern', 'listed', ${org.userId}::uuid),
    (${org.orgId}, 'Zardozi lehenga', 950000, 'INR', 'bridal', 'listed', ${org.userId}::uuid)`);
  await page.goto('/marketplace?tab=studio');
  await expect(page.getByTestId('listing')).toHaveCount(3);
  // preview36's sort opens on "Price: Low to High", and the order follows the stored price from the start.
  await expect(page.getByTestId('market-sort')).toHaveValue('price_asc');
  await expect(page.getByTestId('listing').first()).toHaveAttribute('data-price', '120000');
  // preview36's search: a word typed in narrows the pieces to those it names, and clearing it brings them back.
  await pageReady(page);
  await page.getByTestId('market-search').pressSequentially('brocade');
  await expect(page.getByTestId('listing')).toHaveCount(1);
  await expect(page.getByTestId('listing')).toHaveAttribute('data-price', '450000');
  await page.getByTestId('market-search').fill('');
  await expect(page.getByTestId('listing')).toHaveCount(3);
  await page.getByTestId('market-sort').selectOption('price_asc');
  await expect(page.getByTestId('listing').first()).toHaveAttribute('data-price', '120000');
  await expect(page.getByTestId('listing').last()).toHaveAttribute('data-price', '950000');
  await page.getByTestId('market-sort').selectOption('price_desc');
  await expect(page.getByTestId('listing').first()).toHaveAttribute('data-price', '950000');

  const bo = await secondMember(browser, org);
  try {
    await bo.page.goto('/marketplace?tab=studio');
    const waistcoat = bo.page.getByTestId('listing').filter({ hasText: 'Brocade waistcoat' });
    const lid = await waistcoat.getAttribute('data-listing');
    await bo.page.getByTestId(`save-${lid}`).click();
    await expect(bo.page.getByTestId(`save-${lid}`)).toHaveAttribute('aria-pressed', 'true');
    await bo.page.reload();
    await expect(bo.page.getByTestId(`save-${lid}`)).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId(`save-${lid}`)).toHaveAttribute('aria-pressed', 'false');

    await bo.page.getByTestId(`custom-${lid}`).click();
    await bo.page.getByTestId('enquiry-message').fill('Could you make this in navy, size L?');
    await bo.page.getByTestId('enquiry-name').fill('Bo Lund');
    await bo.page.getByTestId('enquiry-email').fill('bo@lund.example');
    await bo.page.getByTestId('enquiry-send').click();
    await expect(bo.page.getByText('Enquiry sent to the seller')).toBeVisible();
    await bo.page.goto('/marketplace/inbox');
    await expect(bo.page.getByTestId('market-inbox-empty')).toBeVisible();
  } finally {
    await bo.context.close();
  }
  await page.goto('/marketplace/inbox');
  await expect(page.getByTestId('enquiry')).toContainText('Brocade waistcoat');
  await expect(page.getByTestId('enquiry')).toContainText('navy, size L');
});

test('at 390px nothing scrolls sideways on Graphic Designers and the Marketplace', async ({ page, context }) => {
  await signedIn(page, context, 'tm-390');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, ready] of [['/graphic-designers', 'talent'], ['/marketplace', 'market-page'], ['/marketplace?tab=studio', 'marketplace'],
    ['/marketplace/inbox', 'market-inbox-list']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
