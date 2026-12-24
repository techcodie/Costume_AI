/**
 * THE SURFACES THE AUDIT SAID DID NOT EXIST.
 *
 * `docs/reachability.md` listed eight capabilities a person could not reach.
 * These assert the ones now built are reachable BY CLICKING — not by knowing a
 * URL, which the audit's own definition excludes.
 *
 * Each test asserts the thing the surface exists to say, not that a page loads.
 * A page that renders and states nothing is the failure the audit found.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/* From lib/, not components/ — see lib/nav.ts for why the inventory is split. */
import { SOON, STUDIO_SIDE } from '../lib/studio';
import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';
import { pageOnDisk } from './route-on-disk';
import { openProjectsManage } from './projects-helpers';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');
/** A uuid no row has: a parameterised page scanned signed out must refuse before it reads anything. */
const NOWHERE_ID = '11111111-1111-4111-8111-111111111111';


test.describe('what a person can now reach', () => {
  test('the nav reaches every built page, and unbuilt ones stay disabled', async ({ page, context }) => {
    const org = await seedOrg('reach-nav');
    await useSession(context, org);
    await page.goto('/scene');

    /* Dashboard left the designer's sidebar in preview36 (layer 26); it is
       Designer House's Production Home tab, reached that way in dashboard.spec. */
    for (const [key, href] of [
      ['merchandise', '/merchandise'], ['dh-styling', '/designer/styling'], ['dh-clients', '/designer/clients'],
      ['vendors', '/vendors'],
      ['scene', '/scene'], ['characters', '/characters'],
      ['projects', '/projects'],
      ['moodboard', '/moodboards'],
      ['houses', '/houses'], ['settings', '/settings'],
      ['designer', '/designer'], ['billing', '/designer/billing'],
    ] as const) {
      const item = page.getByTestId(`nav-${key}`);
      await expect(item, `nav-${key} should be built`).toHaveAttribute('data-built', 'true');
      await expect(item).toHaveAttribute('href', href);
    }

    /*
     * PAGES THAT LEFT THE SIDEBAR ARE STILL ONE CLICK AWAY (Update 2, Prompt
     * 2b). Summary, Revision History and the Master Breakdown are reports in
     * the Reports library; the Costume Workspace is Scene Studio's fourth tab;
     * Cast & Mood is a tab beside Characters; the budget plan is reached from
     * Budgeting; Movie Merchandise is in the Menu bar. Since navigation
     * followed preview36, Embroidery Studio is a tab of Design & styling,
     * Design Requests a tab of Mood board, and the Library (All folders) the
     * care strip's pill, where preview36 draws it. Each is asserted where it
     * now lives, so a page cannot fall out of reach without this going red.
     */
    await page.getByTestId('menu-mer').click();
    await expect(page.getByTestId('workspace-merchandise')).toHaveAttribute('href', '/merchandise');
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-library').click();
    await expect(page.getByTestId('menu-lib-open')).toHaveAttribute('href', '/library');
    await page.keyboard.press('Escape');
    await page.goto('/designer/styling?tab=workspace');
    await expect(page.getByTestId('styling-tab-embroidery')).toHaveAttribute('href', '/embroidery');
    await page.goto('/moodboards');
    await expect(page.getByTestId('mood-tab-requests')).toHaveAttribute('href', '/design-requests');
    // And back: each tab page names its parent's tab, and lights its parent in the sidebar.
    await page.goto('/embroidery');
    await expect(page.getByTestId('styling-tab-styling')).toHaveAttribute('href', '/designer/styling?tab=workspace');
    await expect(page.getByTestId('nav-dh-styling')).toHaveAttribute('aria-current', 'page');
    await page.goto('/design-requests');
    await expect(page.getByTestId('mood-tab-boards')).toHaveAttribute('href', '/moodboards');
    await expect(page.getByTestId('nav-moodboard')).toHaveAttribute('aria-current', 'page');

    await page.goto('/reports');
    for (const href of ['/summary', '/history', '/breakdown/print']) {
      await expect(page.locator(`main a[href="${href}"]`).first(), `/reports links ${href}`).toBeVisible();
    }
    await page.goto('/characters');
    await expect(page.getByTestId('characters-tab-cast')).toHaveAttribute('href', '/cast');
    await page.goto('/costume');
    await expect(page.locator('[data-testid="scene-tab"][data-tab="costume"]')).toHaveAttribute('aria-current', 'page');

    /*
     * AND STILL HONEST ABOUT WHAT IS UNBUILT: visible, disabled, no href — and
     * exactly the items `lib/nav.ts` gives no href. Prompt 11 built the last
     * three that waited (Content Studio, Budgeting, Reports); Tailor Requests
     * waits on Update 3's Prompt 3b and gets its href in the commit that
     * builds its route.
     */
    await page.goto('/scene');
    for (const [key, href] of [['content-studio', '/content-studio'], ['budget', '/budget'], ['report-library', '/reports']] as const) {
      const item = page.getByTestId(`nav-${key}`);
      await expect(item, `nav-${key} should be built`).toHaveAttribute('data-built', 'true');
      await expect(item).toHaveAttribute('href', href);
    }
    /* The teacher's side menu names pages not built yet; each goes to its Coming soon page, never nowhere. */
    const soon = STUDIO_SIDE.flatMap((g) => g.items).filter((i) => i.href.startsWith('/soon/'));
    const unbuilt = page.locator('[data-testid="sidebar"] [data-testid^="nav-"][data-built="false"]');
    await expect(unbuilt).toHaveCount(soon.length);
    expect(await unbuilt.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).toEqual(soon.map((i) => i.href));
    await expect(page.locator('[data-testid="sidebar"] [data-testid^="nav-"]:not([href])')).toHaveCount(0);
  });

  /**
   * ── ONE ICON SET, NOT TWO ──
   *
   * The rail carried thirteen monochrome glyphs and five full-colour emoji
   * (a mask, a ruler, a spool, a printer, sparkles). The emoji render in the
   * platform's own palette, which no token here controls, so on the one
   * surface visible from every screen the product looked like two designs
   * stacked — the editorial one, and whatever the operating system ships.
   *
   * The icons are decorative (`aria-hidden`), so this asserts appearance
   * rather than meaning: nothing in the rail may carry Emoji_Presentation,
   * which is the property that makes a glyph ignore the surrounding colour.
   */
  test('the navigation icons are one set, not glyphs plus emoji', async ({ page, context }) => {
    const org = await seedOrg('reach-nav-icons');
    await useSession(context, org);
    await page.goto('/scene');

    /* The teacher's side menu draws its subjects as words with his arrow; the words carry no emoji. */
    const icons = page.locator('[data-testid="sidebar"] a.sv-it');
    /*
     * Non-vacuity: an empty rail would satisfy every assertion below.
     *
     * AGAINST THE CONSTANT, NOT A LITERAL. This read `toHaveCount(18)` and
     * went red the moment two items were added to the rail — on a change that
     * had nothing to do with icons. A hand-maintained number in a test is the
     * shape `scripts/no-skips.mts` was rewritten to remove: two contributors
     * edit it, the arithmetically correct merge is a value neither of them
     * wrote, and git merges it without a conflict. `NAV_ITEM_COUNT` is derived
     * from GROUPS and is already imported here for exactly this.
     */
    await expect(icons).toHaveCount(STUDIO_SIDE.flatMap((g) => g.items).length);

    const emoji = await icons.evaluateAll((nodes) => nodes
      .map((n) => n.textContent ?? '')
      .filter((t) => /\p{Emoji_Presentation}/u.test(t)));
    expect(emoji, `these nav icons render as colour emoji: ${emoji.join(' ')}`).toEqual([]);
  });

  /**
   * `character_aliases` was written on every parse since the beginning and read
   * by nothing. The cues are the evidence behind a merge, and until now they
   * were reachable only with psql.
   */
  test('the cast page shows the cues behind each name', async ({ page, context }) => {
    const org = await seedOrg('reach-cast');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto('/cast');
    await expect(page.getByTestId('cast-page')).toBeVisible();
    const rows = page.getByTestId('cast-row');
    expect(await rows.count()).toBeGreaterThan(0);
    // The cues, which is the whole reason this page exists.
    await expect(page.getByTestId('cast-aliases').first()).toBeVisible();
    // And it says it cannot be corrected, rather than looking editable.
    await expect(page.getByTestId('cast-not-editable')).toContainText(/can be corrected yet/i);
  });

  /**
   * Mood was CLI-only, so nobody but a developer could assess it — and mood is
   * model output rendered to users. DECLINED is its own state and must not
   * read as a gap.
   */
  test('the mood page keeps declined separate from not-analysed', async ({ page, context }) => {
    const org = await seedOrg('reach-mood');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto('/cast');
    await expect(page.getByTestId('mood-page')).toBeVisible();
    await expect(page.getByTestId('mood-declined')).toBeVisible();
    await expect(page.getByTestId('mood-not-analysed')).toBeVisible();
    // The distinction stated in words, not just two numbers side by side.
    await expect(page.getByTestId('mood-page')).toContainText(/Declined is an answer, not a gap/i);
  });

  /**
   * `GET /v1/projects` existed from the beginning and no UI called it, so the
   * product looked single-production while the API was not.
   */
  test('productions are listed, and the read-only limit is stated', async ({ page, context }) => {
    const org = await seedOrg('reach-projects');
    await useSession(context, org);

    await page.goto('/projects');
    // preview36's cards first; the table and the switcher are under "Manage productions".
    await expect(page.getByTestId('project-card')).toHaveCount(1);
    await openProjectsManage(page);
    await expect(page.getByTestId('projects-page')).toBeVisible();
    await expect(page.getByTestId('project-row')).toHaveCount(1);
    await expect(page.getByTestId('project-current')).toBeVisible();
    /*
     * THE LIMIT THAT IS STILL TRUE.
     *
     * This asserted the page says "Read-only", which stopped being true when
     * the title became editable — the production's name is the heading on the
     * printed master breakdown and on every per-character plot, so leaving it
     * unchangeable meant every document the product prints was headed
     * "Untitled Development Project".
     *
     * THAT LIMIT IS GONE. The sentence used to say the session pinned one
     * production and there was no creating and no switching; a session model
     * exists now, so the page says where the selection LIVES instead, and the
     * controls that act on it are asserted below rather than its absence.
     *
     * The old assertion is not merely deleted: what replaces it is the claim a
     * reader now relies on, and the two controls that make it true.
     */
    await expect(page.getByTestId('projects-selection-lives-in-the-session'))
      .toContainText(/held in the session/i);
    await expect(
      page.getByTestId('psw-current'),
      'the current production must be marked, and from the session',
    ).toBeVisible();
    await expect(
      page.getByTestId('psw-create'),
      'a production must be creatable — reachability.md item 4',
    ).toBeVisible();
    /* And the page must no longer claim the thing it now does. */
    await expect(page.getByText(/does not exist yet/i)).toHaveCount(0);
    await expect(
      page.getByTestId('project-rename-start'),
      'the title must be changeable — it is the heading on the printed breakdown',
    ).toBeVisible();
  });

  /**
   * THE SPEND METER. Every charge went to a file on one developer's machine;
   * a user saw an estimate before each run and never a total.
   */
  test('spend to date is visible where spending happens', async ({ page, context }) => {
    const org = await seedOrg('reach-spend');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    const meter = page.getByTestId('spend-meter');
    await expect(meter).toBeVisible({ timeout: 15_000 });
    // Nothing spent is NOT zero — it is a statement about an empty ledger.
    await expect(page.getByTestId('spend-total')).toContainText(/nothing spent yet|\$/);
  });
});

