/**
 * The Students workspace (Phase 41) — a real, distinct landing page, the
 * Designer/Students workspace switcher, and the honest limits of what is
 * actually backed by data today. See `app/students/page.tsx`'s own header
 * for the full reasoning behind what is real here and what is explicitly
 * represented as not built yet (no assignment/course/submission system
 * exists in `packages/db`, and no per-user identity is reachable anywhere
 * in this codebase — `Session` in lib/api.ts carries only
 * `token`/`orgId`/`projectId`).
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

const NARROW_VIEWPORTS = [1440, 768, 390, 320];

test.describe('students workspace', () => {
  test('entering the workspace shows real production context, not a fabricated one', async ({ page, context }) => {
    const org = await seedOrg('students-landing');
    await useSession(context, org);
    await page.goto('/students');

    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByTestId('students-crumb')).toHaveText('Welcome back');

    // THE PRODUCTION SHOWN IS THE REAL ONE -- the same GET /v1/projects
    // read the Designer Productions page already uses, not a second,
    // students-flavoured fabrication.
    await expect(page.getByTestId('students-current-project')).toBeVisible();
    await expect(page.getByTestId('students-single-production-note')).toBeVisible();

    // NO FABRICATED NAME ANYWHERE -- "Welcome back" only, never "Welcome,
    // <invented name>". There is no per-user identity reachable in this
    // codebase to put there honestly.
    const bodyText = await page.locator('main').innerText();
    expect(bodyText).not.toMatch(/Welcome,\s+\w/);
  });

  /*
   * THE WORKSPACES BAR replaced the Designer / Students switch in the rail
   * (prototype parity, design 5283–5291). The switch's own tests went with it:
   * its `role="tab"` arrow-key behaviour belonged to a tablist that no longer
   * exists — the bar is a list of links, which the keyboard already handles.
   * Designer is disabled until /designer is built, so the way back to the
   * designer pages from here is any built workspace that lives there.
   */
  test('the Workspaces bar moves between Students and the designer pages, both directions, with no console errors', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-switcher');
    await useSession(context, org);

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByTestId('workspace-students')).toHaveAttribute('aria-current', 'page');

    await page.getByTestId('workspace-budget').click();
    await expect(page).toHaveURL(/\/budget/);
    // THE DESIGNER SIDEBAR IS UNTOUCHED -- its own nav, unchanged.
    await expect(page.getByTestId('nav-sizes')).toBeVisible();
    await expect(page.getByTestId('workspace-students')).not.toHaveAttribute('aria-current', 'page');

    await page.getByTestId('workspace-students').click();
    await expect(page).toHaveURL(/\/students/);
    await expect(page.getByTestId('students-page')).toBeVisible();

    expect(consoleErrors, 'no uncaught page errors switching workspaces either direction').toEqual([]);
  });


  test('assignment status filtering is real -- clicking a tab changes the active one and the shown count', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-assignment-filter');
    await useSession(context, org);
    await page.goto('/students');
    await expect(page.getByTestId('students-assignments')).toBeVisible();

    // DEFAULT: "All" is active.
    await expect(page.getByTestId('students-assignment-filter-all')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('students-assignments-empty')).toHaveText('All: 0 assignments.');

    // A REAL CLICK CHANGES THE REAL ACTIVE TAB -- not a static label.
    await page.getByTestId('students-assignment-filter-submitted').click();
    await expect(page.getByTestId('students-assignment-filter-submitted')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('students-assignment-filter-all')).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('students-assignments-empty')).toHaveText('Submitted: 0 assignments.');

    // AND IT IS HONEST: every status reads 0, because no assignment system
    // exists yet -- never a fabricated count.
    for (const status of ['all', 'not-started', 'in-progress', 'submitted']) {
      await expect(page.getByTestId(`students-assignment-filter-${status}`)).toContainText('· 0');
    }
  });

  /**
   * Phase 44: unlike the workspace switcher, these tabs genuinely swap an
   * in-page panel (the empty-state text below), so arrow-key navigation
   * here uses AUTOMATIC activation -- the arrow both moves focus and
   * selects, matching what a click already does. Found missing by the same
   * real keyboard probe that found the switcher's gap.
   */
  test('the assignment filter tabs support real arrow-key navigation, selecting as they go', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-assignment-filter-arrows');
    await useSession(context, org);
    await page.goto('/students');

    const allTab = page.getByTestId('students-assignment-filter-all');
    const notStartedTab = page.getByTestId('students-assignment-filter-not-started');
    await allTab.focus();
    await expect(allTab).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(notStartedTab).toBeFocused();
    await expect(notStartedTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('students-assignments-empty')).toHaveText('Not started: 0 assignments.');

    await page.keyboard.press('ArrowLeft');
    await expect(allTab).toBeFocused();
    await expect(allTab).toHaveAttribute('aria-selected', 'true');

    // WRAPS at the ends, both directions.
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('students-assignment-filter-submitted')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(allTab).toBeFocused();
  });

  test('the project-creation panel is honest: Script is real, Project/Scene/Idea Pool are explicitly not built', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-start-new');
    await useSession(context, org);
    await page.goto('/students');
    await expect(page.getByTestId('students-start-new')).toBeVisible();

    // SCRIPT IS A REAL LINK, to the real Scene Studio upload flow.
    const scriptOption = page.getByTestId('students-start-script');
    await expect(scriptOption).toHaveAttribute('href', '/scene');
    await scriptOption.click();
    await expect(page).toHaveURL(/\/scene/);
    await expect(page.getByTestId('nav-scene')).toBeVisible();

    await page.goto('/students');
    // THE OTHER THREE ARE EXPLICITLY DISABLED, never a dead link pretending
    // to work -- the same aria-disabled + no-href convention Sidebar.tsx
    // already established for its own unbuilt items.
    for (const key of ['project', 'scene', 'idea-pool']) {
      const option = page.getByTestId(`students-start-${key}`);
      await expect(option).toHaveAttribute('aria-disabled', 'true');
      await expect(option).not.toHaveAttribute('href');
    }
  });

  test('the Students nav marks genuinely unbuilt items SOON, never as dead links', async ({ page, context }) => {
    const org = await seedOrg('students-nav-soon');
    await useSession(context, org);
    await page.goto('/students');

    const assignmentsItem = page.getByTestId('student-nav-student-assignments');
    await expect(assignmentsItem).toHaveAttribute('aria-disabled', 'true');
    await expect(assignmentsItem).toContainText('SOON');

    const feedbackItem = page.getByTestId('student-nav-student-feedback');
    await expect(feedbackItem).toHaveAttribute('aria-disabled', 'true');
    await expect(feedbackItem).toContainText('SOON');

    // AND THE BUILT ONES ARE REAL NAVIGATION, not placeholders.
    await page.getByTestId('student-nav-student-moodboards').click();
    await expect(page).toHaveURL(/\/moodboards/);
  });

  test('does not overflow horizontally at any tested width, including 320px', async ({ page, context }) => {
    const org = await seedOrg('students-responsive');
    await useSession(context, org);

    for (const width of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/students');
      await expect(page.getByTestId('students-page')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  /**
   * AT 320px THE BAR SCROLLS INSIDE ITSELF, and the page never does.
   *
   * The switch it replaced once painted past the edge of the 56px rail without
   * growing the page's scroll width, which is why this measures the BAR'S OWN
   * box against the viewport rather than trusting the page-level overflow
   * test above alone.
   */
  test('the Workspaces bar fits the viewport at 320px on both workspaces, scrolling inside itself', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-switcher-icon-rail');
    await useSession(context, org);
    await page.setViewportSize({ width: 320, height: 900 });

    for (const route of ['/students', '/scene']) {
      await page.goto(route);
      const bar = page.getByTestId('workspaces-bar');
      await expect(bar).toBeVisible();
      const box = await bar.boundingBox();
      expect((box?.x ?? 999) + (box?.width ?? 999), `the bar overflows the viewport on ${route}`)
        .toBeLessThanOrEqual(320);
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal page overflow on ${route}`).toBeLessThanOrEqual(0);
      // Its six items do not fit in 320px, so it scrolls; that is the design.
      const scrolls = await bar.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(scrolls, `the bar on ${route} should scroll inside itself`).toBe(true);
    }
  });

  test('the Designer pages are unaffected by the Workspaces bar: no overflow, nav intact, at the same widths', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-designer-regression');
    await useSession(context, org);

    for (const width of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/scene');
      // At drawer widths the nav is behind the Menu button; open it the way a person would.
      if (await page.getByTestId('sidebar-menu').isVisible()) await page.getByTestId('sidebar-menu').click();
      await expect(page.getByTestId('nav-sizes')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `Designer /scene horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // The Workspaces bar is present, and on a sidebar page no workspace is
    // current — /scene belongs to the sidebar, not to a workspace.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/scene');
    await expect(page.getByTestId('workspaces-bar')).toBeVisible();
    await expect(page.locator('[data-testid="workspaces-bar"] [aria-current="page"]')).toHaveCount(0);
  });

  /**
   * Phase 46: a real accessibility-tree snapshot (Playwright's own
   * `ariaSnapshot()`, the strongest deterministic check available without a
   * real screen reader) found the inner `<nav>` nested inside the already
   * -labeled `<aside>` had NO accessible name of its own on both workspaces
   * -- a screen reader's landmark list would show a bare, unlabeled
   * "navigation" region alongside the labeled "complementary" one. Fixed
   * with `aria-label` on both `StudentNav.tsx` and `Sidebar.tsx`'s inner
   * `nav` -- verified here via `getByRole`, which only matches an element
   * whose COMPUTED accessible name is what is asked for.
   */
  test('both workspaces expose a correctly labeled navigation landmark, not just a labeled sidebar', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-nav-landmark-label');
    await useSession(context, org);

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Students sections' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Students workspace sections' })).toBeVisible();

    await page.goto('/scene');
    await expect(page.getByTestId('nav-sizes')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Designer sections' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Sections' })).toBeVisible();
  });

  test('a signed-out visitor sees the honest no-session state, not an empty dashboard', async ({ page }: { page: Page }) => {
    await page.goto('/students');
    await expect(page.getByTestId('no-session')).toBeVisible();
    await expect(page.getByTestId('students-page')).toHaveCount(0);
  });
});
