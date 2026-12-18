/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): THE FRAME.
 *
 * His five tabs are addresses: a click changes the address and the tab shown, a link opens a tab, and the back button
 * returns to the tab before. The same library is the designer's /fashion-law (Resources) and the Students workspace's
 * Fashion Laws (/students/laws); the class's own official sources are one link away, at /students/laws/sources.
 *
 * Nothing here depends on what the law library's API answers: the reads are answered by the test where an answer
 * matters (a read that fails says so; Try again reads again), so the frame is checked the same before and after the
 * API is in place. What the API answers is fashion-law-data.spec.ts's.
 */
import { AxeBuilder } from '@axe-core/playwright';
import postgres from 'postgres';
import { expect, test, type Page, type Route } from '@playwright/test';

import { LAW_TAB_LIST } from '../lib/fashion-law/tabs';
import { clickSideItem, OWNER_URL, pageReady, type Seeded, seedOrg, useSession } from './fixtures';

const FACES = 'link[rel="stylesheet"][href^="https://fonts.googleapis.com/css2?family=Archivo"]';

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await pageReady(page);
  await expect(page.getByTestId('fl-app')).toBeVisible();
}

/** The section a tab draws. */
const section = (page: Page, key: string) => {
  const testid = { lib: 'fl-tab-library', file: 'fl-tab-file', protect: 'fl-tab-protect', gloss: 'fl-tab-glossary', saved: 'fl-tab-saved' }[key];
  if (testid === undefined) throw new Error(`no section for ${key}`);
  return page.getByTestId(testid);
};

test.describe('the law library frame', () => {
  test('his five tabs, the library first; a click changes the address and the tab shown', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-tabs'));
    await open(page, '/fashion-law');

    // His five, in his order, each with his name and his address.
    expect(LAW_TAB_LIST.map((t) => t.hash)).toEqual(['library', 'file-a-design', 'protect', 'glossary', 'saved']);
    await expect(page.locator('[data-testid^="fl-tabbtn-"]')).toHaveCount(5);
    for (const t of LAW_TAB_LIST) {
      await expect(page.getByTestId(`fl-tabbtn-${t.key}`)).toContainText(t.name);
      await expect(page.getByTestId(`fl-tabbtn-${t.key}`)).toHaveAttribute('data-hash', t.hash);
    }

    // No address: the Law library.
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    await expect(section(page, 'lib')).toBeVisible();
    await expect(page.getByTestId('fl-tabbtn-lib')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Ask the right source.' })).toBeVisible();

    for (const t of [...LAW_TAB_LIST].reverse()) {
      await page.getByTestId(`fl-tabbtn-${t.key}`).click();
      await expect(page).toHaveURL(new RegExp(`/fashion-law#${t.hash}$`));
      await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', t.key);
      await expect(section(page, t.key)).toBeVisible();
      await expect(page.getByTestId(`fl-tabbtn-${t.key}`)).toHaveAttribute('aria-current', 'page');
      // Only the open tab is shown, and only its button is current.
      for (const other of LAW_TAB_LIST.filter((o) => o.key !== t.key)) {
        await expect(section(page, other.key)).toBeHidden();
        await expect(page.getByTestId(`fl-tabbtn-${other.key}`)).not.toHaveAttribute('aria-current', 'page');
      }
    }
    // A section is named as its tab is (the hidden ones are out of the page's outline).
    await expect(page.getByRole('region', { name: 'Law library' })).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Glossary' })).toHaveCount(0);
  });

  test('a link opens a tab, and the back button returns to the tab before', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-hash'));
    await open(page, '/fashion-law#glossary');
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'gloss');
    await expect(section(page, 'gloss')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Copyright and design, in plain words.' })).toBeVisible();
    // A tab is drawn when first opened: the library was never opened here.
    await expect(section(page, 'lib')).toHaveCount(0);

    await page.getByTestId('fl-tabbtn-saved').click();
    await expect(page).toHaveURL(/#saved$/);
    await expect(section(page, 'saved')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/fashion-law#glossary$/);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'gloss');
    await expect(section(page, 'gloss')).toBeVisible();
    await expect(section(page, 'saved')).toBeHidden();
    await page.goForward();
    await expect(section(page, 'saved')).toBeVisible();

    // Back to the address with no tab in it: the library again.
    await open(page, '/fashion-law');
    await page.getByTestId('fl-tabbtn-protect').click();
    await expect(page).toHaveURL(/#protect$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/fashion-law$/);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    await expect(section(page, 'lib')).toBeVisible();

    // An address that is not one of his opens the library, and changes nothing after.
    await open(page, '/fashion-law#not-a-tab');
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
  });

  test('a read that fails says which read failed and why, never an empty library; Try again reads again', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-read'));
    let libraryReads = 0;
    let stateReads = 0;
    let libraryUp = false;
    await page.route('**/api/fashion-law/library', async (route: Route) => {
      libraryReads += 1;
      if (!libraryUp) { await route.fulfill({ status: 503, json: { error: 'The library is being restocked.' } }); return; }
      await route.fulfill({ json: { books: [{ id: 'da', cat: 'design', kind: 'Statute', name: 'A test book', scope: '', blurb: '',
        chapters: [{ code: 'DA-1', title: 'A test chapter', summary: '', keywords: '', source: '' }] }] } });
    });
    await page.route('**/api/fashion-law/state', async (route: Route) => {
      stateReads += 1;
      if (stateReads < 3) { await route.fulfill({ status: 500, json: { error: 'Your drawer is stuck.' } }); return; }
      await route.fulfill({ json: { dossier: {}, letter: {}, checks: {}, matters: [], answers: [], reviews: [], versions: { dossier: null, letter: null, checks: null } } });
    });

    await open(page, '/fashion-law');
    const failed = section(page, 'lib').getByTestId('fl-read-failed');
    await expect(failed).toBeVisible();
    await expect(failed).toHaveAttribute('data-read', 'library');
    await expect(failed).toHaveAttribute('data-http', '503');
    await expect(failed).toContainText('The law library could not be read');
    await expect(failed).toContainText('The library is being restocked.');
    await expect(page.getByTestId('fl-loading')).toHaveCount(0);

    // The Glossary needs only the library; it says the same, in its own tab.
    await page.getByTestId('fl-tabbtn-gloss').click();
    await expect(section(page, 'gloss').getByTestId('fl-read-failed')).toHaveAttribute('data-read', 'library');

    // The library comes back, the kept state does not yet: the tabs that need it say that, the Glossary is drawn.
    libraryUp = true;
    await section(page, 'gloss').getByTestId('fl-read-retry').click();
    await expect(section(page, 'gloss').getByTestId('fl-read-failed')).toHaveCount(0);
    await expect(section(page, 'gloss').getByTestId('fl-loading')).toHaveCount(0);
    await page.getByTestId('fl-tabbtn-saved').click();
    const kept = section(page, 'saved').getByTestId('fl-read-failed');
    await expect(kept).toHaveAttribute('data-read', 'state');
    await expect(kept).toContainText('What you keep here could not be read');
    await expect(kept).toContainText('Your drawer is stuck.');
    expect(libraryReads).toBe(2);
    expect(stateReads).toBe(2);

    await kept.getByTestId('fl-read-retry').click();
    await expect(page.getByTestId('fl-read-failed')).toHaveCount(0);
    await expect(page.getByTestId('fl-loading')).toHaveCount(0);
    expect(stateReads).toBe(3);
  });

  test('the Resources menu reaches it, and his faces load on its pages only', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-menu'));
    await page.goto('/projects');
    await pageReady(page);
    await expect(page.locator(FACES)).toHaveCount(0);
    await clickSideItem(page, 'fashion-law');
    await expect(page).toHaveURL(/\/fashion-law$/);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-frame', 'designer');
    await expect(page.getByTestId('nav-fashion-law')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('nav-fashion-law')).toHaveAttribute('href', '/fashion-law');
    await expect(page.getByRole('heading', { level: 1, name: /Fashion law library/ })).toBeVisible();
    await expect(page.locator(FACES)).toHaveCount(1);
  });
});

