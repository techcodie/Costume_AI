/**
 * THE TEACHER'S FRAME, 30 NOVEMBER 2026 (components/studio/StudioShell.tsx).
 *
 * His top bar, side menu and menu row around every page, from his file
 * "CostumeAI Studio 30th november.html". What these tests hold:
 *
 *  - his order and his words, so a later edit cannot drift from his design;
 *  - every item goes somewhere real: a page that answers, or Coming soon;
 *  - none of his example figures is drawn ("253 sheets", "Closet 28");
 *  - the two hand-offs (Research's question, the quick lead) arrive.
 *
 * Items are found by their names and keys, never by their place in a list.
 */
import { expect, test } from '@playwright/test';

import { SOON, SOON_BUILT, STUDIO_SIDE, STUDIO_TOP } from '../lib/studio';
import { cutOffAtRight, squeezedText } from './cut-off';
import { pageReady, seedOrg, useSession } from './fixtures';

const BAR = ['About us', 'Design Studio', 'Movie Merchandise', 'Freelance gigs', 'Costume AI Research', 'Shop', 'Marketplace', 'Community', 'Consult us'];
const GROUPS = ['my-space', 'design-studio', 'content-studio', 'operations', 'components', 'resources'];

test('his bar: eight menus around Costume AI Research, in his order', async ({ page, context }) => {
  const org = await seedOrg('studio-bar');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await expect(page.locator('[data-testid="menubar"] .sv-nb .sv-tx')).toHaveText(BAR);
  await expect(page.getByTestId('studio-frame')).toHaveAttribute('data-tone', 'B');
});

test('his side menu: six cards, and every item opens a page or says Coming soon', async ({ page, context }) => {
  const org = await seedOrg('studio-side');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  for (const slug of GROUPS) await expect(page.getByTestId(`sidebar-group-${slug}`)).toBeVisible();
  const links = page.locator('[data-testid="sidebar"] a.sv-it');
  // Every item his menu holds is drawn: the count is the menu's own, not a number to keep editing by hand.
  await expect(links).toHaveCount(STUDIO_SIDE.flatMap((g) => g.items).length);
  const hrefs = [...new Set(await links.evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? '')))];
  expect(hrefs.length).toBeGreaterThan(20);
  for (const href of hrefs) {
    const r = await page.request.get(href);
    expect(r.status(), href).toBeLessThan(400);
    if (href.startsWith('/soon/')) expect(await r.text(), href).toContain('Coming soon');
  }
});

test('none of his example figures is drawn', async ({ page, context }) => {
  const org = await seedOrg('studio-figures');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  // The cards' totals keep their box and draw nothing.
  const totals = page.locator('[data-testid="sidebar"] .sv-bg .sv-bgt .sv-cnt');
  await expect(totals).toHaveCount(6);
  for (const v of await totals.evaluateAll((els) => els.map((e) => getComputedStyle(e).visibility))) expect(v).toBe('hidden');
  // About us has no figure the app keeps: every row says his own "—".
  await page.getByTestId('menu-abt').hover();
  const counts = page.locator('[data-testid="studio-panel"] .sv-mxc');
  await expect(counts).toHaveCount(8);
  await expect(counts).toHaveText(Array.from({ length: 8 }, () => '—'));
});

test('a dropdown opens on hover, and its item opens its page', async ({ page, context }) => {
  const org = await seedOrg('studio-dropdown');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('menu-des').hover();
  await expect(page.getByTestId('studio-panel')).toHaveClass(/sv-show/);
  await page.getByTestId('designer-entry-measurements').click();
  await expect(page).toHaveURL(/\/designer\/measurements$/);
});

test('his colour dots switch the frame, and the choice is kept', async ({ page, context }) => {
  const org = await seedOrg('studio-tone');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('studio-tone-C').click();
  await expect(page.getByTestId('studio-frame')).toHaveClass(/sv-tone-g/);
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('studio-frame')).toHaveClass(/sv-tone-g/);
  await expect(page.getByTestId('studio-tone-C')).toHaveAttribute('aria-pressed', 'true');
});

