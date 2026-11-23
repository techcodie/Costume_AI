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

test.describe('the frame', () => {
  /*
   * preview25 merged Designer Home into "Designer House" and moved its rail
   * out (layer 23): the sidebar's MY SPACE opens it, Overview and Research
   * notes are its tabs, and My Library is a Menu bar dropdown whose entries
   * kept the rail's `designer-entry-*` test ids (Prompt 2b). preview36 moved
   * Clients and Vendors from the Menu bar's People into the sidebar's
   * Resources, and Production Home (/dashboard) became a Designer House tab.
   */
  test('the sidebar opens Designer House; its screens are its tabs, sidebar items and the Menu bar\'s entries, none disabled', async ({ page, context }) => {
    await signedIn(page, context, 'dh-frame');
    await page.goto('/scene');
    await page.getByTestId('nav-designer').click();
    await expect(page).toHaveURL(/\/designer$/);
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('designer-entry-overview')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('designer-entry-home')).toHaveAttribute('href', '/dashboard');
    await expect(page.getByTestId('designer-entry-research')).toHaveAttribute('href', '/designer/research');
    await expect(page.getByTestId('nav-dh-clients')).toHaveAttribute('href', '/designer/clients');
    await expect(page.getByTestId('nav-dh-vendors')).toHaveAttribute('href', '/designer/vendors');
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
    await expect(page.getByTestId('designer-today')).toContainText('0 orders due this week');
    await expect(page.getByTestId('designer-today')).toContainText('0 open material requests');
    await expect(page.getByTestId('designer-tile-productions')).toHaveText('1');
    await expect(page.getByTestId('designer-tile-spend')).toHaveText('None recorded');
    await expect(page.getByTestId('designer-activity-empty')).toBeVisible();
  });

  test('the quick-add bar saves a research note, and it appears in the feed and on Research', async ({ page, context }) => {
    await signedIn(page, context, 'dh-quick');
    await page.goto('/designer');
    await pageReady(page);
    await page.getByTestId('designer-quicknote-input').fill('Check brass button suppliers');
    await page.getByTestId('designer-quicknote-save').click();
    await expect(page.getByText('Note saved to Research')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-testid="designer-event"][data-kind="note"]')).toContainText('Check brass button suppliers');
    await page.getByTestId('designer-entry-research').click();
    await expect(page.getByTestId('research-note')).toContainText('Check brass button suppliers');
  });
});

test.describe('research notes', () => {
  /* preview36's "AI Research" tab: the button that was "Ask AI — not connected yet" opens the
     research the Menu bar opens, which searches what you keep — this note among it. */
  test('Ask Costume AI Research opens the working research, which finds a saved note; a note is private to its author', async ({ page, context, browser }) => {
    const org = await signedIn(page, context, 'dh-private');
    await page.goto('/designer/research');
    await pageReady(page);
    await page.getByTestId('research-title').fill('Naval insignia, 1812');
    await page.getByTestId('research-tags').fill('period, navy');
    await page.getByTestId('research-save').click();
    await expect(page.getByTestId('research-note')).toHaveCount(1);
    const noteId = await page.getByTestId('research-note').getAttribute('data-note');
    expect(noteId).toMatch(/^[0-9a-f-]{36}$/);

    const open = page.getByTestId('research-open');
    await expect(open).toBeEnabled();
    await expect(open).toHaveAccessibleName('Ask Costume AI Research');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('research-panel')).toHaveCount(0);
    await open.click();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByTestId('research-panel');
    await expect(panel).toBeVisible();
    await panel.getByTestId('research-question').pressSequentially('naval insignia');
    await panel.getByTestId('research-search').click();
    await expect(panel.locator(`[data-testid="research-point"][data-source="note:${noteId}"]`)).toContainText('Naval insignia, 1812');
    await panel.getByTestId('research-panel-close').click();
    await expect(page.getByTestId('research-panel')).toHaveCount(0);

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
    await expect(page.locator(`[data-testid="house-profile"][data-house="${ids.lantern}"]`)).toBeVisible();
  });

  test('closet: a piece saved with the category the select showed, and chips counting it', async ({ page, context }) => {
    await signedIn(page, context, 'dh-closet');
    await page.goto('/designer/closet');
    await expect(page.getByTestId('closet')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('closet-add').click();
    await page.getByTestId('closet-field-title').fill('Waxed field jacket');
    await page.getByTestId('closet-field-brand').fill('Loom & Lantern');
    await page.getByTestId('closet-save').click();
    await expect(page.getByTestId('closet-item')).toHaveCount(1);
    // The select showed "Outerwear" untouched; that is what was saved and counted.
    await expect(page.getByTestId('closet-chip-outerwear')).toContainText('1');
    // The count sits on the Menu bar's Closet entry now (it was the rail's).
    await expect(page.getByTestId('designer-count-closet')).toHaveText('0'); // server-rendered before the add
    await page.reload();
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
