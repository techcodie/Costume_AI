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
import { BUILT_ITEM_KEYS, NAV_ITEM_COUNT } from '../lib/nav';
import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

test.describe('what a person can now reach', () => {
  test('the nav reaches every built page, and unbuilt ones stay disabled', async ({ page, context }) => {
    const org = await seedOrg('reach-nav');
    await useSession(context, org);
    await page.goto('/scene');

    for (const [key, href] of [
      ['dashboard', '/dashboard'],
      ['vendors', '/vendors'],
      ['scene', '/scene'], ['reports', '/summary'], ['history', '/history'],
      ['costume', '/costume'], ['cast', '/cast'], ['characters', '/characters'],
      ['projects', '/projects'], ['breakdown', '/breakdown/print'],
      ['moodboard', '/moodboards'],
      ['design-requests', '/design-requests'],
      ['houses', '/houses'], ['settings', '/settings'],
    ] as const) {
      const item = page.getByTestId(`nav-${key}`);
      await expect(item, `nav-${key} should be built`).toHaveAttribute('data-built', 'true');
      await expect(item).toHaveAttribute('href', href);
    }

    /*
     * STILL UNBUILT, AND STILL HONEST ABOUT IT: visible, disabled, no href.
     *
     * THIS USED TO POINT AT `nav-settings`, which is now built. Repointed to
     * `content-studio`, and that choice is not arbitrary — it is the one item
     * in this product that is staying dark PERMANENTLY rather than pending
     * somebody's time. The prototype's "✨ Content Studio" generates marketing
     * copy with a model, which is the single claim this product exists to
     * refuse, so there will never be a commit that enables it and this
     * assertion will never need repointing again.
     *
     * `marketplace` joins it, and for a different reason again. It was ADDED
     * to the rail disabled rather than cut from it: techcodie asked for it as
     * its own item, and `CLAUDE.md` says an item flips to enabled in the same
     * commit that makes its route real. It has no table behind it — no
     * listings, no sellers, no payments — so until it does, this is what keeps
     * it honest. If somebody gives it an href without building the route, this
     * is what notices. Movie Merch stood here beside it until `/merchandise`
     * was built; it is in the list above now, under its route's key.
     *
     * `content` USED TO BE ASSERTED HERE TOO, on the reasoning that Content
     * Types is a vocabulary built as a section of /projects rather than a
     * route — and with the caveat that this is what would notice "if somebody
     * later gives it an href without giving it something only it can say".
     *
     * It has something only it can say now. `lib/nav.ts` recorded the
     * condition as well as the verdict — a route once "more than one
     * production can exist" — and creating and switching landed with the
     * login, so /content shows the vocabulary beside the productions using
     * each term. It moved to the built list above, and
     * production-houses.spec.ts asserts the consumer column rather than merely
     * that the page exists, which is the caveat being honoured rather than
     * dropped.
     */
    /*
     * THE PROTOTYPE PARITY BUILD REVERSED THE REFUSALS ABOVE (D1, D2): Content
     * Studio, Budgeting (the cross-production overview) and Reports are back as
     * disabled items, each built later on the same branch. Marketplace, Budget
     * Calc and Movie Merch moved to the Workspaces bar, which chrome.spec checks
     * the same way: built ones at their route, unbuilt ones dark.
     */
    await expect(page.getByTestId('workspace-budget')).toHaveAttribute('href', '/budget');
    await expect(page.getByTestId('workspace-merchandise')).toHaveAttribute('href', '/merchandise');
    /*
     * AND PROMPT 11 KEPT THOSE PROMISES: all three are built now, so the
     * honest assertion is that they link to their routes and that nothing in
     * the rail is dark at all. If an item is ever added unbuilt again, it
     * belongs back in a list like the old one, by key.
     */
    for (const [key, href] of [['content-studio', '/content-studio'], ['budget-overview', '/budget/overview'], ['report-library', '/reports']] as const) {
      const item = page.getByTestId(`nav-${key}`);
      await expect(item, `nav-${key} should be built`).toHaveAttribute('data-built', 'true');
      await expect(item).toHaveAttribute('href', href);
    }
    await expect(page.locator('[data-testid^="nav-"][data-built="false"]')).toHaveCount(0);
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

    const icons = page.locator('.nav__icon');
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
    await expect(icons).toHaveCount(NAV_ITEM_COUNT);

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
  test('NAV_ITEM_COUNT and BUILT_ITEM_KEYS agree with the rendered nav and the filesystem', async (
    { page, context },
  ) => {
    const org = await seedOrg('reach-nav-count');
    await useSession(context, org);
    await page.goto('/scene');

    const items = page.locator('[data-testid^="nav-"]');
    // An auto-retrying assertion FIRST. A one-shot `count()` here would race the
    // sidebar's first render and could pass having looked at zero items.
    await expect(items, 'the rendered nav should have NAV_ITEM_COUNT items').toHaveCount(NAV_ITEM_COUNT);

    const builtKeys = new Set(BUILT_ITEM_KEYS);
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
        // Strips a `?script=` query — see Sidebar's `withScript`. This suite
        // never navigates with one, but a route check should not depend on that
        // staying true.
        const route = (href as string).split('?')[0] ?? '';
        const onDisk = existsSync(path.join(APP_DIR, route, 'page.tsx'));
        expect(
          onDisk,
          `nav-${key} points at "${route}", which has no page.tsx under apps/web/app — `
            + 'a visible nav item must never be a dead link.',
        ).toBe(true);
      } else {
        await expect(item, `nav-${key} is unbuilt and must carry no href`)
          .not.toHaveAttribute('href', /./);
      }
    }

    // THE OTHER DIRECTION: a key BUILT_ITEM_KEYS names but that never rendered
    // — a stale entry, a typo against GROUPS — would otherwise pass silently,
    // since the loop above only visits what the DOM actually produced.
    expect(
      [...builtKeys].filter((k) => !seenBuilt.has(k)),
      'BUILT_ITEM_KEYS names a key that did not render in the nav',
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
  '/scene', '/costume', '/cast', '/characters', '/measurements',
  '/measurements/specs', '/measurements/families', '/measurements/analytics',
  '/summary', '/history', '/dashboard', '/budget', '/budget/actuals',
  '/vendors', '/moodboards', '/houses', '/settings', '/projects', '/embroidery',
  '/content',
  // Arrived with the moodboards branch; each renders the shared NoSession panel.
  '/design-requests', '/merchandise', '/merchandise/designs',
  '/students', '/students/glossary', '/students/library', '/students/moodboards',
  // Scene Studio's character scripts: one character's scenes and lines.
  '/scene/character',
  // Scene Studio's costume flow: every character across every scene.
  '/scene/flow',
  // Designer Home (Prompt 5).
  '/designer', '/designer/research', '/designer/clients', '/designer/closet',
  '/designer/brands', '/designer/shops', '/designer/articles',
  // Designer Home (Prompt 6).
  '/designer/billing', '/designer/billing/sales', '/designer/billing/orders', '/designer/billing/vouchers',
  '/designer/billing/expenses', '/designer/vendors', '/designer/couriers', '/designer/inventory', '/designer/patterns',
  // Prompt 7.
  '/designer/moodboards', '/designer/made-to-measure', '/designer/measurements', '/designer/styling', '/designer/tech-packs',
  // Prompt 11.
  '/content-studio', '/reports', '/budget/overview',
  // Prompt 10.
  '/graphic-designers', '/marketplace', '/marketplace/inbox',
  // Prompt 9.
  '/students/assignments', '/students/feedback', '/students/budgeting', '/students/patterns', '/students/prints', '/students/styles', '/students/closet', '/students/community', '/students/chat', '/students/laws',
];

/*
 * The two parameterised print routes are included with a placeholder id: signed
 * out, the page refuses BEFORE it loads anything, so no row needs to exist for
 * the refusal to be the thing under test. These are the two the session path
 * was most likely to differ on, and it did — both had an untestable bare
 * paragraph.
 */
const NOWHERE_ID = '11111111-1111-4111-8111-111111111111';

const SIGNED_OUT_REFUSES_IN_PRINT = [
  '/breakdown/print',
  '/breakdown/print/character',
  '/breakdown/print/scene',
  `/measurements/specs/${NOWHERE_ID}/print`,
  `/characters/${NOWHERE_ID}/costumes/${NOWHERE_ID}/sheet`,
  // A payment voucher is printed: it refuses before it reads anything.
  `/budget/voucher/${NOWHERE_ID}?script=${NOWHERE_ID}`,
  // A tailor's quote, printed (Prompt 4).
  `/vendors/${NOWHERE_ID}/budgeting/print`,
  // A sales bill and a purchase order, printed (Prompt 6).
  `/designer/billing/sales/${NOWHERE_ID}/print`,
  `/designer/billing/orders/${NOWHERE_ID}/print`,
  // A measurement sheet and a tech pack, printed (Prompt 7).
  `/designer/measurements/sheet?character=${NOWHERE_ID}`,
  `/designer/tech-packs/${NOWHERE_ID}/print`,
];

test.describe('signed out, every route refuses rather than rendering empty', () => {
  /*
   * NO `useSession`. This describe block deliberately never seeds a cookie —
   * the whole point is the state a real visitor arrives in.
   */
  for (const route of SIGNED_OUT_OFFERS_FORM) {
    test(`${route} offers the real sign-in form`, async ({ page }) => {
      await page.goto(route);
      /* The shared panel, and the real form inside it — not the dev shim,
         which renders nothing outside development and is what left eleven of
         these blank. */
      await expect(page.getByTestId('no-session'), `${route} has no signed-out panel`)
        .toBeVisible();
      await expect(page.getByTestId('sign-in'), `${route} offers no real form`)
        .toBeVisible();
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
    `/measurements/specs/${NOWHERE_ID}`,
    `/design-requests/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}/bundles/${NOWHERE_ID}`,
    `/merchandise/${NOWHERE_ID}/products/${NOWHERE_ID}`,
    `/students/moodboards/${NOWHERE_ID}/present`,
    // Prototype parity, Prompt 3: a tailor's profile and its tabs.
    `/vendors/${NOWHERE_ID}`,
    `/vendors/${NOWHERE_ID}/clientele`,
    `/vendors/${NOWHERE_ID}/guide`,
    `/vendors/${NOWHERE_ID}/moodboard`,
    // Prompt 4: the other five tabs.
    `/vendors/${NOWHERE_ID}/patterns`,
    `/vendors/${NOWHERE_ID}/requests`,
    `/vendors/${NOWHERE_ID}/inventory`,
    `/vendors/${NOWHERE_ID}/budgeting`,
    `/vendors/${NOWHERE_ID}/shipping`,
  ]) {
    test(`${route} offers the real sign-in form`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByTestId('no-session'), `${route} has no signed-out panel`)
        .toBeVisible();
      await expect(page.getByTestId('sign-in'), `${route} offers no real form`)
        .toBeVisible();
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
     * `/` redirects to /dashboard and has no session branch of its own. The four
     * parameterised routes cannot be visited without seeding a row first, so
     * they are asserted in their own specs — named here so they are accounted
     * for rather than silently missing.
     */
    const EXCEPTIONS = [
      /* `/` redirects to Home (/dashboard) and has no session branch of its own. */
      '/',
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
      // Prompt 6: the two Designer Home print views, scanned above by id.
      '/designer/billing/sales/[id]/print',
      '/designer/billing/orders/[id]/print',
      // Prompt 7: scanned above with a placeholder id.
      '/designer/measurements/sheet',
      '/designer/tech-packs/[id]/print',
    ];
    const covered = new Set([
      ...SIGNED_OUT_OFFERS_FORM, ...SIGNED_OUT_REFUSES_IN_PRINT, ...EXCEPTIONS,
    ]);
    const unscanned = found.filter((r) => !covered.has(r)).sort();
    expect(
      unscanned,
      'a route exists that nothing in this file scans signed out',
    ).toEqual([]);
    expect(found.length, 'no routes were found — the walk is vacuous').toBeGreaterThan(20);
  });
});
