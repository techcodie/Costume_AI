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

  test('the workspace switcher moves between Designer and Students, both directions, with no console errors', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-switcher');
    await useSession(context, org);

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-students')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('workspace-switch-designer')).toHaveAttribute('aria-selected', 'false');

    await page.getByTestId('workspace-switch-designer').click();
    await expect(page).toHaveURL(/\/scene/);
    // THE DESIGNER WORKSPACE IS UNTOUCHED -- its own nav, unchanged.
    await expect(page.getByTestId('nav-sizes')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-designer')).toHaveAttribute('aria-selected', 'true');

    await page.getByTestId('workspace-switch-students').click();
    await expect(page).toHaveURL(/\/students/);
    await expect(page.getByTestId('students-page')).toBeVisible();

    expect(consoleErrors, 'no uncaught page errors switching workspaces either direction').toEqual([]);
  });

  /**
   * Phase 44: `role="tab"` makes a real promise to assistive tech -- WAI
   * -ARIA's own arrow-key navigation between tabs. A real keyboard probe
   * found it missing (ArrowRight on a focused tab did nothing) before this
   * test and its matching fix existed. "Manual activation": the arrow moves
   * FOCUS only, since each option is a full page navigation, not an in-page
   * panel swap -- auto-navigating on a bare arrow press would be a worse
   * surprise than the missing arrow-key support was.
   */
  test('the workspace switcher supports real arrow-key navigation between tabs, in both directions', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-switcher-arrows');
    await useSession(context, org);
    await page.goto('/students');

    const designerTab = page.getByTestId('workspace-switch-designer');
    const studentsTab = page.getByTestId('workspace-switch-students');

    await designerTab.focus();
    await expect(designerTab).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(studentsTab).toBeFocused();
    // ARROW MOVES FOCUS ONLY -- still on /students, nothing navigated yet.
    await expect(page).toHaveURL(/\/students$/);

    await page.keyboard.press('ArrowLeft');
    await expect(designerTab).toBeFocused();

    // Enter on the focused tab activates it (native link behaviour) --
    // Designer is focused right here, so this lands on /scene.
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/scene/);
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
   * A REAL DEFECT found at 320px that the scrollWidth-based overflow test
   * above does NOT catch: the switcher's own "Designer"/"Students" text
   * labels bled out of the 56px icon rail into the main content area --
   * visible overlap, confirmed with a real screenshot, but it did not
   * grow `document.documentElement.scrollWidth` (the rail's own fixed
   * width does not expand, its overflowing children just paint past its
   * edge), so a page-level overflow assertion alone would have missed it.
   * Tested directly instead: the switcher must not be visible at the icon
   * -rail breakpoint on EITHER workspace, confirming the fix itself
   * (`.workspace-switcher { display: none }` inside the existing
   * `@media (max-width: 640px)` block Phase 27 already established).
   */
  test('the switcher is hidden at the icon-rail breakpoint on both workspaces, not left to overlap', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-switcher-icon-rail');
    await useSession(context, org);
    await page.setViewportSize({ width: 320, height: 900 });

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-students')).toBeHidden();
    await expect(page.getByTestId('workspace-switch-designer')).toBeHidden();

    await page.goto('/scene');
    await expect(page.getByTestId('workspace-switch-designer')).toBeHidden();
    await expect(page.getByTestId('workspace-switch-students')).toBeHidden();

    /*
     * BELOW 768px THE NAV IS A DRAWER (web/easy-to-use), not a 56px rail.
     * Closed, nothing in it shows — asserted above. Opened, the switcher is
     * back at full drawer width, and the claim this test exists for still
     * holds: it does not paint past the edge of the nav that contains it.
     */
    await page.getByTestId('sidebar-menu').click();
    await expect(page.getByTestId('nav-sizes')).toBeVisible();
    const switcher = page.getByTestId('workspace-switch-students');
    await expect(switcher).toBeVisible();
    // The drawer slides in; measure once it has arrived, not mid-slide.
    await expect.poll(async () => (await page.locator('.nav').boundingBox())?.x).toBe(0);
    const navBox = await page.locator('.nav').boundingBox();
    const tabBox = await switcher.boundingBox();
    expect((tabBox?.x ?? 0) + (tabBox?.width ?? 0), 'the switcher overflows the drawer')
      .toBeLessThanOrEqual((navBox?.x ?? 0) + (navBox?.width ?? 0));

    // AND IT IS VISIBLE AGAIN once there is room for it.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await expect(page.getByTestId('workspace-switch-designer')).toBeVisible();
  });

  test('the Designer workspace is unaffected by the new switcher: no overflow, nav intact, at the same widths', async (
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

    // The switcher itself is present and correctly shows Designer active.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/scene');
    await expect(page.getByTestId('workspace-switch-designer')).toHaveAttribute('aria-selected', 'true');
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
