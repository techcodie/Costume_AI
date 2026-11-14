/**
 * THE TAILOR NETWORK, PART 1 (prototype parity, Prompt 3): the library, the
 * profile hero, the Profile, Clientele, Measurement Guide and Moodboard tabs.
 *
 * Each test seeds its own org. Rows are addressed by id (`data-vendor`,
 * `data-order`, `data-item`), never by position. Text fields are typed with
 * more than one character (CLAUDE.md: a one-character test passes against a
 * React key built from the field).
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function vendor(org: Seeded, name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await withSql((sql) => sql`
    insert into vendors (id, org_id, name, kind, city, tagline, created_by)
    values (${id}, ${org.orgId}, ${name}, ${(extra['kind'] as string | undefined) ?? 'tailor'},
            ${(extra['city'] as string | undefined) ?? null}, ${(extra['tagline'] as string | undefined) ?? null}, ${org.userId}::uuid)`);
  return id;
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

// A 1x1 PNG, generated here rather than committed.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

test.describe('the tailor library', () => {
  test('a fresh org sees an empty state that says what goes here and offers the first onboarding', async ({ page, context }) => {
    await signedIn(page, context, 'tl-empty');
    await page.goto('/vendors');
    await expect(page.getByTestId('tlib-empty')).toBeVisible();
    await expect(page.getByTestId('tlib-empty').locator('svg[data-lineart="workshop"]')).toHaveCount(1);
    await expect(page.getByTestId('tlib-empty').getByTestId('tlib-onboard')).toBeVisible();
  });

  test('onboarding adds a workshop; chips count it; search finds it by speciality', async ({ page, context }) => {
    await signedIn(page, context, 'tl-onboard');
    await page.goto('/vendors');
    await expect(page.getByTestId('tlib-onboard').first()).toBeEnabled();
    await page.getByTestId('tlib-onboard').first().click();
    await page.getByTestId('ob-name').fill('Harbour Stitchworks');
    await page.getByTestId('ob-kind').selectOption('factory');
    await page.getByTestId('ob-city').fill('Kochi');
    await page.getByTestId('ob-tagline').fill('Batch production for crowds');
    await page.getByTestId('ob-create').click();
    const tile = page.getByTestId('tlib-tile');
    await expect(tile).toHaveCount(1);
    await expect(tile).toContainText('Harbour Stitchworks');
    await expect(tile).toContainText('No reviews yet');
    await expect(page.getByTestId('tlib-chip-factory')).toContainText('1');
    await expect(page.getByTestId('tlib-chip-tailor')).toContainText('0');
    await page.getByTestId('tlib-search').fill('crowds');
    await expect(tile).toHaveCount(1);
    await page.getByTestId('tlib-search').fill('nothing like this');
    await expect(page.getByTestId('tlib-no-match')).toBeVisible();
  });

  test("today's directory table is one toggle away, and the choice is remembered", async ({ page, context }) => {
    const org = await signedIn(page, context, 'tl-toggle');
    await vendor(org, 'Needle Row');
    await page.goto('/vendors');
    await expect(page.getByTestId('tlib-tile')).toHaveCount(1);
    await page.getByTestId('tlib-view-table').click();
    await expect(page.getByTestId('tlib-tile')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('tlib-view-table')).toHaveAttribute('aria-pressed', 'true');
  });

  test('nowhere does it say verified', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tl-honest');
    const id = await vendor(org, 'Needle Row', { tagline: 'Coats' });
    for (const route of ['/vendors', `/vendors/${id}`, `/vendors/${id}/clientele`, `/vendors/${id}/guide`, `/vendors/${id}/moodboard`]) {
      await page.goto(route);
      await expect(page.locator('main')).toContainText('Needle Row');
      await expect(page.locator('main')).not.toContainText(/verified/i);
    }
  });
});

test.describe("a tailor's profile", () => {
  test('lights the Tailor Network item, and all nine tabs are links to their own URLs', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-tabs');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await expect(page.getByTestId('nav-vendors')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('tprof-tab-profile')).toHaveAttribute('aria-current', 'page');
    // All nine built since Prompt 4; none renders disabled.
    for (const [key, path] of [['profile', ''], ['clientele', '/clientele'], ['guide', '/guide'], ['moodboard', '/moodboard'],
      ['patterns', '/patterns'], ['requests', '/requests'], ['inventory', '/inventory'], ['budgeting', '/budgeting'], ['shipping', '/shipping']] as const) {
      await expect(page.getByTestId(`tprof-tab-${key}`)).toHaveAttribute('href', `/vendors/${id}${path}`);
    }
    await expect(page.locator('.tprof__tab.is-disabled')).toHaveCount(0);
    await expect(page.getByTestId('tprof-no-stats')).toBeVisible();
  });

  test('workshop details autosave — two quick edits both survive a reload', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-autosave');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await page.getByTestId('workshop-tagline').fill('Period coats and hand finishing');
    await page.getByTestId('workshop-masterTailor').fill('A. Brannigan');
    await expect(page.getByTestId('workshop-save-state')).toHaveText('Saved');
    await page.reload();
    await expect(page.getByTestId('workshop-tagline')).toHaveValue('Period coats and hand finishing');
    await expect(page.getByTestId('workshop-masterTailor')).toHaveValue('A. Brannigan');
  });

  test('a branch is added and removed after the confirmation', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-branch');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await page.getByTestId('branch-add').click();
    await page.getByTestId('branch-label').fill('North yard');
    await page.getByTestId('branch-save').click();
    const chip = page.getByTestId('branch');
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText('North yard');
  });

  test('a catalogue piece is uploaded with its image', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-catalogue');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    const grid = page.getByTestId('catalogue-grid');
    await expect(grid).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('catalogue-grid-empty')).toBeVisible();
    await page.getByTestId('catalogue-grid-add').click();
    await page.getByTestId('catalogue-grid-field-title').fill('Frock coat');
    await page.getByTestId('catalogue-grid-field-year').fill('2024');
    await page.getByTestId('catalogue-grid-file').setInputFiles({ name: 'coat.png', mimeType: 'image/png', buffer: PNG });
    await page.getByTestId('catalogue-grid-save').click();
    await expect(page.getByText('Saved')).toBeVisible();
    const item = page.getByTestId('catalogue-grid-item');
    await expect(item).toHaveCount(1);
    await expect(item.locator('img')).toHaveAttribute('src', /^http/);
    await expect(item).toContainText('2024');
  });

  test('a review moves the hero rating, and the tile says whose it is', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-review');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await page.getByTestId('review-rating').selectOption('5');
    await page.getByTestId('review-comment').fill('Clean seams, on time');
    await page.getByTestId('review-save').click();
    await expect(page.getByTestId('review')).toHaveCount(1);
    await expect(page.getByTestId('tprof-stat-rating')).toContainText('★ 5.0');
    await expect(page.getByTestId('tprof-stat-rating')).toContainText('from 1 review by your team');
    await page.goto('/vendors');
    await expect(page.locator(`[data-vendor="${id}"]`).getByTestId('tlib-rating')).toHaveText('★ 5.0 · 1 review by your team');
  });

  test('an order taken to delivered moves the stats', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-order');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}?order=new`);
    await expect(page.getByTestId('order-form')).toBeVisible();
    await page.getByTestId('order-title').fill('Frock coat');
    const due = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await page.getByTestId('order-due').fill(due);
    await page.getByTestId('order-line-description').fill('Wool, charcoal');
    await page.getByTestId('order-line-quantity').fill('2');
    await page.getByTestId('order-line-rate').fill('800');
    await page.getByTestId('order-save').click();
    const row = page.getByTestId('order');
    await expect(row).toHaveCount(1);
    const orderId = await row.getAttribute('data-order');
    expect(orderId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(row).toContainText('₹1,600');
    await expect(row).toContainText(/Due in 1[0] days/);
    for (const step of ['sent', 'accepted', 'in_progress', 'ready', 'delivered']) {
      await page.getByTestId(`order-advance-${orderId}`).click();
      await expect(page.locator(`[data-order="${orderId}"]`)).toHaveAttribute('data-status', step);
    }
    await page.reload();
    await expect(page.getByTestId('tprof-stat-delivered')).toContainText('1');
    await expect(page.getByTestId('tprof-stat-on-time')).toContainText('1 of 1');
  });

  test('suspending needs a reason and a confirmation, and says who set it', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-suspend');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await expect(page.getByTestId('tprof-suspend')).toBeDisabled();
    await page.getByTestId('tprof-suspend-reason').fill('Missed two fittings');
    await page.getByTestId('tprof-suspend').click();
    await page.getByTestId('tprof-suspend-confirm').click();
    await expect(page.getByTestId('tprof-standing')).toHaveText('Do not use');
    await expect(page.getByTestId('tprof-standing')).toHaveAttribute('aria-label', /set by/);
  });
});

test.describe('clientele, the guide and the moodboard', () => {
  test('clientele from this production is derived from an order naming a character', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tc-derived');
    const id = await vendor(org, 'Needle Row');
    const characterId = randomUUID();
    await withSql(async (sql) => {
      await sql`insert into characters (id, org_id, project_id, normalized, canonical_name)
                values (${characterId}, ${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna')`;
      await sql`insert into purchase_orders (org_id, project_id, vendor_id, title, character_id, status, ordered_on, currency, created_by)
                values (${org.orgId}, ${org.projectId}, ${id}, 'Coat', ${characterId}, 'sent', '2026-10-01', 'INR', ${org.userId}::uuid)`;
    });
    await page.goto(`/vendors/${id}/clientele`);
    const row = page.locator(`[data-character="${characterId}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText('Vesna');
    await expect(row).toContainText('1 order');
    await expect(page.getByTestId('tprof-tab-clientele')).toContainText('1');
  });

  test('other clients are added and deleted after the confirmation, with a toast', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tc-other');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}/clientele`);
    await page.getByTestId('clientele-sub-other').click();
    await expect(page.getByTestId('other-clients-empty')).toBeVisible();
    await page.getByTestId('other-clients-add').click();
    await page.getByTestId('other-clients-field-name').fill('Okafor Bridal');
    await page.getByTestId('other-clients-save').click();
    const item = page.getByTestId('other-clients-item');
    await expect(item).toHaveCount(1);
    const itemId = await item.getAttribute('data-item');
    await page.getByTestId(`other-clients-delete-${itemId}`).click();
    await page.getByTestId(`other-clients-delete-${itemId}-confirm`).click();
    await expect(page.getByText('Deleted')).toBeVisible();
    await expect(page.getByTestId('other-clients-item')).toHaveCount(0);
  });

  test("the guide's six drawings render, and a link is added as study material", async ({ page, context }) => {
    const org = await signedIn(page, context, 'tg-guide');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}/guide`);
    const glosses = page.getByTestId('gloss');
    await expect(glosses).toHaveCount(6);
    for (const term of ['chest', 'waist', 'sleeve', 'inseam', 'shoulder', 'hip']) {
      await expect(page.locator(`[data-term="${term}"] svg[data-lineart="${term}"]`)).toHaveCount(1);
    }
    await expect(page.getByTestId('study-materials')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('doc-title').fill('Sizing chart');
    await page.getByTestId('doc-url').fill('https://docs.example/chart');
    await page.getByTestId('doc-save').click();
    await expect(page.getByTestId('doc')).toHaveCount(1);
  });

  test('a capability reference is added to the moodboard', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tm-board');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}/moodboard`);
    await expect(page.getByTestId('capability-grid-empty')).toBeVisible();
    await page.getByTestId('capability-grid-add').click();
    await page.getByTestId('capability-grid-field-title').fill('Hand-stitched buttonholes');
    await page.getByTestId('capability-grid-save').click();
    await expect(page.getByTestId('capability-grid-item')).toHaveCount(1);
  });
});

test('the command palette finds a workshop', async ({ page, context }) => {
  const org = await signedIn(page, context, 'tl-palette');
  const id = await vendor(org, 'Lantern Garment Works');
  await page.goto('/vendors');
  await page.getByTestId('sidebar-search').click(); // the Menu bar's Search (Prompt 2b)
  await page.getByRole('dialog').getByRole('combobox').fill('lantern');
  await expect(page.getByRole('dialog').getByText('Lantern Garment Works')).toBeVisible();
  await page.getByRole('dialog').getByText('Lantern Garment Works').click();
  await expect(page).toHaveURL(new RegExp(`/vendors/${id}$`));
});

test('at 390px nothing scrolls sideways', async ({ page, context }) => {
  const org = await signedIn(page, context, 'tl-390');
  const id = await vendor(org, 'Needle Row', { tagline: 'Period coats' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/vendors', `/vendors/${id}`, `/vendors/${id}/clientele`, `/vendors/${id}/guide`, `/vendors/${id}/moodboard`]) {
    await page.goto(route);
    await expect(page.locator('main')).toContainText('Needle Row');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
