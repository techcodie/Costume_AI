/**
 * DESIGNER HOME, PART 1 (prototype parity, Prompt 5): the frame and rail, the
 * overview, research notes, clients, the closet, brands, shop bookmarks and
 * articles & glossary.
 *
 * Each test seeds its own org; rows are addressed by id; text fields are typed
 * with more than one character.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { clickSideItem, OWNER_URL, pageReady, type Seeded, seedOrg, signToken, useSession } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

test.describe('the frame', () => {
  /*
   * preview25 merged Designer Home into "Designer House" and moved its rail
   * out (layer 23): the sidebar's MY SPACE opens it, Overview and Research
   * notes are its tabs, and My Library is a Menu bar dropdown whose entries
   * kept the rail's `designer-entry-*` test ids (Prompt 2b). preview36 moved
   * Clients and Vendors from the Menu bar's People into the sidebar's
   * Resources. Its tab row is exactly four — Overview · Projects · Team
   * hierarchy · AI Research — so Production Home (/dashboard) opens from the
   * projects strip (the designer's pages as preview36, 24 November 2026).
   */
  test('the sidebar opens Designer House; its screens are its tabs, sidebar items and the Menu bar\'s entries, none disabled', async ({ page, context }) => {
    await signedIn(page, context, 'dh-frame');
    await page.goto('/scene');
    await clickSideItem(page, 'designer');
    await expect(page).toHaveURL(/\/designer$/);
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('designer-entry-overview')).toHaveAttribute('aria-current', 'page');
    // preview36's four tabs, in its order and with its labels — and no fifth.
    await expect(page.getByRole('navigation', { name: 'Designer House' }).locator('.ptabs__tab'))
      .toHaveText(['Overview', /^Projects/, 'Team hierarchy', 'AI Research']);
    await expect(page.getByTestId('designer-entry-home')).toHaveCount(0);
    await expect(page.getByTestId('designer-entry-research')).toHaveAttribute('href', '/designer/research');
    await expect(page.getByTestId('designer-production-home')).toHaveAttribute('href', '/dashboard');
    await expect(page.getByTestId('nav-dh-clients')).toHaveAttribute('href', '/directory/clients');
    await expect(page.getByTestId('nav-dh-vendors')).toHaveAttribute('href', '/directory/vendors');
    await page.getByTestId('menu-library').click();
    for (const key of ['closet', 'brands', 'shops', 'articles']) {
      await expect(page.getByTestId(`designer-entry-${key}`)).toHaveAttribute('href', /\/designer\//);
    }
    // Every entry is built now (Prompt 7): none is disabled.
    await expect(page.locator('[data-testid^="designer-entry-"][aria-disabled="true"]')).toHaveCount(0);
  });
});