test.describe('the law library, read by a screen reader', () => {
  /*
   * Every tab and the chapter reader, each once drawn: the students' axe pass reaches only the first tab, and a
   * name a button announces that is not the words it shows (the shelf's books, once) is found only where it is drawn.
   */
  test('axe finds nothing serious or critical on any tab, nor in the chapter reader', async ({ page, context }) => {
    test.setTimeout(120_000);
    await useSession(context, await seedOrg('fl-axe'));
    await open(page, '/fashion-law');
    const scan = async (where: string): Promise<void> => {
      await expect(page.getByTestId('fl-loading')).toHaveCount(0);
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      expect(serious, where).toEqual([]);
    };
    for (const t of LAW_TAB_LIST) {
      await page.getByTestId(`fl-tabbtn-${t.key}`).click();
      await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', t.key);
      await expect(section(page, t.key)).toBeVisible();
      await scan(t.key);
    }
    await page.getByTestId('fl-tabbtn-lib').click();
    await page.locator('[data-testid="fl-shelf-book"][data-book="DA"]').click();
    const card = page.locator('[data-testid="fl-chapter-card"][data-code="DA-4"]');
    await expect(card).toBeVisible();
    await card.click();
    await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', 'DA-4');
    // His reader slides in from transparent (fl-rin, 0.22s): scanned mid-way, every word reads as faint as it is.
    await page.getByTestId('fl-reader').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    await scan('the chapter reader');
  });
});

async function student(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`update users set persona = 'student', display_name = 'Rhea Sen' where id = ${org.userId}::uuid`;
  } finally {
    await sql.end();
  }
  return org;
}

test.describe('the library in the Students workspace', () => {
  test('/students/laws draws the same library in the students frame; its sources link opens the class list', async ({ page, context }) => {
    await useSession(context, await student('fl-students'));
    await open(page, '/students/laws');
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-frame', 'students');
    await expect(page.getByTestId('workspace-laws')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-testid^="fl-tabbtn-"]')).toHaveCount(5);
    await page.getByTestId('fl-tabbtn-file').click();
    await expect(page).toHaveURL(/\/students\/laws#file-a-design$/);
    await expect(section(page, 'file')).toBeVisible();

    await page.getByTestId('fl-sources-link').click();
    await expect(page).toHaveURL(/\/students\/laws\/sources$/);
    await pageReady(page);
    await expect(page.getByTestId('laws')).toBeVisible();
    await expect(page.getByTestId('fl-app')).toHaveCount(0);
    await expect(page.getByTestId('workspace-laws')).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('signed out', () => {
  for (const path of ['/fashion-law', '/students/laws', '/students/laws/sources']) {
    test(`${path} says not signed in, and draws no library`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByTestId('no-session')).toBeVisible();
      await expect(page.getByTestId('fl-app')).toHaveCount(0);
      await expect(page.getByTestId('laws')).toHaveCount(0);
    });
  }
});
