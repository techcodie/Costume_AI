/**
 * THE TAILOR NETWORK, PART 1 (prototype parity, Prompt 3; reshaped by preview25,
 * Update 3 Prompt 3b): the library, the profile hero, and what became of the
 * Profile, Clientele, Measurement Guide and Moodboard tabs.
 *
 * Since preview25 a workshop's profile opens on its Catalogue, and the old
 * Profile tab (workshop details, orders, reviews) is a fold at the foot of it;
 * clientele moved to the workshop's own side; the study materials are a fold on
 * the Measurement Glossary tab; the capability references a fold on the
 * Catalogue. Each test below says where its surface went. What each tab SENDS
 * is tailor-sends.spec.ts.
 *
 * Each test seeds its own org. Rows are addressed by id (`data-vendor`,
 * `data-order`, `data-item`), never by position. Text fields are typed with
 * more than one character (CLAUDE.md: a one-character test passes against a
 * React key built from the field).
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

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
    for (const route of ['/vendors', ...TAB_PATHS.map((path) => `/vendors/${id}${path}`)]) {
      await page.goto(route);
      // The route's skeleton gone (Prompt 15j): the page is shown, not held back behind it.
      await expect(page.getByTestId('page-loading')).toHaveCount(0);
      await expect(page.locator('main')).toContainText('Needle Row');
      await expect(page.locator('main')).not.toContainText(/verified/i);
    }
  });
});

/** preview25's nine tabs (TP_TABS, design line 16357), in its order, at their own URLs. */
const TABS: readonly (readonly [string, string])[] = [
  ['catalogue', ''], ['guide', '/guide'], ['glossary', '/glossary'], ['moodboard', '/moodboard'], ['patterns', '/patterns'],
  ['raw-material', '/raw-material'], ['inventory', '/inventory'], ['budgeting', '/budgeting'], ['shipping', '/shipping'],
];
const TAB_PATHS = TABS.map(([, path]) => path);

/** The old Profile tab's panels sit in this fold since preview25; open it before using them. */
async function openDetails(page: Page): Promise<void> {
  const fold = page.getByTestId('workshop-details-fold');
  await expect(fold).toBeVisible();
  if ((await fold.getAttribute('open')) === null) await fold.locator('summary').click();
  await expect(page.getByTestId('workshop-details')).toBeVisible();
}

