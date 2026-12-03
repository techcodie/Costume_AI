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

import postgres from 'postgres';

import { clickSideItem, OWNER_URL, pageReady, type Seeded, seedOrg, useSession } from './fixtures';

/** The seeded member becomes a student — the role preview36 draws the students section for. */
async function asStudent(org: Seeded): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`update users set persona = 'student' where id = ${org.userId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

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
   * THE CORNER BUTTON replaced the Workspaces bar (Update 2, Prompt 2b): an
   * ochre pill reading "Designer Workspace" inside Students. It is a link,
   * which the keyboard already handles. Its "Students Workspace" twin left
   * the designer pages when navigation followed preview36 ("Students
   * Workspace only for student login", design 16774–16777): a student's way
   * into the workspace is their own sidebar's Learn, Library and My work.
   */
  test('the corner button leaves Students for Designer House, and no designer page offers it back, with no console errors', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-switcher');
    await useSession(context, org);

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-designer')).toHaveText('Designer Workspace');

    await page.getByTestId('workspace-switch-designer').click();
    await expect(page).toHaveURL(/\/designer$/);
    // THE DESIGNER SIDEBAR IS UNTOUCHED -- its own nav, unchanged (My Space's first item; the rest fold under "+N more").
    await expect(page.getByTestId('nav-designer')).toBeVisible();
    await expect(page.getByTestId('workspace-switch-students')).toHaveCount(0);

    expect(consoleErrors, 'no uncaught page errors leaving the workspace').toEqual([]);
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

    // AND IT IS HONEST: a fresh org has no assignments, so every status reads
    // 0 -- counted from real rows (Prompt 9), never a fabricated count.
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
    await pageReady(page);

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

  test('Start something new: Project opens the new-project dialog, Script goes to Scene Studio, Idea pool to study boards', async (
    { page, context },
  ) => {
    // Prompt 9 made all three real; the Scene option was dropped, as the design has it.
    const org = await seedOrg('students-start-new');
    await useSession(context, org);
    await page.goto('/students');
    await expect(page.getByTestId('students-start-new')).toBeVisible();
    await expect(page.getByTestId('students-start-script')).toHaveAttribute('href', '/scene');
    await expect(page.getByTestId('students-start-idea-pool')).toHaveAttribute('href', '/students/moodboards');
    await expect(page.getByTestId('students-start-project').getByRole('button', { name: /new project/i })).toBeVisible();
    await expect(page.getByTestId('students-start-scene')).toHaveCount(0);
  });

  /*
   * ONE SIDEBAR (the students section as preview36 draws it, 23–24 November
   * 2026): a student's Students pages draw the same sidebar as every other
   * page — preview36's Learn · Library · My work — and its Menu bar, not the
   * workspace's old separate rail. Instructor Feedback, a page beyond
   * preview36's lists, is one click from Assignments and lights it.
   */
  test('a student’s Students pages draw the one sidebar: every item a real link, Instructor Feedback under Assignments', async ({ page, context }) => {
    const org = await seedOrg('students-nav-soon');
    await asStudent(org);
    await useSession(context, org);
    await page.goto('/students/assignments');
    await expect(page.getByTestId('nav-student-assignments')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('nav-student-assignments')).toHaveAttribute('href', '/students/assignments');
    for (const key of ['student-budgeting', 'student-patterns', 'student-prints', 'student-styles', 'student-closet', 'student-moodboards', 'student-scene']) {
      await expect(page.getByTestId(`nav-${key}`), key).toHaveAttribute('data-built', 'true');
    }
    await expect(page.getByTestId('workspace-chat')).toHaveAttribute('href', '/students/chat');
    // The old rail is gone, and nothing on the sidebar is a greyed-out promise.
    await expect(page.locator('[data-testid^="student-nav-"]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="nav-"][aria-disabled="true"]')).toHaveCount(0);
    await page.getByTestId('assignments-feedback').click();
    await expect(page).toHaveURL(/\/students\/feedback$/);
    await expect(page.getByTestId('nav-student-assignments')).toHaveAttribute('aria-current', 'page');
    await clickSideItem(page, 'student-moodboards');
    await expect(page).toHaveURL(/\/students\/moodboards$/);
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
   * AT 320px THE MENU BAR SCROLLS INSIDE ITSELF, and the page never does.
   *
   * The Workspaces bar this once measured is gone (Update 2, Prompt 2b); the
   * Menu bar is its successor on the designer pages, and the corner button on
   * both workspaces shrinks to its icon. Measured as the BAR'S OWN box against
   * the viewport, not trusting the page-level overflow test above alone.
   */
  test('the Menu bar and the corner button fit the viewport at 320px, the bar scrolling inside itself', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-switcher-icon-rail');
    await useSession(context, org);
    await page.setViewportSize({ width: 320, height: 900 });

    for (const route of ['/students']) {
      await page.goto(route);
      // Inside the Students workspace only, since navigation followed preview36.
      const corner = page.getByTestId('workspace-switch-designer');
      await expect(corner).toBeVisible();
      const cbox = await corner.boundingBox();
      expect((cbox?.x ?? 999) + (cbox?.width ?? 999), `the corner button overflows on ${route}`).toBeLessThanOrEqual(320);
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal page overflow on ${route}`).toBeLessThanOrEqual(0);
    }
    // The Menu bar is the designer pages'.
    await page.goto('/scene');
    const bar = page.getByTestId('menubar');
    await expect(bar).toBeVisible();
    const box = await bar.boundingBox();
    expect((box?.x ?? 999) + (box?.width ?? 999), 'the Menu bar overflows the viewport').toBeLessThanOrEqual(320);
    // Its items do not fit in 320px, so its row scrolls; that is the design (app/studio-app.css).
    const scrolls = await bar.locator('.sv-cl').evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(scrolls, 'the Menu bar should scroll inside itself').toBe(true);
  });

  test('the Designer pages are unaffected by the Students workspace: no overflow, nav intact, at the same widths', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-designer-regression');
    await useSession(context, org);

    for (const width of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/scene');
      await pageReady(page);
      // At 900px and below the side menu starts folded (app/studio-app.css); open it the way a person would.
      if (width <= 900) await page.getByTestId('sidebar-menu').click();
      await expect(page.getByTestId('nav-designer')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `Designer /scene horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // The Menu bar is present, and on a sidebar page nothing in it is current
    // — /scene belongs to the sidebar.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/scene');
    await expect(page.getByTestId('menubar')).toBeVisible();
    await expect(page.locator('[data-testid="menubar"] [aria-current="page"]')).toHaveCount(0);
  });

  /**
   * Phase 46 found the inner `<nav>` nested in the labelled `<aside>` had no
   * accessible name. Since the students section follows preview36 a Students
   * page draws the same sidebar as every other page, so it is the same
   * labelled landmark — and the old rail's own pair of names is gone. Checked
   * with `getByRole`, which matches only an element whose COMPUTED accessible
   * name is the one asked for.
   */
  test('a Students page exposes the same labelled navigation landmark as every other page', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-nav-landmark-label');
    await useSession(context, org);

    await page.goto('/students');
    await expect(page.getByTestId('students-page')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Designer sections' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Sections' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Students sections' })).toHaveCount(0);

    await page.goto('/scene');
    await expect(page.getByTestId('nav-designer')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Designer sections' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Sections' })).toBeVisible();
  });

  test('a signed-out visitor sees the honest no-session state, not an empty dashboard', async ({ page }: { page: Page }) => {
    await page.goto('/students');
    await expect(page.getByTestId('no-session')).toBeVisible();
    await expect(page.getByTestId('students-page')).toHaveCount(0);
  });
});