test.describe('the overview', () => {
  test('a fresh org: the greeting names the member, every figure is a real zero, and the feed says nothing has happened', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dh-fresh');
    await withSql((sql) => sql`update users set display_name = 'Ines Calloway' where id = ${org.userId}::uuid`);
    await page.goto('/designer');
    await expect(page.getByTestId('designer-greeting')).toContainText('Ines Calloway');
    // preview36's tasks line, every part read: the tasks are what "Needs you" lists, summed.
    const needs = await (await page.request.get('/api/needs-me')).json() as { sources: { count: number }[] };
    expect(needs.sources.length, 'needs-me answered no sources — the sum below would be vacuous').toBeGreaterThan(0);
    const tasks = needs.sources.reduce((t, x) => t + x.count, 0);
    await expect(page.getByTestId('designer-today-tasks')).toHaveText(`${tasks} task${tasks === 1 ? '' : 's'}`);
    await expect(page.getByTestId('designer-today')).toContainText('across 1 active project');
    await expect(page.getByTestId('designer-today-invoices')).toHaveText('no pending vendor invoices');
    await expect(page.getByTestId('designer-today-chats')).toHaveText('no tailor chats waiting');
    // The four tiles, with preview36's labels and a real line under each.
    await expect(page.getByTestId('designer-tiles').locator('dt')).toHaveText(['Active Projects', 'Cast & Characters', 'Open POs', 'This Month Revenue']);
    await expect(page.getByTestId('designer-tile-productions')).toHaveText('1');
    await expect(page.getByTestId('designer-tile-productions-note')).toHaveText('+1 this month');
    await expect(page.getByTestId('designer-tile-characters-note')).toHaveText('no production house set');
    await expect(page.getByTestId('designer-tile-orders-note')).toHaveText('none overdue · 0 due this week');
    await expect(page.getByTestId('designer-tile-revenue')).toHaveText('None billed');
    await expect(page.getByTestId('designer-tile-revenue-note')).toHaveText('from sales bills sent or paid');
    await expect(page.getByTestId('designer-activity-empty')).toBeVisible();
  });

  test('This Month Revenue is the sales bills sent or paid this month, against last month', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dh-revenue');
    // Dates in the local calendar, as the page (rendered on this machine) reads "this month".
    const now = new Date();
    const day = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = day(now);
    const lastMonth = day(new Date(now.getFullYear(), now.getMonth(), 0));
    await withSql(async (sql) => {
      const [house] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Reel', ${org.userId}::uuid) returning id`;
      const bill = async (issued: string, status: string, rateMinor: number): Promise<void> => {
        const [b] = await sql<{ id: string }[]>`insert into sales_bills (org_id, production_house_id, issued_on, status, paid_on, currency, created_by)
          values (${org.orgId}, ${house?.id ?? ''}::uuid, ${issued}::date, ${status}, ${status === 'paid' ? issued : null}::date, 'INR', ${org.userId}::uuid) returning id`;
        await sql`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
          values (${org.orgId}, ${b?.id ?? ''}::uuid, 'Fitting day', 1, ${rateMinor}, ${org.userId}::uuid)`;
      };
      // This month: 30,000 sent + 20,000 paid count; a draft and a void bill do not. Last month: 10,000 paid.
      await bill(today, 'sent', 3_000_000);
      await bill(today, 'paid', 2_000_000);
      await bill(today, 'draft', 9_900_000);
      await bill(today, 'void', 9_900_000);
      await bill(lastMonth, 'paid', 1_000_000);
    });
    await page.goto('/designer');
    await expect(page.getByTestId('designer-tile-revenue')).toHaveText('₹50,000');
    await expect(page.getByTestId('designer-tile-revenue-note')).toHaveText('+₹40,000 vs last');
  });
});

