/**
 * THE APPROVED DESIGN'S LOOK, AND A CALM PAGE (Update 2's Prompt 2b, F).
 *
 * The look is preview22's (unchanged in preview25): cream ground, a light
 * rail, Prussian primary buttons, Fraunces titles. Its labels are kickers —
 * Inter, uppercase, three words at most — and monospace is for values only.
 * These are asserted on computed styles, on real pages with a real breakdown,
 * because a token can be right in tokens.ts and wrong on the screen.
 *
 * Every read here waits on the page's h1 first, so no check runs on a page
 * that has not rendered; and every collection is counted before it is
 * checked, so an empty one cannot pass.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { STUDIO_SIDE } from '../lib/studio';
import { OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** The eight pages Update 2 names for the label checks. */
const PAGES: readonly (readonly [string, string])[] = [
  ['Dashboard', '/dashboard'],
  ['Scene Studio', '/scene'],
  ['Characters', '/characters'],
  ['Sizes & Measurements', '/measurements'],
  ['Costume Workspace', '/costume'],
  ['Budgeting', '/budget/overview'],
  ['Tailor Network', '/vendors'],
  ['Students', '/students'],
];

/**
 * The two of the eight that draw their own head (`bare` on PageShell): the
 * teacher's design is their header, so there is no `.pageshell__head` on them
 * to hold to the one-primary rule. Said and counted, never passed.
 */
const OWN_HEAD: ReadonlySet<string> = new Set(['/scene', '/characters']);

interface Offender { rule: string; text: string; cls: string }

/**
 * Visible elements breaking a label rule. Words come from each element's OWN text nodes.
 *
 * The teacher's 2 December designs (Projects, Characters, Scene Studio, Houses, Budgeting, Size Universe)
 * set their own labels — monospace capitals — and his file is the final word on those screens, so markup
 * inside his design roots is counted as `teacher` and not held to this rule. Everything around it still is.
 * His 7 December head line (`.pageshell__svhead`, on every PageShell page) is one of those roots: its
 * "group · descriptor" line is his mono by design. Only the head line: the pages under it are still held to the rule.
 */