/*
 * A SIDE MENU LEFT CLOSED IS CLOSED FROM THE FIRST PAINT. The choice was read by the page's code once it ran, so every
 * page drew the menu open and then slid it shut. Timing cannot show the difference; this holds the page's code back
 * (its script files are refused) and looks at what the browser draws from the HTML and the boot script alone. Before
 * the fix that was an open menu.
 */
test('a side menu closed by hand is closed on the next page before its code runs, and one opened again is open', async ({ page, context }) => {
  const org = await seedOrg('studio-side-kept');
  await useSession(context, org);
  await page.setViewportSize({ width: 1440, height: 900 });
  const menu = page.getByTestId('sidebar');
  const width = (): Promise<number> => menu.evaluate((e) => Math.round(e.getBoundingClientRect().width));
  const withoutCode = /\/_next\/static\/chunks\/.*\.js(\?.*)?$/;

  await page.goto('/designer');
  await pageReady(page);
  await expect(menu).toBeVisible();
  await page.getByTestId('sidebar-menu').click();
  await expect(page.getByTestId('studio-frame')).toHaveClass(/sv-sb-off/);
  await expect(menu).toBeHidden();

  await page.route(withoutCode, (r) => r.abort());
  await page.goto('/designer/measurements');
  await expect(page.getByTestId('studio-frame')).toBeAttached();
  // React has not run, so his class is not there: the fold is the boot script's alone.
  await expect(page.getByTestId('studio-frame')).not.toHaveClass(/sv-sb-off/);
  await expect(menu).toBeHidden();
  expect(await width(), 'the closed menu still takes room before the page’s code runs').toBe(0);
  await page.unroute(withoutCode);

  // With its code, the page keeps it closed, and the button says so.
  await page.goto('/designer/measurements');
  await pageReady(page);
  await expect(page.getByTestId('studio-frame')).toHaveClass(/sv-sb-off/);
  await expect(menu).toBeHidden();
  await expect(page.getByTestId('sidebar-menu')).toHaveAttribute('aria-pressed', 'false');

  // Opened again by hand, the next page draws it open from the first paint too.
  await page.getByTestId('sidebar-menu').click();
  await expect(menu).toBeVisible();
  await page.route(withoutCode, (r) => r.abort());
  await page.goto('/designer');
  await expect(page.getByTestId('studio-frame')).toBeAttached();
  await expect(menu).toBeVisible();
  expect(await width(), 'the menu opened by hand is folded before the page’s code runs').toBeGreaterThan(150);
  await page.unroute(withoutCode);
});

test('a Coming soon address that has since been built opens its page, and an unknown one is not found', async ({ page, context }) => {
  const org = await seedOrg('studio-soon');
  await useSession(context, org);
  // Every page he drew is built: the last of his 4 December four, Video Analysis, on 9 December 2026 (Shop designs
  // became the catalogue sir's CMS publishes, 7 December). An old link to a built one opens the page it became.
  expect(Object.keys(SOON)).toEqual([]);
  for (const [slug, href] of Object.entries(SOON_BUILT)) {
    expect(STUDIO_SIDE.some((g) => g.items.some((i) => i.href === href)) || Object.values(STUDIO_TOP).some((m) => m.home === href || m.items.some((i) => i.href === href)),
      `/soon/${slug} redirects to ${href}, which no menu item opens`).toBe(true);
  }
  await page.goto('/soon/schedules');
  await expect(page).toHaveURL(/\/schedules$/);
  await page.goto('/soon/about-team');
  await expect(page).toHaveURL(/\/about\/us#team$/);
  await page.goto('/soon/video-analysis');
  await expect(page).toHaveURL(/\/video-analysis$/);
  const r = await page.request.get('/soon/no-such-page');
  expect(r.status()).toBe(404);
});

test('a group page shows its subjects, and My Space every one of his content types, all built', async ({ page, context }) => {
  const org = await seedOrg('studio-hub');
  await useSession(context, org);
  await page.goto('/studio/operations');
  await pageReady(page);
  for (const key of ['billing', 'couriers', 'inventory-ops', 'patterns', 'report-library']) {
    await expect(page.getByTestId(`studio-card-${key}`)).toBeVisible();
  }
  await page.goto('/studio/my-space');
  await pageReady(page);
  // His four that were Coming soon on 30 November exist since 0148 (2 December 2026): each is a card of its own type.
  for (const key of ['live_concert', 'events', 'wedding', 'social_film']) {
    await expect(page.locator(`[data-testid="studio-content-type"][data-key="${key}"]`), `${key} has no card`).toHaveCount(1);
  }
  // Asked after the cards above are on the page, so it cannot pass on a strip that has not rendered.
  await expect(page.locator('[data-testid="studio-content-type"][data-soon="yes"]')).toHaveCount(0);
  // His line claimed the analysis tunes itself to the format. It does not, so, as on /content, the line says what the
  // strip holds.
  await expect(page.getByTestId('studio-content-types')).toContainText('The formats a production can be set to, and the productions using each.');
  await expect(page.getByTestId('studio-content-types')).not.toContainText(/tunes its analysis|adjust automatically/i);
  // At a phone's width: the search on its own line, content types and subjects two a row. Nothing is cut off at the
  // edge, and no text stands a few letters a line (his six columns of 55px).
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('studio-content-type')).not.toHaveCount(0);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  await expect.poll(() => squeezedText(page, 'main#main')).toEqual([]);
});