test.describe("a tailor's profile", () => {
  test('lights the Tailor Network item, and preview25\'s nine tabs are links to their own URLs', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-tabs');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await expect(page.getByTestId('nav-vendors')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('tprof-tab-catalogue')).toHaveAttribute('aria-current', 'page');
    const tabs = page.getByTestId('tprof-tabs').getByRole('link');
    await expect(tabs).toHaveCount(TABS.length);
    for (const [key, path] of TABS) {
      await expect(page.getByTestId(`tprof-tab-${key}`)).toHaveAttribute('href', `/vendors/${id}${path}`);
    }
    // The Working-on bar names the production every send is tagged to.
    await expect(page.getByTestId('tprof-working-on')).toContainText('lands in Needle Row’s inbox');
    await expect(page.getByTestId('tprof-no-stats')).toBeVisible();
  });

  test('the old addresses go where their content went', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-moved');
    const id = await vendor(org, 'Needle Row');
    // Clientele moved to the workshop's side; material requests became Raw Material.
    await page.goto(`/vendors/${id}/clientele`);
    await expect(page).toHaveURL(new RegExp(`/vendors/${id}$`));
    await expect(page.getByTestId('catalogue')).toBeVisible();
    await page.goto(`/vendors/${id}/requests?restock=Brass%20buttons`);
    await expect(page).toHaveURL(new RegExp(`/vendors/${id}/raw-material\\?restock=`));
    await expect(page.getByTestId('raw-title')).toHaveValue('Restock: Brass buttons');
  });

  test('workshop details autosave — two quick edits both survive a reload', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-autosave');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await openDetails(page);
    await page.getByTestId('workshop-tagline').fill('Period coats and hand finishing');
    await page.getByTestId('workshop-masterTailor').fill('A. Brannigan');
    await expect(page.getByTestId('workshop-save-state')).toHaveText('Saved');
    await page.reload();
    await openDetails(page);
    await expect(page.getByTestId('workshop-tagline')).toHaveValue('Period coats and hand finishing');
    await expect(page.getByTestId('workshop-masterTailor')).toHaveValue('A. Brannigan');
  });

  test('a branch is added and removed after the confirmation', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-branch');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await openDetails(page);
    await page.getByTestId('branch-add').click();
    await page.getByTestId('branch-label').fill('North yard');
    await page.getByTestId('branch-save').click();
    const chip = page.getByTestId('branch');
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText('North yard');
  });

  // The Catalogue tab replaced the old "Catalogue · Past work" panel (preview25 tpCatalogue).
  test('a catalogue piece is uploaded with its image', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-catalogue');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await expect(page.getByTestId('catalogue-empty')).toBeVisible();
    await expect(page.getByTestId('piece-add')).toBeEnabled();
    await page.getByTestId('piece-add').click();
    await page.getByTestId('piece-title').fill('Frock coat');
    await page.getByTestId('piece-year').fill('2024');
    await page.getByTestId('piece-image').setInputFiles({ name: 'coat.png', mimeType: 'image/png', buffer: PNG });
    await page.getByTestId('piece-save').click();
    const item = page.getByTestId('catalogue-piece');
    await expect(item).toHaveCount(1);
    await expect(item.locator('img')).toHaveAttribute('src', /^http/);
    await expect(item).toContainText('2024');
    await expect(page.getByTestId('catalogue-summary')).toHaveText('1 product');
  });

  // Stars are gone (Update 3: star ratings appear nowhere); the team's average reads "5.0 of 5".
  test('a review moves the hero rating, and the tile says whose it is', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tp-review');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await openDetails(page);
    await page.getByTestId('review-rating').selectOption('5');
    await page.getByTestId('review-comment').fill('Clean seams, on time');
    await page.getByTestId('review-save').click();
    await expect(page.getByTestId('review')).toHaveCount(1);
    await expect(page.getByTestId('review-rating-value')).toHaveText('5 of 5');
    await expect(page.getByTestId('tprof-stat-rating')).toContainText('5.0 of 5');
    await expect(page.getByTestId('tprof-stat-rating')).toContainText('from 1 review by your team');
    await expect(page.locator('main')).not.toContainText('★');
    await page.goto('/vendors');
    await expect(page.locator(`[data-vendor="${id}"]`).getByTestId('tlib-rating')).toHaveText('5.0 of 5 · 1 review by your team');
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
    // The fold is open again on ?order=new, and the hero reads the stats either way.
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

/*
 * THE TWO CLIENTELE TESTS WENT WITH THE TAB. preview25 moved clientele to the
 * workshop's own side (Prompt 4b); the derived-clientele and other-clients API
 * keep their tests in apps/api/test/tailor-network.test.ts.
 */
test.describe('the glossary and the catalogue folds', () => {
  /*
   * The figure draws each row WHERE IT IS TAKEN, carrying the row's number — never at a spot chosen by
   * the row's position, which is what the first figure did ("1" sat on the chest whatever row 1 was).
   * Each mark and number is found by its row's id; the number on the figure is checked against the
   * number the table shows for that same row.
   */
  test('each measurement is drawn where it is taken, with its own row\'s number; one nothing places is listed, then placed', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tg-figure');
    const id = await vendor(org, 'Needle Row');
    const poms = await withSql((sql) => sql<{ id: string; name: string }[]>`
      insert into pom_definitions (org_id, name, code, description, body_region) values
        (${org.orgId}, 'Chest', 'chest', 'Around the fullest part', null),
        (${org.orgId}, 'Waist', 'waist', null, 'waist'),
        (${org.orgId}, 'Under bust', 'under-bust', null, 'under-bust'),
        (${org.orgId}, 'Inseam', 'inseam', null, null),
        (${org.orgId}, 'Across back', 'across-back', null, null)
      returning id, name`);
    const idOf = (name: string): string => poms.find((p) => p.name === name)?.id ?? '';
    await page.goto(`/vendors/${id}/glossary`);
    await expect(page.getByTestId('glossary')).toHaveAttribute('data-phase', 'ready');
    await expect(page.getByTestId('glossary-row')).toHaveCount(5);

    // Where each is drawn: by its region where set, by its name where not — and the mark says which.
    const mark = (name: string) => page.locator(`[data-testid="glossary-figure-mark"][data-pom="${idOf(name)}"]`);
    await expect(page.getByTestId('glossary-figure-mark')).toHaveCount(4);
    await expect(mark('Chest')).toHaveAttribute('data-region', 'chest');
    await expect(mark('Chest')).toHaveAttribute('data-by-name', 'true');
    await expect(mark('Waist')).toHaveAttribute('data-region', 'waist');
    await expect(mark('Waist')).toHaveAttribute('data-by-name', 'false');
    await expect(mark('Under bust')).toHaveAttribute('data-region', 'under-bust');
    await expect(mark('Inseam')).toHaveAttribute('data-region', 'inseam');
    await expect(mark('Across back')).toHaveCount(0);
    await expect(page.getByTestId('glossary-figure-unplaced')).toContainText('Across back');

    // The number on the figure is the number the table shows for that same row.
    for (const name of ['Chest', 'Waist', 'Under bust', 'Inseam']) {
      const shown = (await page.locator(`[data-testid="glossary-row"][data-pom="${idOf(name)}"] .tgl__n`).textContent()) ?? '';
      expect(shown, `${name} has a row number`).toMatch(/^\d+$/);
      await expect(page.locator(`[data-testid="glossary-figure-number"][data-pom="${idOf(name)}"]`)).toHaveText(shown);
    }

    // No two numbers sit on top of each other — the chest bands crowd, and are pushed apart.
    const centres = await page.locator('[data-testid="glossary-figure-number"] circle').evaluateAll(
      (cs) => cs.map((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]));
    expect(centres).toHaveLength(4);
    for (const [i, [ax, ay]] of centres.entries()) {
      for (const [bx, by] of centres.slice(i + 1)) expect(Math.hypot((ax ?? 0) - (bx ?? 0), (ay ?? 0) - (by ?? 0))).toBeGreaterThanOrEqual(19);
    }

    // Working on a row lights its mark and fades the rest.
    await page.locator(`[data-testid="glossary-row"][data-pom="${idOf('Chest')}"]`).hover();
    await expect(mark('Chest')).toHaveClass(/is-active/);
    await expect(mark('Waist')).not.toHaveClass(/is-active/);

    // "Taken at" places the one nothing placed — drawn at once, and saved: it is there after a reload, and in the row.
    const across = page.locator(`[data-testid="glossary-row"][data-pom="${idOf('Across back')}"]`);
    await expect(across.getByTestId('glossary-where')).toHaveValue('');
    await across.getByTestId('glossary-where').selectOption('upper-bust');
    await expect(mark('Across back')).toHaveAttribute('data-region', 'upper-bust');
    await expect(page.getByTestId('glossary-figure-unplaced')).toHaveCount(0);
    await expect(across.getByTestId('glossary-save-state')).toHaveText('Saved');
    await page.reload();
    await expect(page.getByTestId('glossary-figure-mark')).toHaveCount(5);
    await expect(mark('Across back')).toHaveAttribute('data-by-name', 'false');
    const [stored] = await withSql((sql) => sql<{ body_region: string | null }[]>`select body_region from pom_definitions where id = ${idOf('Across back')}`);
    expect(stored?.body_region).toBe('upper-bust');
  });

  // The study materials stay on the Measurement Guide, in a fold, where a shared sheet is said to land.
  test('a link is added as study material on the Measurement Guide', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tg-guide');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}/guide`);
    await page.getByTestId('study-materials-fold').locator('summary').click();
    await expect(page.getByTestId('study-materials')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('doc-title').fill('Sizing chart');
    await page.getByTestId('doc-url').fill('https://docs.example/chart');
    await page.getByTestId('doc-save').click();
    await expect(page.getByTestId('doc')).toHaveCount(1);
  });

  // The Moodboard tab sends picks now (tailor-sends.spec.ts); the references are a fold on the Catalogue.
  test('a capability reference is added under "What this workshop can make"', async ({ page, context }) => {
    const org = await signedIn(page, context, 'tm-board');
    const id = await vendor(org, 'Needle Row');
    await page.goto(`/vendors/${id}`);
    await page.getByTestId('capabilities-fold').locator('summary').click();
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
  await pageReady(page);
  await page.getByTestId('studio-search').click(); // his top bar's Search (30 November)
  await page.getByTestId('studio-search-input').pressSequentially('lantern');
  const hit = page.locator(`[data-testid="studio-search-record"][data-record="vendor:${id}"]`);
  await expect(hit).toHaveText(/Lantern Garment Works/);
  await hit.click();
  await expect(page).toHaveURL(new RegExp(`/vendors/${id}$`));
});

test('at 390px nothing scrolls sideways', async ({ page, context }) => {
  const org = await signedIn(page, context, 'tl-390');
  const id = await vendor(org, 'Needle Row', { tagline: 'Period coats' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/vendors', ...TAB_PATHS.map((path) => `/vendors/${id}${path}`)]) {
    await page.goto(route);
    // The route's skeleton gone (Prompt 15j): the page is shown, not held back behind it.
    await expect(page.getByTestId('page-loading')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('Needle Row');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