async function labelOffenders(page: Page): Promise<{ scanned: number; teacher: number; offenders: Offender[] }> {
  return page.evaluate(() => {
    const out: Offender[] = [];
    let scanned = 0;
    let teacher = 0;
    const own = (el: Element): string => [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
    for (const el of document.querySelectorAll('main *, .nav *')) {
      const text = own(el);
      if (text === '') continue;
      const box = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (box.width === 0 || box.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.closest('.ss-own, .pc-own, .hb-own, .pageshell__svhead') !== null) { teacher += 1; continue; }
      scanned += 1;
      const mono = /mono/i.test(cs.fontFamily);
      const upper = cs.textTransform === 'uppercase';
      const words = text.split(' ').filter((w) => /[A-Za-z]/.test(w)).length;
      const cls = typeof el.className === 'string' && el.className !== '' ? el.className : el.tagName.toLowerCase();
      if (mono && upper) out.push({ rule: 'monospace and uppercase', text, cls });
      else if (upper && words > 3) out.push({ rule: 'uppercase over three words', text, cls });
      else if (mono && words > 6) out.push({ rule: 'monospace over six words', text, cls });
    }
    return { scanned, teacher, offenders: out };
  });
}

async function withBreakdown(page: Page, label: string, context: import('@playwright/test').BrowserContext): Promise<void> {
  const org = await seedOrg(label);
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

test.describe("the approved design's look", () => {
  /* The page's own look is preview22's; the frame around it is the teacher's (30 November 2026), in his colours. */
  test('colours and type: cream ground, his frame in his colours, his serif titles', async ({ page, context }) => {
    const org = await seedOrg('look-colours');
    await useSession(context, org);
    // A page the frame titles: Characters draws the teacher's own head (in his display face) since 2 December 2026.
    await page.goto('/vendors');
    await expect(page.locator('h1')).toBeVisible();
    const style = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="studio-frame"]') as Element;
      const his = (v: string): string => {
        const probe = document.createElement('span');
        probe.style.color = `var(${v})`;
        stage.append(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return rgb;
      };
      return {
        body: getComputedStyle(document.body).backgroundColor,
        frame: getComputedStyle(stage).backgroundColor,
        hisBg: his('--sv-bg'),
        hisInk: his('--sv-ink'),
        h1: getComputedStyle(document.querySelector('h1') as Element).fontFamily,
      };
    });
    expect(style.body).toBe('rgb(239, 232, 216)');
    expect(style.frame, 'the frame is painted in his ground').toBe(style.hisBg);
    // Since 7 December 2026 the title is his head line's (`.sv-sup .sv-sp-title`), in his serif, not preview22's Fraunces.
    expect(style.h1, `h1 is set in ${style.h1}`).toMatch(/^"?Instrument Serif"?,/);
    const primary = page.getByTestId('sidebar-new-project');
    await expect(primary).toBeVisible();
    expect(await primary.evaluate((el) => getComputedStyle(el).backgroundColor), '+ New Project is his ink').toBe(style.hisInk);
  });

  test('the sidebar groups appear in order, and listed routes mark exactly one item current', async ({ page, context }) => {
    const org = await seedOrg('look-nav');
    await useSession(context, org);
    await page.goto('/dashboard');
    // The teacher's side menu (30 November 2026): his six cards, in his order.
    const labels = page.locator('[data-testid="sidebar"] .sv-bg .sv-bn b');
    await expect(labels).toHaveCount(STUDIO_SIDE.length);
    await expect(labels).toHaveText(STUDIO_SIDE.map((g) => g.n));
    // The students section is a student's: preview36 draws it for the student role alone, and a designer's sidebar
    // holds no Students item (navigation as preview36). It is checked below, as a student.
    for (const [, route] of PAGES.filter(([, r]) => r !== '/students')) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      await expect(
        page.locator('[data-testid="sidebar"] [aria-current="page"], [data-testid="menubar"] [aria-current="page"]'),
        `${route} marks exactly one navigation item current`,
      ).toHaveCount(1);
    }
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try { await sql`update users set persona = 'student' where id = ${org.userId}::uuid`; } finally { await sql.end({ timeout: 5 }); }
    await page.goto('/students');
    await expect(page.locator('h1')).toBeVisible();
    const current = page.locator('[data-testid="sidebar"] [aria-current="page"], [data-testid="menubar"] [aria-current="page"]');
    await expect(current, '/students marks exactly one navigation item current, for a student').toHaveCount(1);
    await expect(current).toHaveAttribute('data-testid', 'nav-student-assignments');
  });

  test('labels are kickers, and monospace is for values, on the eight pages', async ({ page, context }) => {
    await withBreakdown(page, 'look-labels', context);
    for (const [name, route] of PAGES) {
      await page.goto(route);
      await expect(page.locator('h1'), `${name} rendered its title`).toBeVisible();
      const { scanned, teacher, offenders } = await labelOffenders(page);
      // Non-vacuity: the page rendered its text. What sits in the teacher's design is counted, not checked.
      expect(scanned + teacher, `${name}: nothing was scanned, so nothing was checked`).toBeGreaterThan(10);
      if (teacher > 0) console.log(`${name}: ${scanned} labels checked, ${teacher} in the teacher's design not held to this rule`);
      expect(offenders, `${name} breaks a label rule`).toEqual([]);
    }
  });

  test('each page header has at most one primary button', async ({ page, context }) => {
    await withBreakdown(page, 'look-primary', context);
    let checked = 0;
    for (const [name, route] of PAGES) {
      await page.goto(route);
      await expect(page.locator('h1'), `${name} rendered its title`).toBeVisible();
      /*
       * COUNT THE HEADER BEFORE COUNTING INSIDE IT. The count ran over
       * `.pageshell__head .button`, and a page with no such header read 0 —
       * inside the permitted range, so the rule passed on a header that was
       * not there. A page that draws its own head is said to, and skipped.
       */
      const head = page.locator('.pageshell__head');
      if (OWN_HEAD.has(route)) {
        await expect(head, `${name} draws its own head, so it has no PageShell header`).toHaveCount(0);
        continue;
      }
      await expect(head, `${name} has exactly one page header`).toHaveCount(1);
      // The Close link is drawn with the header on every PageShell page, so the header's content is there.
      await expect(head.getByTestId('page-close'), `${name}'s header rendered its content`).toBeVisible();
      const primaries = await head.locator('.button:not(.button--ghost):not(.button--danger)').count();
      expect(primaries, `${name} has ${primaries} primary buttons in its header`).toBeLessThanOrEqual(1);
      checked += 1;
    }
    // Non-vacuity: every page with a PageShell header was held to the rule.
    expect(checked, 'page headers checked').toBe(PAGES.length - OWN_HEAD.size);
    console.log(`${checked} page headers checked; ${[...OWN_HEAD].join(' and ')} draw their own head and are not held to this rule`);
  });

  test('Home on a fresh org offers no tour, and its checklist is folded until Show steps', async ({ page, context }) => {
    const org = await seedOrg('look-home');
    await useSession(context, org);
    await page.goto('/dashboard');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByTestId('checklist')).toBeVisible();
    await expect(page.getByTestId('tour-offer')).toHaveCount(0);
    await expect(page.getByTestId('checklist-item')).toHaveCount(0);
    await page.getByTestId('checklist-toggle').click();
    await expect(page.getByTestId('checklist-item').first()).toBeVisible();
  });

  test('at 390px nothing scrolls sideways on the eight pages', async ({ page, context }) => {
    await withBreakdown(page, 'look-390', context);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [name, route] of PAGES) {
      await page.goto(route);
      await expect(page.locator('h1'), `${name} rendered its title`).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${name} at 390px`).toBeLessThanOrEqual(0);
    }
  });
});