test('the quick Post a lead opens the full form holding what was typed', async ({ page, context }) => {
  const org = await seedOrg('studio-lead');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('studio-post-lead').click();
  const panel = page.getByTestId('lead-panel');
  await panel.locator('select').selectOption('Stylist');
  // More than one character: a field that loses focus after one keystroke must fail here.
  await panel.locator('#sv-lq-budget').pressSequentially('25,000');
  await panel.locator('#sv-lq-note').pressSequentially('Two sherwanis by Friday');
  await page.getByTestId('care-strip-post').click();
  await expect(page).toHaveURL(/\/gigs\?post=1/);
  await expect(page.getByTestId('gig-form-title')).toHaveValue('Stylist needed');
  await expect(page.getByTestId('gig-form-budget')).toHaveValue('₹25,000');
});

test('the Research box asks the Research page', async ({ page, context }) => {
  const org = await seedOrg('studio-research');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('workspace-ai-research').click();
  await page.getByTestId('research-composer').locator('textarea').pressSequentially('Mughal court dress');
  await page.getByTestId('research-composer-run').click();
  await expect(page).toHaveURL(/\/research\?q=Mughal\+court\+dress|\/research\?q=Mughal%20court%20dress/);
});

test('on a 1366px laptop his top bar stays inside the window, and its bell still opens', async ({ page, context }) => {
  const org = await seedOrg('studio-bar-1366');
  await useSession(context, org);
  // 1349 is a 1366px screen less Windows' 17px scrollbar, the width sir's window gives the page.
  await page.setViewportSize({ width: 1349, height: 768 });
  await page.goto('/designer');
  await pageReady(page);
  await expect(page.getByTestId('bell-button')).toBeAttached();
  await expect.poll(() => cutOffAtRight(page, '.sv-tb')).toEqual([]);
  await page.getByTestId('bell-button').click();
  await expect(page.getByTestId('bell-panel')).toBeVisible();
});

/* Inside the window was not enough: at 1349 the bell slid over the trial's notice and the search button shrank to a
   sliver, and at 1519 the bell was past the edge (the UI sweep, 9 December 2026). At each width a laptop gives the
   page, nothing in the row lies over anything else, nothing is squeezed, and every utility keeps its name. */