test.describe('AI research', () => {
  /* preview36's "AI Research" tab: "Private AI Research", the working Costume AI Research (the
     panel the Menu bar opens, which searches what you keep), and your notes under Recent Research. */
  test('a note is written on AI Research; the Overview\'s "Ask Costume AI" bar asks the working research, which finds it; a note is private to its author', async ({ page, context, browser }) => {
    const org = await signedIn(page, context, 'dh-private');
    await page.goto('/designer/research');
    await pageReady(page);
    await expect(page.getByTestId('research-box').getByTestId('research-panel')).toBeVisible();
    await expect(page.getByTestId('research-empty')).toBeVisible();
    await page.getByTestId('research-note-title').pressSequentially('Naval insignia, 1812');
    await page.getByTestId('research-note-more').click();
    await page.getByTestId('research-note-tags').pressSequentially('period, navy');
    await page.getByTestId('research-note-save').click();
    await expect(page.getByText('Note saved to Research')).toBeVisible();
    await expect(page.getByTestId('research-note')).toHaveCount(1);
    const noteId = await page.getByTestId('research-note').getAttribute('data-note');
    expect(noteId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.locator(`[data-testid="research-note"][data-note="${noteId}"]`)).toContainText('period · navy');

    // The Overview's research bar: the question goes to the working research on the AI Research tab, asked.
    await page.goto('/designer');
    await pageReady(page);
    await page.getByTestId('designer-ask-input').pressSequentially('naval insignia');
    await page.getByTestId('designer-ask-go').click();
    await expect(page).toHaveURL(/\/designer\/research\?q=naval\+insignia$/);
    await expect(page.getByTestId('designer-entry-research')).toHaveAttribute('aria-current', 'page');
    const panel = page.getByTestId('research-box').getByTestId('research-panel');
    await expect(panel.getByTestId('research-question')).toHaveValue('naval insignia');
    await expect(panel.locator(`[data-testid="research-point"][data-source="note:${noteId}"]`)).toContainText('Naval insignia, 1812');

    const second = randomUUID();
    await withSql(async (sql) => {
      await sql`insert into users (id, email) values (${second}, ${`b-${second}@e2e.test`})`;
      await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${second}, 'designer')`;
    });
    const other = await browser.newContext();
    try {
      await useSession(other, { ...org, userId: second, token: signToken(second) });
      const theirs = await other.newPage();
      await theirs.goto('/designer/research');
      await expect(theirs.getByTestId('research-empty')).toBeVisible();
      await expect(theirs.getByTestId('research-note')).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test('the quick note sits on AI Research: one line becomes a note, and it appears in the Overview\'s feed', async ({ page, context }) => {
    await signedIn(page, context, 'dh-quick');
    await page.goto('/designer/research');
    await pageReady(page);
    await page.getByTestId('research-note-title').pressSequentially('Check brass button suppliers');
    await page.getByTestId('research-note-save').click();
    await expect(page.getByText('Note saved to Research')).toBeVisible();
    await expect(page.getByTestId('research-note')).toContainText('Check brass button suppliers');
    await page.goto('/designer');
    await expect(page.locator('[data-testid="designer-event"][data-kind="note"]')).toContainText('Check brass button suppliers');
  });
});

test.describe('the libraries', () => {
  test('clients: houses with their productions, and a personal client added and deleted with a toast', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dh-clients');
    await withSql(async (sql) => {
      const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
      await sql`update projects set production_house_id = ${h?.id ?? ''} where id = ${org.projectId}`;
    });
    await page.goto('/designer/clients');
    await expect(page.getByTestId('clients-house')).toContainText('dh-clients Feature');
    await page.getByTestId('clients-sub-personal').click();
    await expect(page.getByTestId('personal-clients-empty')).toBeVisible();
    await page.getByTestId('personal-clients-add').click();
    await page.getByTestId('personal-clients-field-name').fill('A. Okafor');
    await page.getByTestId('personal-clients-field-email').fill('a@okafor.example');
    await page.getByTestId('personal-clients-save').click();
    const item = page.getByTestId('personal-clients-item');
    await expect(item).toHaveCount(1);
    const id = await item.getAttribute('data-item');
    await page.getByTestId(`personal-clients-delete-${id}`).click();
    await page.getByTestId(`personal-clients-delete-${id}-confirm`).click();
    await expect(page.getByText('Deleted')).toBeVisible();
    await expect(page.getByTestId('personal-clients-item')).toHaveCount(0);
  });

  /*
   * preview36 7632: a money figure per client ("YTD revenue"). Here it is what
   * the client was billed this financial year (from 1 April): sent and paid
   * sales bills only, shown only where there are some. And a house's name opens
   * that house's profile, not the directory.
   */
  test('clients: billed this financial year, only where there are bills; a house’s name opens its profile', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dh-billed');
    const ids = await withSql(async (sql) => {
      const [h1] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
      const [h2] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Quiet Hour Films', ${org.userId}::uuid) returning id`;
      const [c] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${org.orgId}, 'A. Okafor', ${org.userId}::uuid) returning id`;
      const bill = async (client: { house?: string; personal?: string }, status: string, rate: number, quantity = 1): Promise<void> => {
        const [b] = await sql<{ id: string }[]>`
          insert into sales_bills (org_id, production_house_id, personal_client_id, issued_on, status, paid_on, currency, created_by)
          values (${org.orgId}, ${client.house ?? null}, ${client.personal ?? null}, current_date, ${status},
                  case when ${status}::text = 'paid' then current_date end, 'INR', ${org.userId}::uuid) returning id`;
        await sql`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
          values (${org.orgId}, ${b?.id ?? ''}, 'Costume design', ${quantity}, ${rate}, ${org.userId}::uuid)`;
      };
      // Lantern: ₹200 sent and ₹50 paid count; a ₹999 draft does not.
      await bill({ house: h1?.id ?? '' }, 'sent', 10_000, 2);
      await bill({ house: h1?.id ?? '' }, 'paid', 5_000);
      await bill({ house: h1?.id ?? '' }, 'draft', 99_900);
      // Quiet Hour has only a draft, so no figure. Okafor: one ₹75 bill.
      await bill({ house: h2?.id ?? '' }, 'draft', 12_300);
      await bill({ personal: c?.id ?? '' }, 'sent', 7_500);
      return { lantern: h1?.id ?? '', quiet: h2?.id ?? '', okafor: c?.id ?? '' };
    });
    await page.goto('/designer/clients');
    await pageReady(page);
    const lantern = page.getByTestId(`clients-billed-${ids.lantern}`);
    await expect(lantern).toContainText('Billed this financial year');
    await expect(lantern).toContainText('₹250');
    await expect(lantern).toContainText(/2 bills since 1 Apr \d{4}/);
    // The figure for Lantern is drawn, so the read has landed: Quiet Hour's absence is the answer, not a race.
    await expect(page.locator(`[data-testid="clients-house"][data-house="${ids.quiet}"]`)).toBeVisible();
    await expect(page.getByTestId(`clients-billed-${ids.quiet}`)).toHaveCount(0);

    await page.getByTestId('clients-sub-personal').click();
    const okafor = page.getByTestId(`clients-billed-${ids.okafor}`);
    await expect(okafor).toContainText('₹75');
    await expect(okafor).toContainText('1 bill since');

    await page.getByTestId('clients-sub-houses').click();
    await page.getByTestId(`clients-house-open-${ids.lantern}`).click();
    await expect(page).toHaveURL(new RegExp(`/houses/${ids.lantern}$`));
    await expect(page.locator(`[data-testid="hb-house-profile"][data-house="${ids.lantern}"]`)).toHaveAttribute("data-state", "ready");
  });

  test('closet: a piece saved with the category the select showed, badged, counted and found by preview36\'s select', async ({ page, context }) => {
    await signedIn(page, context, 'dh-closet');
    await page.goto('/designer/closet');
    await expect(page.getByTestId('closet')).toHaveAttribute('data-hydrated', 'true');
    // The wardrobe: a garment in the prototype's categories, without a photo.
    await expect(page.getByTestId('closet-count')).toHaveText('0 garments');
    await page.getByTestId('closet-add').click();
    await page.getByTestId('closet-field-title').fill('Waxed field jacket');
    await page.getByTestId('closet-field-brand').fill('Loom & Lantern');
    await page.getByTestId('closet-field-group').selectOption('Fashion Casuals');
    await page.getByTestId('closet-field-type').selectOption('Jackets');
    await page.getByTestId('closet-save').click();
    await expect(page.getByTestId('closet-item')).toHaveCount(1);
    await expect(page.getByTestId('closet-badge')).toHaveText('Jackets');
    await expect(page.getByTestId('closet-count')).toHaveText('1 garment');
    // Pushed to a day, it is on the work canvas after a reload.
    await page.getByRole('button', { name: 'Select Waxed field jacket' }).click();
    await page.getByTestId('closet-slot').selectOption('d:Sat');
    await page.getByTestId('closet-push').click();
    const saturday = page.locator('[data-testid="closet-slot-card"][data-slot="d:Sat"]');
    await expect(saturday.getByRole('button', { name: 'Remove Waxed field jacket from Saturday' })).toHaveCount(1);
    await page.reload();
    await page.getByTestId('closet-tab-canvas').click();
    await expect(saturday.getByRole('button', { name: 'Remove Waxed field jacket from Saturday' })).toHaveCount(1);
    // Its workspace, saved as a look, is in the Lookbook after a reload.
    await saturday.getByRole('button', { name: 'Open workspace →' }).click();
    await expect(page.getByTestId('closet-board-piece')).toHaveCount(1);
    await page.getByTestId('closet-look-name').fill('Site visit');
    await page.getByRole('button', { name: 'Minimal' }).click();
    await page.getByTestId('closet-look-save').click();
    await expect(page.getByTestId('closet-look')).toHaveCount(1);
    await page.reload();
    await page.getByTestId('closet-tab-lookbook').click();
    await expect(page.getByTestId('closet-look')).toContainText('Site visit');
    await expect(page.getByTestId('closet-look')).toContainText('Saturday · 1 piece');
    // An added occasion becomes a slot.
    await page.getByTestId('closet-tab-canvas').click();
    await page.getByTestId('closet-occasion-add').click();
    await page.getByTestId('closet-occasion-name').fill('Reception');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('[data-testid="closet-slot-card"][data-slot="o:Reception"]')).toHaveCount(1);
    // The count sits on My Library's Closet row in the teacher's dropdown (it was the rail's, then the Menu bar's).
    await page.getByTestId('menu-library').click();
    await expect(page.getByTestId('designer-count-closet')).toHaveText('1');
  });

  test('brands: favourite toggles, and a production is linked and counted', async ({ page, context }) => {
    await signedIn(page, context, 'dh-brands');
    await page.goto('/designer/brands');
    await expect(page.getByTestId('brands-empty')).toBeVisible();
    await page.getByTestId('brands-add').click();
    await page.getByTestId('brands-name').fill('Loom & Lantern');
    await page.getByTestId('brands-since').fill('2011');
    await page.getByTestId('brands-save').click();
    const card = page.getByTestId('brand');
    await expect(card).toHaveCount(1);
    const id = await card.getAttribute('data-brand');
    await page.getByTestId(`brand-fav-${id}`).click();
    await expect(page.getByTestId(`brand-fav-${id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId(`brand-worked-${id}`)).toContainText('Worked with 0 productions');
    await page.getByTestId(`brand-link-select-${id}`).selectOption({ label: 'dh-brands Feature' });
    await page.getByTestId(`brand-link-${id}`).click();
    await expect(page.getByTestId(`brand-worked-${id}`)).toContainText('Worked with 1 production: dh-brands Feature');
  });

  test('shops: a bookmark opens in a new tab without referrer', async ({ page, context }) => {
    await signedIn(page, context, 'dh-shops');
    await page.goto('/designer/shops');
    await page.getByTestId('shops-add').click();
    await page.getByTestId('shops-field-name').fill('Thread Street');
    await page.getByTestId('shops-field-url').fill('https://thread-street.example');
    await page.getByTestId('shops-field-tags').fill('trims, buttons');
    await page.getByTestId('shops-save').click();
    const item = page.getByTestId('shops-item');
    await expect(item).toHaveCount(1);
    const id = await item.getAttribute('data-item');
    const open = page.getByTestId(`shops-open-${id}`);
    await expect(open).toHaveAttribute('href', 'https://thread-street.example');
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(item).toContainText('trims, buttons');
  });

  test('articles: chips per production with real counts and Untagged; the glossary tab', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dh-articles');
    await withSql((sql) => sql`insert into saved_articles (org_id, project_id, title, url, created_by) values
      (${org.orgId}, ${org.projectId}, 'Ageing wool by hand', 'https://notes.example/a', ${org.userId}::uuid),
      (${org.orgId}, null, 'Bias cutting basics', 'https://notes.example/b', ${org.userId}::uuid)`);
    // preview36 made the knowledge base Articles & knowledge's first tab; saved articles are "Saved links".
    await page.goto('/designer/articles?tab=links');
    await expect(page.getByTestId('articles-item')).toHaveCount(2);
    await expect(page.getByTestId(`articles-chip-${org.projectId}`)).toContainText('1');
    await page.getByTestId('articles-chip-none').click();
    await expect(page.getByTestId('articles-item')).toHaveCount(1);
    await expect(page.getByTestId('articles-item')).toContainText('Bias cutting basics');
    await page.getByTestId('articles-tab-glossary').click();
    await expect(page.getByTestId('glossary-term').first()).toBeVisible();
  });
});