/**
 * THE NAV COUNT, ASSERTED RATHER THAN CARRIED AS A TALLY.
 *
 * `Sidebar.tsx`'s header comment used to open with a hand-written count —
 * exactly the kind of shared number every contributor who enables an item has
 * to hand-edit, which either collides on the same line or merges cleanly into
 * a value nobody actually wrote. `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS` are the
 * fix: computed from `GROUPS`, never written down. This test reads those
 * exports and checks them against two things that cannot be talked out of
 * disagreeing — the actual rendered DOM, and the actual filesystem.
 *
 * NOTHING HERE NAMES A SPECIFIC KEY. The test above this one hardcodes which
 * items are built and which one is still "SOON", and moodboards enabling its
 * own item already broke that once — the fix was moving the example to a
 * different key. This test is written so that never has to happen again: it
 * derives "which keys should be built" from `BUILT_ITEM_KEYS` itself, so a
 * sibling branch enabling an item changes what the export contains, not
 * whether this test is still correct.
 */
test.describe('the nav count is asserted, never carried as a tally', () => {
  test('the teacher\'s side menu agrees with the rendered nav and the filesystem', async (
    { page, context },
  ) => {
    const org = await seedOrg('reach-nav-count');
    await useSession(context, org);
    await page.goto('/scene');

    const items = page.locator('[data-testid="sidebar"] [data-testid^="nav-"]');
    // An auto-retrying assertion FIRST. A one-shot `count()` here would race the
    // sidebar's first render and could pass having looked at zero items.
    const all = [...STUDIO_SIDE.flatMap((g) => g.items), { key: 'settings', href: '/settings' }];
    await expect(items, 'the rendered side menu should have every item of the teacher\'s').toHaveCount(all.length);

    const builtKeys = new Set(all.filter((i) => !i.href.startsWith('/soon/')).map((i) => i.key));
    const seenBuilt = new Set<string>();
    const total = await items.count();
    for (let i = 0; i < total; i += 1) {
      // `nth(i)` only walks a set the count assertion above already fixed in
      // place — every check below is keyed on the testid read off the element
      // itself, never on `i`.
      const item = items.nth(i);
      const testId = await item.getAttribute('data-testid');
      const key = testId?.replace(/^nav-/, '') ?? '';
      const shouldBeBuilt = builtKeys.has(key);
      if (shouldBeBuilt) seenBuilt.add(key);

      await expect(item, `nav-${key} data-built should be ${shouldBeBuilt}`)
        .toHaveAttribute('data-built', String(shouldBeBuilt));

      if (shouldBeBuilt) {
        const href = await item.getAttribute('href');
        expect(href, `nav-${key} is built but rendered no href`).not.toBeNull();
        // Strips a `?script=` query — see Sidebar's `withScript` — and a `#section`. This suite
        // never navigates with one, but a route check should not depend on that
        // staying true.
        const route = (href as string).split(/[?#]/)[0] ?? '';
        const onDisk = pageOnDisk(route);
        expect(
          onDisk,
          `nav-${key} points at "${route}", which has no page.tsx under apps/web/app — `
            + 'a visible nav item must never be a dead link.',
        ).toBe(true);
      } else {
        // Not built yet: the teacher's item still goes somewhere, to the page that says Coming soon.
        const href = (await item.getAttribute('href')) ?? '';
        expect(href, `nav-${key} is unbuilt and must go to its Coming soon page`).toMatch(/^\/soon\//);
        expect(SOON[href.slice('/soon/'.length)], `${href} is not in SOON`).toBeDefined();
      }
    }

    // THE OTHER DIRECTION: a key BUILT_ITEM_KEYS names but that never rendered
    // — a stale entry, a typo against GROUPS — would otherwise pass silently,
    // since the loop above only visits what the DOM actually produced.
    expect(
      [...builtKeys].filter((k) => !seenBuilt.has(k)),
      'the teacher\'s side menu names a built key that did not render',
    ).toEqual([]);
  });
});

/**
 * EVERY ROUTE, SIGNED OUT — a literal list, because a route nothing scans is a
 * route that can say anything.
 *
 * ── THE DISTINCTION THIS EXISTS FOR ──
 *
 * An empty page and a refused page look identical, and only one of them is
 * honest. It is the same distinction as "declined mood" against "not
 * analysed", which `CLAUDE.md` records as having already been a bug here, and
 * the same one `unreadable-is-not-empty.spec.ts` holds for a failed read.
 *
 * ── WHY IT WAS NEEDED ──
 *
 * Auth was written when ten routes existed; there are twenty-three now. Eleven
 * of them rendered `<DevSignIn />` as their signed-out branch, and `DevSignIn`
 * RETURNS NULL when the shim is off — so on a real deployment, with no
 * `DEV_LOGIN=1`, a signed-out visitor to `/budget` or `/settings` got a page
 * with a heading and nothing underneath it. Not a refusal. Not a form. An
 * empty screen that looked like a production with no data in it.
 *
 * Four print surfaces each carried their own bare `<p>Not signed in.</p>` with
 * no test id, which is a refusal nothing can scan.
 *
 * ── TWO LISTS, BECAUSE THE RIGHT ANSWER DIFFERS ──
 *
 * A data screen offers the sign-in form. A PRINT surface refuses and says
 * where to go instead: a sheet whose purpose is to be printed must not render
 * a password field, or it ends up on paper.
 */
const SIGNED_OUT_OFFERS_FORM = [
  /* The teacher's group pages and Coming soon (30 November 2026), by one real slug each. */
  '/studio/my-space', '/soon/schedules',
  /* His Components encyclopedia (30 November file, built 2 December 2026), and one subject. */
  '/components', '/components/garments',
  /* His Coming soon pages, built 3 December 2026: Schedules, Call sheets, Consult us (and one service),
     the Notepad, Write Your Own Scenes and Audio transcriptions. */
  '/schedules', '/call-sheets', `/call-sheets/${NOWHERE_ID}`, '/consult', '/consult/design', '/notes',
  '/write-scenes', '/transcription/audio',
  /* His Scene Research tool (3 December 2026), and his Video Analysis (7 December file, built 9 December 2026). */
  '/scene-research', '/video-analysis',
  /* His 4 December "Plan a collection for movie" (My Space). */
  '/collection-plan',
  /* His 4 December Movie Merchandise tab "My selected movie merchandise". */
  '/merchandise/selected',
  '/scene', '/costume', '/cast', '/characters', '/measurements',
  '/measurements/specs', '/measurements/families', '/measurements/analytics',
  '/summary', '/history', '/dashboard', '/budget', '/budget/actuals',
  // The per-draft plan, at its own address since the teacher's Budgeting (2 December 2026) took /budget.
  '/budget/plan',
  '/vendors', '/moodboards', '/houses', '/settings', '/projects', '/embroidery',
  '/content',
  // Arrived with the moodboards branch; each renders the shared NoSession panel.
  '/design-requests', '/merchandise', '/merchandise/designs',
  '/students', '/students/glossary', '/students/library', '/students/moodboards',
  // Scene Studio's character scripts: one character's scenes and lines.
  '/scene/character',
  // Scene Studio's costume flow: every character across every scene.
  '/scene/flow',
  // Scene Studio's fifth view, sir's 10 December Look studio.
  '/scene/looks',
  // Designer Home (Prompt 5).
  '/designer', '/designer/research', '/designer/clients', '/designer/closet',
  '/designer/brands', '/designer/shops', '/designer/articles',
  // Designer Home (Prompt 6).
  '/designer/billing', '/designer/billing/sales', '/designer/billing/orders', '/designer/billing/vouchers',
  '/designer/billing/expenses', '/designer/vendors', '/designer/couriers', '/designer/inventory', '/designer/patterns',
  // Sir's 7 December Billing and Inventory took /designer/billing and /designer/inventory; what they drew before moved here.
  '/designer/billing/purchase', '/designer/inventory/master',
  // Prompt 7.
  '/designer/moodboards', '/designer/made-to-measure', '/designer/measurements', '/designer/styling', '/designer/tech-packs',
  // Sir's 7 December Design customizations and styling took /designer/styling; the try-on it drew before moved here.
  '/designer/styling?tab=workspace',
  // Prompt 11.
  '/content-studio', '/reports', '/budget/overview',
  // Prompt 10.
  '/graphic-designers', '/marketplace', '/marketplace/inbox',
  // Prompt 9.
  '/students/assignments', '/students/feedback', '/students/budgeting', '/students/patterns', '/students/prints', '/students/styles', '/students/closet', '/students/community', '/students/chat', '/students/laws',
  /* A student's registration with their studio, and the queue its teacher or owner decides (10 December file, 0191). */
  '/students/register', '/students/registrations',
  // Update 3, Prompt 3b: every send to a workshop is a request, read here.
  '/tailor-requests',
  // preview36 completion (D34): the desk a tailor's own account keeps — a member's page, so the member's sign-in.
  '/tailor/open',
  // Update 4, Phase 2: a new production's full-page setup.
  '/projects/new',
  // The full-page setup, beside the teacher's step-by-step wizard at /projects/new.
  '/projects/new/setup',
  // Update 4, Phase 2: Designer House's Projects and Team hierarchy tabs, and "Prepare a proposal".
  '/designer/projects', '/designer/hierarchy', '/designer/proposal',
  // Update 4, Phase 3: the Discussion room.
  '/discussion',
  // Update 4, Phase 4: the Library.
  '/library',
  // Update 4, Phase 5: Billing's bank statements, and bills kept from paper.
  '/designer/billing/statements', '/designer/billing/upload',
  // Update 4, Phase 6: freelance gigs, and the Shop.
  '/gigs', '/shop',
  // Update 4, Phase 7: Costume AI research over everything you keep, Ask Costume AI, the Image workspace and Video transcription.
  '/research', '/ask', '/image-workspace', '/transcription',
  // Update 4, Phase 8: Plans & pricing, Customer care, and the eight roles.
  '/plans', '/care',
  // Update 5, Prompt 12: the care details and the training videos, for the platform's administrators.
  '/admin/settings', '/admin/training',
  // Update 5, Prompt 6: your home and your account.
  '/home', '/account', '/account/notifications',
  // Update 5, Prompt 8: the portals and the cast's own space.
  '/portal/house', '/portal/cast', '/portal/reviews', '/me/gallery', '/me/measurements', '/me/moodboards',
  // Update 5, Prompt 9: moderation.
  '/admin/moderation',
  // Update 5, Prompt 10: AI budgets, for the platform's administrators.
  '/admin/ai-budgets',
  // Update 5, Prompt 11: the studio's billing; organisations (platform settings are Prompt 12's, above).
  '/account/billing', '/admin/orgs',
  // Update 5, Prompt 13f: Size Universe.
  '/size-universe',
  // Update 5, Prompt 16b: the platform console's own pages.
  '/admin', '/admin/people', '/admin/care', '/admin/announcements', '/admin/features', '/admin/health', '/admin/backups', '/admin/audit',
  // Sir's CMS (0169): Menus and pages, and Messaging.
  '/admin/menus', '/admin/messaging',
  // Sir's CMS (0164–0174): the rest of his sidebar.
  '/admin/users', '/admin/approvals', '/admin/houses', '/admin/freelancers', '/admin/tailors',
  '/admin/analytics', '/admin/geo', '/admin/projects', '/admin/notepad',
  '/admin/designstudio', '/admin/merch', '/admin/components', '/admin/sizes', '/admin/measure',
  '/admin/shop', '/admin/market', '/admin/orders', '/admin/leads', '/admin/consult', '/admin/proposals',
  '/admin/storage', '/admin/ai', '/admin/logs',
  // Sir's 14 December CMS: the Marketing group (0215) and Profile cards (0216).
  '/admin/mkov', '/admin/mkemail', '/admin/mkwa', '/admin/mkaud', '/admin/mkdesign', '/admin/mktpl', '/admin/pcards',
  // Sir's 14 December CMS: the Page designer and Content pages (0217), and Live editing.
  '/admin/pdesign', '/admin/cpages', '/admin/live',
  // Sir's 19 December assistant file: the assistant's library and settings in his CMS (0232).
  '/admin/assistant',
  // Payments, complete (0192): the studio's wallet, seats and payments, and the CMS's payouts and prices.
  '/payments', '/admin/payments',
  // Sir's CMS, what the studio sees of it: the Design Studio library (0167) and the platform's merchandise shop (0168).
  '/design-library', '/merchandise/shop',
  // Sir's 7 December Studio file: Website fonts, under Resources.
  '/website-fonts',
  // Sir's Fashion Law Library (16 December 2026), under Resources; the Students workspace's Fashion Laws draws the same
  // library, and the official sources that page listed before moved to their own address.
  '/fashion-law', '/students/laws/sources',
  // Sir's 7 December Demo Studio's last three: Leads (0185), Wish list (0186), MOU drafter (0187).
  '/leads',
  '/wishlist',
  '/designer/mou',
  /* Sir's 14 December CMS (docs/cms.md): Registrations, Scripts, Subscriptions, an order and its invoice, Team
     management, Catalog management and the Influencers group. The admin layout shows the sign-in panel before
     any of them loads, so an order page with no order in its query refuses like the rest. */
  '/admin/regs', '/admin/regbrand', '/admin/regfree', '/admin/reghouse', '/admin/reginsta', '/admin/regtail',
  '/admin/rcast', '/admin/rcd', '/admin/rcrew', '/admin/rdir', '/admin/rph', '/admin/rstu',
  '/admin/scripts', '/admin/subs', '/admin/orderview', '/admin/invoice', '/admin/team', '/admin/teamedit',
  '/admin/catalog', '/admin/infl', '/admin/inscr', '/admin/incp', '/admin/incv',
];

/*
 * The two parameterised print routes are included with a placeholder id: signed
 * out, the page refuses BEFORE it loads anything, so no row needs to exist for
 * the refusal to be the thing under test. These are the two the session path
 * was most likely to differ on, and it did — both had an untestable bare
 * paragraph.
 */

const SIGNED_OUT_REFUSES_IN_PRINT = [
  // A call sheet and a note, printed (3 December 2026).
  `/call-sheets/${NOWHERE_ID}/print`,
  `/notes/${NOWHERE_ID}/print`,
  '/breakdown/print',
  '/breakdown/print/character',
  '/breakdown/print/scene',
  // 0233: a breakdown version sent to the director for approval. It refuses before it reads anything.
  `/breakdown/approvals/${NOWHERE_ID}`,
  `/measurements/specs/${NOWHERE_ID}/print`,
  `/characters/${NOWHERE_ID}/costumes/${NOWHERE_ID}/sheet`,
  // A payment voucher is printed: it refuses before it reads anything.
  `/budget/voucher/${NOWHERE_ID}?script=${NOWHERE_ID}`,
  // A tailor's quote, printed (Prompt 4).
  `/vendors/${NOWHERE_ID}/budgeting/print`,
  // A sales bill and a purchase order, printed (Prompt 6).
  `/designer/billing/sales/${NOWHERE_ID}/print`,
  `/designer/billing/orders/${NOWHERE_ID}/print`,
  // A voucher for a payment with no bill, printed (preview36 completion).
  `/designer/billing/vouchers/${NOWHERE_ID}/print`,
  // A measurement sheet and a tech pack, printed (Prompt 7).
  `/designer/measurements/sheet?character=${NOWHERE_ID}`,
  `/designer/tech-packs/${NOWHERE_ID}/print`,
  // A workshop's catalogue and a shipping label, printed (Update 3, Prompt 3b).
  `/vendors/${NOWHERE_ID}/catalogue/print`,
  `/vendors/${NOWHERE_ID}/shipping/${NOWHERE_ID}/label`,
  // One request as a job card.
  `/tailor-requests/${NOWHERE_ID}/print`,
  // Update 4, Phase 2: a production's merchandise plan on letterhead, and its proposal.
  `/projects/${NOWHERE_ID}/merch/print`,
  `/projects/${NOWHERE_ID}/proposal/print`,
  // Update 4, Phase 7: a transcript on letterhead.
  `/transcription/print?transcript=${NOWHERE_ID}`,
  // Update 5, Prompt 14f: a character's fit card.
  `/characters/${NOWHERE_ID}/fit-card`,
  // The teacher's costume spec for a character, for paper (2 December 2026).
  `/characters/${NOWHERE_ID}/spec`,
  // The teacher's budget report and size chart, for paper (2 December 2026).
  `/budget/report?project=${NOWHERE_ID}`,
  '/size-universe/print',
];

/*
 * THE WORKSHOP'S DESK (Update 3, Prompt 4b) is a second sign-in, by a link,
 * with no password anywhere. Signed out of it, every /tailor page says how a
 * desk is opened, and its three print pages refuse in words. Neither offers
 * the member's form: a workshop has no member account to sign in to.
 */
const SIGNED_OUT_DESK_GATE = [
  '/tailor', '/tailor/gallery', '/tailor/orders', '/tailor/clientele', '/tailor/vendors', '/tailor/team',
  '/tailor/notes', '/tailor/proposals', '/tailor/costing', '/tailor/services', '/tailor/glossary',
  // Without its `?t=`, the way in is the same gate.
  '/tailor/enter',
  `/tailor/requests/${NOWHERE_ID}`,
];
const SIGNED_OUT_DESK_PRINT = [
  '/tailor/gallery/print',
  `/tailor/notes/${NOWHERE_ID}/print`,
  `/tailor/proposals/${NOWHERE_ID}/print`,
  `/tailor/requests/${NOWHERE_ID}/print`,
];

test.describe('signed out, every route refuses rather than rendering empty', () => {
  /*
   * NO `useSession`. This describe block deliberately never seeds a cookie —
   * the whole point is the state a real visitor arrives in.
   */
  for (const route of SIGNED_OUT_OFFERS_FORM) {
    test(`${route} offers the real sign-in form`, async ({ page }) => {
      await page.goto(route);
      /* The shared panel, and the way to the real form — not the dev shim,
         which renders nothing outside development and is what left eleven of
         these blank. Since Update 5, Prompt 6 the form is /sign-in, and the
         panel links there with this page as `next`. */
      await expect(page.getByTestId('no-session'), `${route} has no signed-out panel`)
        .toBeVisible();
      await expect(page.getByTestId('sign-in-link'), `${route} offers no way to sign in`)
        .toHaveAttribute('href', /^\/sign-in\?next=%2F/);
    });
  }

  for (const route of SIGNED_OUT_REFUSES_IN_PRINT) {
    test(`${route} refuses in print, and offers no password field`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByTestId('print-no-session'), `${route} does not refuse`)
        .toBeVisible();
      /* A print surface must not host a credential — it would print it. */
      await expect(page.locator('input[type="password"]'), `${route} renders a password field`)
        .toHaveCount(0);
      /* One <main> a page: the refusal is the page's main (before the deploy, the voucher wrapped it in a second). */
      await expect(page.locator('main'), `${route} has other than one <main>`).toHaveCount(1);
    });
  }

  for (const route of SIGNED_OUT_DESK_GATE) {
    test(`${route} says how a workshop's desk is opened, and offers no password field`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByTestId('desk-no-session'), `${route} has no desk gate`).toBeVisible();
      await expect(page.locator('input[type="password"]'), `${route} renders a password field`).toHaveCount(0);
    });
  }

  for (const route of SIGNED_OUT_DESK_PRINT) {
    test(`${route} refuses in print without a desk session, and offers no password field`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByTestId('desk-print-no-session'), `${route} does not refuse`).toBeVisible();
      await expect(page.locator('input[type="password"]'), `${route} renders a password field`).toHaveCount(0);
    });
  }

  /*
   * The parameterised DATA screens, same placeholder reasoning. They render the
   * shared panel rather than refusing, because they are not print surfaces.
   */
  for (const route of [
    `/characters/${NOWHERE_ID}`,
    `/students/assignments/${NOWHERE_ID}`,
    `/graphic-designers/${NOWHERE_ID}`,
    `/marketplace/${NOWHERE_ID}`,
    `/content-studio/${NOWHERE_ID}`,
    // Prompt 8: a character profile's tabs.
    `/characters/${NOWHERE_ID}/identity`,
    `/characters/${NOWHERE_ID}/measurements`,
    `/characters/${NOWHERE_ID}/moodboard`,
    `/characters/${NOWHERE_ID}/hair-makeup`,
    `/characters/${NOWHERE_ID}/palettes`,
    `/characters/${NOWHERE_ID}/co-stars`,
    // The teacher's Gallery tab (2 December 2026).
    `/characters/${NOWHERE_ID}/gallery`,
    `/measurements/specs/${NOWHERE_ID}`,
    `/design-requests/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}/bundles/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}/products/${NOWHERE_ID}`,
    `/students/moodboards/${NOWHERE_ID}/present`,
    // Prototype parity, Prompt 3: a tailor's profile and its tabs.
    `/vendors/${NOWHERE_ID}`,
    `/vendors/${NOWHERE_ID}/guide`,
    `/vendors/${NOWHERE_ID}/moodboard`,
    // Prompt 4: the other five tabs.
    `/vendors/${NOWHERE_ID}/patterns`,
    `/vendors/${NOWHERE_ID}/inventory`,
    `/vendors/${NOWHERE_ID}/budgeting`,
    `/vendors/${NOWHERE_ID}/shipping`,
    // Update 3, Prompt 3b: preview25's two new tabs, and one request opened.
    `/vendors/${NOWHERE_ID}/glossary`,
    `/vendors/${NOWHERE_ID}/raw-material`,
    `/tailor-requests/${NOWHERE_ID}`,
    // The old Clientele and Material Requests addresses redirect to tabs that are scanned here too.
    `/vendors/${NOWHERE_ID}/clientele`,
    `/vendors/${NOWHERE_ID}/requests`,
    // Update 4, Phase 2: a production's profile, every tab, and its setup.
    ...['', '/cast', '/looks', '/locations', '/songs', '/scenes', '/budget', '/proposal', '/vendors', '/tailors', '/brands', '/merch', '/glossary', '/house', '/edit', '/activity',
      // The teacher's project view is the first page now; the team moved to its own tab, and his brief opens to edit.
      '/team', '/brief']
      .map((tab) => `/projects/${NOWHERE_ID}${tab}`),
    // Update 4, Phase 6: a production house's profile, and one gig.
    `/houses/${NOWHERE_ID}`,
    `/gigs/${NOWHERE_ID}`,
    // Update 5, Prompt 8: a production in each portal, and a scene.
    `/portal/house/${NOWHERE_ID}`, `/portal/cast/${NOWHERE_ID}`, `/portal/looks/${NOWHERE_ID}`,
    `/portal/cast/${NOWHERE_ID}/scenes/p%3Anowhere`,
    // Update 5, Prompt 15a: a scene by its key, the way other pages link into Scene Studio.
    '/scenes/p%3Anowhere',
    // Update 5, Prompt 15b: an actor's own page.
    `/actors/${NOWHERE_ID}`,
    // preview36 completion: a production's team-hierarchy workspace.
    `/designer/hierarchy/${NOWHERE_ID}`,
    // Sir's CMS (0169): one page in his page editor.
    `/admin/pages/${NOWHERE_ID}`,
    // Sir's CMS (0168): a marketplace listing someone shared.
    `/marketplace/shared/${NOWHERE_ID}`,
  ]) {
    test(`${route} offers the real sign-in form`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByTestId('no-session'), `${route} has no signed-out panel`)
        .toBeVisible();
      // Update 5, Prompt 6: the panel links to /sign-in with this page as `next`.
      await expect(page.getByTestId('sign-in-link'), `${route} offers no way to sign in`)
        .toHaveAttribute('href', /^\/sign-in\?next=%2F/);
    });
  }

  /**
   * THE GUARD ON THE LIST. Twenty-three `page.tsx` files exist; this block
   * enumerates eighteen of them plus `/` which redirects, and the four
   * remaining are parameterised routes covered by name below. A route added
   * without being added here would be unscanned, so the arithmetic is
   * asserted rather than left to be noticed.
   */
  test('the two lists plus the known exceptions account for every route', async () => {
    const { readdirSync } = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

    const found: string[] = [];
    const walk = (dir: string, prefix: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'api') continue;
        if (entry.isDirectory()) walk(path.join(dir, entry.name), `${prefix}/${entry.name}`);
        else if (entry.name === 'page.tsx') found.push(prefix === '' ? '/' : prefix);
      }
    };
    walk(appDir, '');

    /*
     * `/` redirects: signed out to the sign-in, signed in to the role's home
     * (preview36-sidebar.spec.ts drives both). The parameterised routes cannot
     * be visited without seeding a row first, so they are asserted in their
     * own specs — named here so they are accounted for rather than silently
     * missing.
     */
    const EXCEPTIONS = [
      /* `/` redirects to the sign-in signed out, and to the role's own home signed in (lib/role-nav.ts `homeFor`). */
      '/',
      /* One page per Components subject; '/components/garments' stands for them in the list above. */
      '/components/[subject]',
      /* Parameterised, and scanned above with a placeholder id or one real key (3 December 2026). */
      '/call-sheets/[id]', '/call-sheets/[id]/print', '/consult/[service]', '/notes/[id]/print', '/write-scenes/[id]',
      /* Parameterised, and covered above with a placeholder id — the walk
         yields the literal bracket form, which no `page.goto` ever uses. */
      '/characters/[id]',
      '/students/assignments/[id]',
      '/graphic-designers/[id]',
      '/marketplace/[id]',
      '/content-studio/[scriptId]',
      '/characters/[id]/identity',
      '/characters/[id]/measurements',
      '/characters/[id]/moodboard',
      '/characters/[id]/hair-makeup',
      '/characters/[id]/palettes',
      '/characters/[id]/co-stars',
      '/characters/[id]/costumes/[costumeId]/sheet',
      '/measurements/specs/[id]',
      '/measurements/specs/[id]/print',
      '/design-requests/[id]',
      '/merchandise/[collectionId]',
      '/merchandise/[collectionId]/bundles/[bundleId]',
      '/merchandise/[collectionId]/products/[productId]',
      '/students/moodboards/[id]/present',
      /* 0191 · a class join link: signed out it offers sign-in and a student sign-up, both coming back to the link;
         driven in student-registration.spec.ts. */
      '/students/join/[token]',
      '/budget/voucher/[id]',
      // Prototype parity, Prompt 3: a tailor's profile and its tabs, scanned above by id.
      '/vendors/[id]',
      '/vendors/[id]/clientele',
      '/vendors/[id]/guide',
      '/vendors/[id]/moodboard',
      '/vendors/[id]/patterns',
      '/vendors/[id]/requests',
      '/vendors/[id]/inventory',
      '/vendors/[id]/budgeting',
      '/vendors/[id]/budgeting/print',
      '/vendors/[id]/shipping',
      // Update 3, Prompt 3b: scanned above with a placeholder id.
      '/vendors/[id]/glossary',
      '/vendors/[id]/raw-material',
      '/vendors/[id]/catalogue/print',
      '/vendors/[id]/shipping/[shipmentId]/label',
      '/tailor-requests/[id]',
      // Prompt 6: the two Designer Home print views, scanned above by id.
      '/designer/billing/sales/[id]/print',
      '/designer/billing/orders/[id]/print',
      // Preview36 completion: a voucher for a payment with no bill, printed; scanned above with a placeholder id.
      '/designer/billing/vouchers/[id]/print',
      // Prompt 7: scanned above with a placeholder id.
      '/designer/measurements/sheet',
      '/designer/tech-packs/[id]/print',
      // Update 3, Prompt 4b: the desk's three parameterised pages, scanned above with a placeholder id.
      '/tailor/requests/[id]',
      '/tailor/notes/[id]/print',
      '/tailor/proposals/[id]/print',
      // A request as a job card, on either side: scanned above with a placeholder id.
      '/tailor-requests/[id]/print',
      '/tailor/requests/[id]/print',
      // Update 4, Phase 2: a production's profile, its tabs, setup and printed plan, scanned above by id.
      '/projects/[id]', '/projects/[id]/cast', '/projects/[id]/looks', '/projects/[id]/locations', '/projects/[id]/songs',
      '/projects/[id]/scenes', '/projects/[id]/budget', '/projects/[id]/vendors', '/projects/[id]/tailors',
      '/projects/[id]/brands', '/projects/[id]/merch', '/projects/[id]/glossary', '/projects/[id]/house',
      '/projects/[id]/edit', '/projects/[id]/merch/print',
      '/projects/[id]/proposal', '/projects/[id]/proposal/print',
      '/houses/[id]', '/gigs/[id]',
      // Update 4, Phase 7: a transcript, printed; scanned above with a placeholder id in its query.
      '/transcription/print',
      // The teacher's budget report (2 December 2026): scanned above with a placeholder production in its query.
      '/budget/report',
      /* Update 5, Prompt 6: the signed-out pages themselves — the way in, and what a mailed link opens —
         and the roles' public explanation. Each is driven in accounts.spec.ts or sign-in.spec.ts. */
      '/sign-in', '/sign-up', '/sign-up/[persona]', '/verify', '/forgot', '/reset/[token]', '/invite/[token]', '/roles',
      /* Update 5, Prompt 11: the policies are public — Razorpay asks for them to be reachable by anyone —
         so they never offer the sign-in form. admin-plans.spec.ts reads one with no session. */
      '/legal/[doc]',
      /* The teacher's About us pages (30 November file, built 2 December 2026) are public, like the policies:
         they never offer the sign-in form. teacher-about.spec.ts opens all three with no session. */
      '/about', '/about/innovations', '/about/us',
      /* His 7 December Demo Studio is one more About page, public like them: s7-demo-studio.spec.ts opens it with no session. */
      '/about/demo',
      /* The teacher's group pages and Coming soon: scanned above as /studio/my-space and /soon/schedules. */
      '/studio/[group]', '/soon/[slug]',
      // Update 5, Prompt 8: scanned above with a placeholder id.
      '/portal/house/[projectId]', '/portal/cast/[projectId]', '/portal/cast/[projectId]/scenes/[sceneKey]', '/portal/looks/[projectId]',
      // Update 5, Prompt 14f: a character's fit card, scanned above with a placeholder id.
      '/characters/[id]/fit-card',
      // Update 5, Prompt 15a: a scene by its key, scanned above with a placeholder key.
      '/scenes/[key]',
      // Update 5, Prompt 15b: an actor's own page, scanned above with a placeholder id.
      '/actors/[id]',
      // Update 5, Prompt 15e: a production's Activity tab, scanned above with the other tabs.
      '/projects/[id]/activity',
      // The teacher's pages (2 December 2026), scanned above with a placeholder id.
      '/projects/[id]/team', '/projects/[id]/brief', '/characters/[id]/gallery', '/characters/[id]/spec',
      // preview36 completion: a production's team-hierarchy workspace, scanned above with a placeholder id.
      '/designer/hierarchy/[id]',
      // Sir's CMS (0169): his page editor, scanned above with a placeholder id.
      '/admin/pages/[id]',
      // Sir's CMS (0168): a shared marketplace listing, scanned above with a placeholder id.
      '/marketplace/shared/[id]',
      /* Sir's CMS (0169): a published CMS page is public, like the policies and About us — it never offers the
         sign-in form. cms-site.spec.ts publishes one and opens it with no session. */
      '/p/[slug]',
      /* Sir's 14 December Marketing (0215): what a mailed unsubscribe link opens is public, and asks before it changes
         anything. cms-marketing.spec.ts opens it with no session. */
      '/unsubscribe',
      // 0233: a breakdown version sent for approval, scanned above with a placeholder id.
      '/breakdown/approvals/[id]',
      /* 0233: what a director's link opens is public — the link is its credential — and never offers the sign-in
         form. breakdown-approval.spec.ts opens one with no session, and an unknown one. */
      '/breakdown/approvals/link/[token]',
      /* 0242: a website's chat corner, which public/embed.js shows in a frame on that website's pages. Public, and it
         never offers the sign-in form. assistant-websites.spec.ts opens it from another origin, and an unknown one. */
      '/embed/[siteId]',
      /* 0248: a website's demo page, which "Book a demo" opens: public, a short request form and the website's video
         tutorials, never the sign-in form. assistant-share.spec.ts opens /demo with no session on a phone, and a
         website's /embed/<id>/demo from its chat. */
      '/demo',
      '/embed/[siteId]/demo',
    ];
    const covered = new Set([
      ...SIGNED_OUT_OFFERS_FORM, ...SIGNED_OUT_REFUSES_IN_PRINT, ...SIGNED_OUT_DESK_GATE, ...SIGNED_OUT_DESK_PRINT, ...EXCEPTIONS,
    ]);
    const unscanned = found.filter((r) => !covered.has(r)).sort();
    expect(
      unscanned,
      'a route exists that nothing in this file scans signed out',
    ).toEqual([]);
    expect(found.length, 'no routes were found — the walk is vacuous').toBeGreaterThan(20);
  });
});