for (const width of [1519, 1349, 1263]) {
  test(`at ${width}px his top bar's pieces stand side by side, none squeezed or covered`, async ({ page, context }) => {
    const org = await seedOrg(`studio-bar-${width}`);
    await useSession(context, org);
    await page.setViewportSize({ width, height: 768 });
    await page.goto('/designer');
    await pageReady(page);
    await expect(page.getByTestId('plan-banner')).toBeVisible();
    const row = page.locator('.sv-tb .sv-tbr');
    // His six utilities, then Sign out (13 December 2026), which is the app's and keeps its word at every width.
    await expect(row.locator('.sv-uu > *')).toHaveCount(7);
    const laid = (): Promise<string[]> => row.evaluate((tbr) => {
      const items = Array.from(tbr.querySelectorAll(':scope > :not(.sv-tbn), :scope > .sv-tbn > *'));
      const edge = document.documentElement.clientWidth;
      const out: string[] = [];
      const name = (e: Element): string => e.getAttribute('data-testid') ?? e.className;
      for (const [i, a] of items.entries()) {
        const ra = a.getBoundingClientRect();
        if (ra.right > edge) out.push(`${name(a)} ends ${Math.round(ra.right - edge)}px past the window`);
        if (a.scrollWidth > a.clientWidth + 1) out.push(`${name(a)} squeezed`);
        for (const b of items.slice(i + 1)) {
          const rb = b.getBoundingClientRect();
          if (ra.right > rb.left + 0.5 && rb.right > ra.left + 0.5) out.push(`${name(a)} over ${name(b)}`);
        }
      }
      return out;
    });
    await expect.poll(laid).toEqual([]);
    expect(await page.getByTestId('studio-search').evaluate((b) => b.getBoundingClientRect().width)).toBeGreaterThanOrEqual(38);
    // Signed in, his Register is the account's menu, so it is named Account.
    for (const n of ['Support', 'Post a lead', 'Send proposal', 'My Library', 'Notepad', 'Account', 'Sign out']) {
      await expect(row.getByRole('button', { name: n, exact: true })).toBeVisible();
    }
  });
}

/* The side menu's account line squeezed its three pieces: "Sign out" broke over two lines and the plan's "›" stood on a
   line of its own (the UI sweep, 9 December 2026). Each piece is one line. */
test('the side menu names the role, Sign out and the plan, each on one line', async ({ page, context }) => {
  const org = await seedOrg('studio-account-line');
  await useSession(context, org);
  await page.setViewportSize({ width: 1349, height: 768 });
  await page.goto('/designer');
  await pageReady(page);
  await expect(page.getByTestId('plan-chip')).toBeVisible();
  const pieces = page.locator('.sv-sb .sv-bwho > *');
  await expect(pieces).toHaveCount(3);
  await expect.poll(() => pieces.evaluateAll((ps) => ps.filter((p) => {
    const s = getComputedStyle(p);
    const line = Number.isNaN(parseFloat(s.lineHeight)) ? parseFloat(s.fontSize) * 1.4 : parseFloat(s.lineHeight);
    return p.getBoundingClientRect().height > line * 1.6;
  }).map((p) => p.textContent))).toEqual([]);
});

test('on a phone the page head keeps its captions whole, and says a line once', async ({ page, context }) => {
  const org = await seedOrg('studio-head-phone');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/care', '/roles', '/plans']) {
    await page.goto(path);
    await pageReady(page);
    const captions = page.locator('.pageshell__svhead .sv-sp-head > .sv-ms-sub:not(:empty)');
    await expect(captions.first()).toBeVisible();
    // Each caption shows every letter: before, two shared ~20px beside the title and read "W…" and "N…".
    await expect.poll(() => captions.evaluateAll((cs) => cs.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => `${path}: ${c.textContent}`))).toEqual([]);
  }
  // /roles printed its purpose twice, once as the line under the title and once as the crumb.
  await page.goto('/roles');
  await pageReady(page);
  await expect(page.locator('.pageshell__svhead').getByText('Eight roles, and where each starts', { exact: true })).toHaveCount(1);
});

test('on a phone the pages drawn beside his side menu fill the window, and their head rows stay inside it', async ({ page, context }) => {
  const org = await seedOrg('studio-phone-bodies');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  // Mood boards took the side menu's 330px off the window, which a phone has folded away: its body was 60px wide and
  // its intro one word a line (the UI sweep, 9 December 2026).
  await page.goto('/designer/moodboards');
  await pageReady(page);
  const body = page.locator('.sv-mbb[data-body]');
  await expect(body).toBeVisible();
  await expect.poll(() => body.evaluate((b) => b.getBoundingClientRect().width / document.documentElement.clientWidth)).toBeGreaterThan(0.85);
  // Community's head did not wrap, so its counts ran past the edge; Billing's period, Catalog and Inventory, too.
  for (const [path, inHead] of [['/graphic-designers', '.sv-cu-on'], ['/designer/billing', '.obl-hb .obl-pill']] as const) {
    await page.goto(path);
    await pageReady(page);
    await expect(page.locator(inHead).first()).toBeVisible();
    await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  }
});