test('closet: a piece from before the categories is given one from its card, and keeps it', async ({ page, context }) => {
  await signedIn(page, context, 'dh-closet-category');
  await page.goto('/designer/closet');
  const made = await page.evaluate(async () => (await fetch('/api/closet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Old overshirt', category: 'top' }) })).status);
  expect(made).toBe(201);
  await page.reload();
  await expect(page.getByTestId('closet')).toHaveAttribute('data-hydrated', 'true');
  const open = page.getByTestId('closet-category');
  await expect(open).toHaveText('Set category');
  await open.click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('closet-set-group')).toHaveCount(0);
  await open.click();
  await page.getByTestId('closet-set-group').selectOption('Fashion Casuals');
  await page.getByTestId('closet-set-type').selectOption('Jackets');
  await page.getByTestId('closet-set-save').click();
  await expect(page.getByTestId('closet-badge')).toHaveText('Jackets');
  await page.reload();
  await expect(page.getByTestId('closet-badge')).toHaveText('Jackets');
  await expect(open).toHaveText('Category');
});

test('at 390px nothing scrolls sideways on Designer Home', async ({ page, context }) => {
  await signedIn(page, context, 'dh-390');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/designer', '/designer/research', '/designer/clients', '/designer/closet', '/designer/brands', '/designer/shops', '/designer/articles']) {
    await page.goto(route);
    await expect(page.getByTestId('designer-home')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
