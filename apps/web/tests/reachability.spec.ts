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
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('what a person can now reach', () => {
  test('the nav reaches every built page, and unbuilt ones stay disabled', async ({ page, context }) => {
    const org = await seedOrg('reach-nav');
    await useSession(context, org);
    await page.goto('/scene');

    for (const [key, href] of [
      ['dashboard', '/dashboard'],
      ['budget', '/budget'],
      ['vendors', '/vendors'],
      ['scene', '/scene'], ['reports', '/summary'], ['history', '/history'],
      ['costume', '/costume'], ['cast', '/cast'], ['characters', '/characters'],
      ['projects', '/projects'], ['breakdown', '/breakdown/print'],
      ['moodboard', '/moodboards'],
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
     * `content` is asserted too, for a different reason: Content Types is a
     * VOCABULARY built as a section of /projects, not a route. If somebody
     * later gives it an href without giving it something only it can say, this
     * is what notices.
     */
    for (const key of ['content-studio', 'content'] as const) {
      const soon = page.getByTestId(`nav-${key}`);
      await expect(soon, `nav-${key} should still be dark`)
        .toHaveAttribute('data-built', 'false');
      await expect(soon).not.toHaveAttribute('href', /./);
    }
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
    // Non-vacuity: an empty rail would satisfy every assertion below.
    await expect(icons).toHaveCount(18);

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
     * The limit that remains is the one the sentence was really about:
     * the session pins ONE production, so there is no creating and no
     * switching. That is asserted, rather than the word "read-only", because
     * the word was a description of the implementation and this is the claim a
     * reader relies on.
     */
    await expect(page.getByTestId('projects-read-only'))
      .toContainText(/session pins a single production/i);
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
