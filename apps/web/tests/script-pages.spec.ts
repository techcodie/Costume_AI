/**
 * SCRIPTS READ LIKE A SCREENPLAY (23 November 2026).
 *
 * The teacher's note: "when generating the script, its text is not good or
 * properly aligned". What was on screen: a scene heading directly under the
 * previous line of dialogue, 22px type on a page as wide as the window, a
 * grey "no mood — declined" on every heading, and a "Download A4 PDF" that
 * printed the screen. This file asserts the opposite of each, on the corpus
 * fixtures, against the PARSER'S own answer fetched from the API.
 *
 * ── HOW IT ASSERTS ──
 *
 * By identity and by count, never by script text (CLAUDE.md, the fourth
 * shape: cues and sluglines repeat by design, so a line of script identifies
 * nothing). A page is its `data-page`, a scene its `data-scene`, a scene
 * number the parser's own `displayNumber` for that scene id. "The page shows
 * the parser's lines" is a COUNT of `[data-line]` per page, which a line
 * moving across a break changes and the script repeating itself cannot fake.
 *
 * Positions are measured on the rendered type as a share of the page's width,
 * against the inches the parser and its corpus fixtures use: action 1.5in,
 * dialogue 2.5in, parentheticals 3.0in, cues 3.7in, transitions flush to
 * 7.5in, on an 8.5in page.
 */
import { randomBytes } from 'node:crypto';

import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import postgres from 'postgres';

import { THEME_STORAGE_KEY } from '../lib/themes';
import { OWNER_URL, expectBreakdown, fixturePath, pageReady, seedOrg, signToken, useSession, type Seeded } from './fixtures';

/** One inch, as a percentage of a US Letter page's width. */
const INCH = 100 / 8.5;
/** Where each role's type starts, as a percentage of the page's width. */
const STARTS_AT: Record<string, number> = {
  action: 1.5 * INCH, shot: 1.5 * INCH, cue: 3.7 * INCH, super: 3.7 * INCH, dialogue: 2.5 * INCH, paren: 3.0 * INCH,
};
/** A transition ends at the right margin. */
const TRANSITION_ENDS_AT = 7.5 * INCH;
/** Half a percent of the page: 3.4px on a 680px page. */
const TOLERANCE = 0.5;

interface ParsedScene {
  id: string; displayNumber: string | null; origin: string; pageStart: number | null;
  bodyElements: { type: string; text: string; page?: number; column?: string; dual?: string }[];
}

/** Upload a corpus fixture through Scene Studio, then read the parser's answer back from the API. */
async function upload(page: Page, fixture: string): Promise<{ scriptId: string; scenes: ParsedScene[] }> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
  // Found by FILENAME, never by taking the first script off a list.
  const parsed = await page.evaluate(async (filename: string) => {
    const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string; filename: string | null }[] };
    const script = list.scripts.find((s) => s.filename === filename);
    if (script === undefined) return null;
    const body = await (await fetch(`/api/scripts/${script.id}/scenes?limit=500`)).json() as { scenes: ParsedScene[] };
    return { scriptId: script.id, scenes: body.scenes };
  }, fixture);
  if (parsed === null) throw new Error(`no script named ${fixture} after the upload — nothing below is a test`);
  return parsed;
}

/** The parser's pages, and how many of its lines each holds. Added scenes are on none. */
function parserPages(scenes: readonly ParsedScene[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of scenes) {
    if (s.origin === 'added') continue;
    // The page a scene begins on is a page even when its heading is all it holds.
    if (typeof s.pageStart === 'number') out.set(s.pageStart, out.get(s.pageStart) ?? 0);
    for (const e of s.bodyElements) {
      if (typeof e.page !== 'number') throw new Error('a parsed line with no page — re-parse; this test reads pages');
      out.set(e.page, (out.get(e.page) ?? 0) + 1);
    }
  }
  return new Map([...out.entries()].sort((a, b) => a[0] - b[0]));
}

async function openReader(page: Page, scriptId: string): Promise<void> {
  await page.goto(`/content-studio/${scriptId}`);
  await pageReady(page);
  await expect(page.getByTestId('book-stage')).toBeVisible({ timeout: 20_000 });
}

interface FaceReport {
  width: number;
  fontPx: number;
  overflow: number;
  lineCount: number;
  numbers: number;
  moods: number;
  lines: { role: string; left: number; right: number }[];
  /** Every heading after the page's first line: its claimed blank lines, what it follows, and the gap drawn, in lines. */
  gaps: { blank: number; after: string; gapLines: number }[];
}

/** One resting page of the book, found by the parser's page number, measured on its type. */
async function measure(page: Page, n: number): Promise<FaceReport> {
  const face = page.locator(`.book__leaf [data-testid="book-face"][data-page="${n}"]`);
  await expect(face).toBeVisible();
  const report = await face.evaluate((f): FaceReport | null => {
    const col = f.querySelector('.book__column');
    if (col === null) return null;
    const box = f.getBoundingClientRect();
    const fontPx = Number.parseFloat(getComputedStyle(col).fontSize);
    const pct = (x: number): number => ((x - box.left) / box.width) * 100;
    const lines = [...f.querySelectorAll<HTMLElement>('[data-line]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { role: el.dataset['role'] ?? '', left: pct(r.left), right: pct(r.right) };
    });
    // Document order: every printed line and every heading's slug.
    const flow = [...f.querySelectorAll<HTMLElement>('[data-line], .book__slug')];
    const gaps: FaceReport['gaps'] = [];
    flow.forEach((el, i) => {
      if (i === 0 || !el.classList.contains('book__slug')) return;
      const heading = el.closest<HTMLElement>('[data-testid="book-heading"]');
      const before = flow[i - 1];
      if (heading === null || before === undefined) return;
      const gapPx = el.getBoundingClientRect().top - before.getBoundingClientRect().bottom;
      gaps.push({ blank: Number(heading.dataset['blank'] ?? '-1'), after: before.dataset['role'] ?? 'heading', gapLines: gapPx / fontPx });
    });
    return {
      width: box.width, fontPx, overflow: col.scrollHeight - col.clientHeight, lineCount: lines.length,
      numbers: f.querySelectorAll('[data-testid="book-scene-number"]').length,
      moods: f.querySelectorAll('[data-testid="book-mood"]').length,
      lines, gaps,
    };
  });
  if (report === null) throw new Error(`page ${n} has no text block`);
  return report;
}

/** Turn through the whole book from where it is, returning the parser pages each resting leaf showed. */
async function walk(page: Page, each: (n: number) => Promise<void>): Promise<number[]> {
  const seen: number[] = [];
  for (let guard = 0; guard < 200; guard += 1) {
    await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
    const faces = page.locator('.book__leaf [data-testid="book-face"]');
    await expect(faces.first()).toBeVisible();
    // -1 is outside every page number, so a face without one fails the comparison below.
    const shown = await faces.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-page') ?? '-1')));
    for (const n of shown) { seen.push(n); await each(n); }
    const next = page.getByTestId('book-next');
    if (await next.isDisabled()) break;
    await next.click();
  }
  return seen;
}

async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function setTheme(page: Page, theme: 'prussian' | 'noir'): Promise<void> {
  await page.evaluate(([key, value]) => {
    if (value === 'prussian') window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  }, [THEME_STORAGE_KEY, theme] as const);
}

/** A production house the production linked, signed in (the house workspace's own helper, here). */
async function houseFor(org: Seeded): Promise<Seeded> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona)
      values (${`house-${randomBytes(4).toString('hex')}@house.e2e`}, 'Studio House', 'production') returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role) values (${org.orgId}::uuid, ${org.projectId}::uuid, ${userId}::uuid, 'production_house')`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function asHouse(browser: Browser, who: Seeded): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

test.describe('scripts read like a screenplay', () => {
  test('the book is the parser\'s pages, at screenplay margins and size, with space before every heading; moods only when asked; printed one page to an A4 sheet', async ({ page, context }) => {
    test.setTimeout(300_000);
    const org = await seedOrg('script-pages');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { scriptId, scenes } = await upload(page, 'pdf-standard.pdf');
    const pages = parserPages(scenes);
    expect(pages.size, 'pdf-standard reads as several pages — one page proves nothing about breaks').toBeGreaterThan(1);
    // A spec script: no scene carries a printed number, so none may be printed.
    expect(scenes.filter((s) => s.displayNumber !== null)).toEqual([]);

    await openReader(page, scriptId);
    // At 1440 two 680px pages do not fit beside the sidebar: one page, at full size.
    await expect(page.getByTestId('book-stage')).toHaveAttribute('data-leaves', '1');

    let gapsChecked = 0;
    let linesChecked = 0;
    let transitionsChecked = 0;
    /** Scene id → the page its heading was printed on. */
    const headingOn = new Map<string, number>();
    const seen = await walk(page, async (n) => {
      const r = await measure(page, n);
      const ids = await page.locator(`.book__leaf [data-testid="book-face"][data-page="${n}"] [data-testid="book-heading"]`)
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-scene') ?? ''));
      for (const id of ids) {
        expect(headingOn.has(id), `scene ${id} has a heading on more than one page`).toBe(false);
        headingOn.set(id, n);
      }
      // ONE PAGE PER PARSER PAGE, holding exactly the parser's lines for it.
      expect(r.lineCount, `page ${n} renders a different number of lines than the parser put on it`).toBe(pages.get(n) ?? -1);
      expect(r.overflow, `page ${n} is taller than its page and scrolls`).toBeLessThanOrEqual(1);
      // A page-sized page, and 12 point on it: the page's width over 51.
      expect(r.width, `page ${n} is ${r.width}px wide; a page is at most 680px`).toBeLessThanOrEqual(680.5);
      expect(Math.abs(r.fontPx - r.width / 51), `page ${n}: type ${r.fontPx}px is not 12pt on a ${r.width}px page`).toBeLessThan(0.1);
      expect(r.numbers, `page ${n}: a spec script prints no scene numbers`).toBe(0);
      expect(r.moods, `page ${n}: moods are shown although nobody asked`).toBe(0);
      for (const line of r.lines) {
        if (line.role === 'transition') {
          expect(Math.abs(line.right - TRANSITION_ENDS_AT), `page ${n}: a transition ends at ${line.right.toFixed(2)}%, not 7.5in`).toBeLessThan(TOLERANCE);
          transitionsChecked += 1;
          continue;
        }
        const at = STARTS_AT[line.role];
        expect(at, `page ${n}: a line with no known role "${line.role}"`).toBeDefined();
        expect(Math.abs(line.left - (at ?? -100)), `page ${n}: a ${line.role} starts at ${line.left.toFixed(2)}% of the page, not ${(at ?? 0).toFixed(2)}%`).toBeLessThan(TOLERANCE);
        linesChecked += 1;
      }
      // THE BUG THE TEACHER SAW: a heading directly under the line before it.
      for (const gap of r.gaps) {
        expect(gap.blank, `page ${n}: a heading after a ${gap.after} claims ${gap.blank} blank lines`).toBe(gap.after === 'transition' ? 1 : 2);
        expect(gap.gapLines, `page ${n}: a heading sits ${gap.gapLines.toFixed(2)} lines under the ${gap.after} before it`).toBeGreaterThan(gap.blank - 0.15);
        gapsChecked += 1;
      }
    });
    expect(seen, 'the book did not show the parser\'s pages, each once, in order').toEqual([...pages.keys()]);
    // EVERY HEADING ON THE PAGE THE PARSER SAYS ITS SCENE BEGINS — including a
    // heading at the foot of a page whose first line is overleaf (scene 5 here).
    const begins = scenes.filter((s) => s.origin !== 'added').map((s) => [s.id, s.pageStart] as const);
    expect(begins.length).toBeGreaterThan(0);
    expect(begins.map(([id]) => [id, headingOn.get(id) ?? -1])).toEqual(begins);
    const overleaf = scenes.filter((s) => typeof s.pageStart === 'number' && typeof s.bodyElements[0]?.page === 'number'
      && (s.bodyElements[0]?.page ?? 0) > s.pageStart).length;
    expect(overleaf, 'the fixture no longer has a heading whose first line is overleaf — the case this guards').toBeGreaterThan(0);
    expect(gapsChecked, 'no heading followed another line on any page — the gap was never measured').toBeGreaterThan(0);
    expect(linesChecked).toBeGreaterThan(0);
    expect(transitionsChecked, 'no transition was measured').toBeGreaterThan(0);
    console.log(`[script-pages] ${seen.length} pages, ${linesChecked} lines at their margins, ${gapsChecked} heading gaps, ${transitionsChecked} transitions`);

    // MOODS: none until asked for, one note per heading when asked, none again after.
    const headings = page.locator('.book__leaf [data-testid="book-heading"]');
    await expect(headings.first()).toBeVisible();
    const headingCount = await headings.count();
    expect(headingCount).toBeGreaterThan(0);
    const moods = page.locator('.book__leaf [data-testid="book-mood"]');
    await expect(moods).toHaveCount(0);
    await page.getByTestId('book-moods-toggle').check();
    await expect(moods).toHaveCount(headingCount);
    await page.getByTestId('book-moods-toggle').uncheck();
    await expect(moods).toHaveCount(0);

    // PRINTED: the copy exists only while printing — a cover, then every parser page on its own sheet.
    await expect(page.getByTestId('book-sheet')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    const sheets = page.getByTestId('book-sheet');
    await expect(sheets).toHaveCount(pages.size);
    await expect(page.getByTestId('book-sheet-cover')).toHaveCount(1);
    expect(await sheets.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-page') ?? '-1')))).toEqual([...pages.keys()]);
    for (const [n, count] of pages) {
      await expect(page.locator(`[data-testid="book-sheet"][data-page="${n}"] [data-line]`), `sheet ${n} holds the parser's lines for page ${n}`).toHaveCount(count);
    }
    await page.emulateMedia({ media: 'print' });
    // 210mm at 96dpi: an A4 sheet.
    const sheetWidth = await sheets.first().evaluate((e) => e.getBoundingClientRect().width);
    expect(Math.abs(sheetWidth - (210 / 25.4) * 96), `a sheet is ${sheetWidth}px wide, not A4`).toBeLessThan(2);
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const printedPages = pdf.match(/\/Type\s*\/Page(?!s)/g)?.length ?? -1;
    expect(printedPages, 'the PDF is not the cover plus one sheet per parser page').toBe(pages.size + 1);
    const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf);
    expect(box, 'no page size in the PDF').not.toBeNull();
    expect(Math.round(Number(box?.[1] ?? -1)), 'not A4 portrait (595 x 842 pt)').toBe(595);
    expect(Math.round(Number(box?.[2] ?? -1))).toBe(842);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.getByTestId('book-sheet')).toHaveCount(0);

    // A PHONE: the page scales down; nothing scrolls sideways.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const face = page.locator('.book__leaf [data-testid="book-face"]').first();
      await expect(face).toBeVisible();
      await expect.poll(async () => face.evaluate((f) => f.getBoundingClientRect().width), { timeout: 5_000 }).toBeLessThanOrEqual(width);
      expect(await sideways(page), `the reader scrolls sideways at ${width}px`).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ACCESSIBILITY, in the default theme, on the reader itself (Noir went with the old frame's picker).
    for (const theme of ['prussian'] as const) {
      await setTheme(page, theme);
      await openReader(page, scriptId);
      await page.getByTestId('book-moods-toggle').check();
      await expect(page.locator('.book__leaf [data-testid="book-mood"]').first()).toBeVisible();
      const results = await new AxeBuilder({ page }).include('[data-testid="script-reader"]').analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((x) => x.target.join(' ')).join(' | ')}`);
      expect(serious, `axe, ${theme}`).toEqual([]);
    }
  });

  test('a shooting script prints each scene\'s own number in both margins', async ({ page, context }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('script-pages-numbers');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { scriptId, scenes } = await upload(page, 'pdf-shooting-script.pdf');
    const numberOf = new Map(scenes.map((s) => [s.id, s.displayNumber]));
    expect([...numberOf.values()].filter((n) => n !== null).length, 'the fixture carries no scene numbers — nothing below is a test').toBeGreaterThan(0);

    await openReader(page, scriptId);
    const headings = page.locator('.book__leaf [data-testid="book-heading"]');
    await expect(headings.first()).toBeVisible();
    const seen = await headings.evaluateAll((els) => els.map((h) => {
      const face = h.closest('[data-testid="book-face"]');
      const f = face === null ? null : face.getBoundingClientRect();
      const left = h.querySelector<HTMLElement>('.book__num--left');
      const right = h.querySelector<HTMLElement>('.book__num--right');
      const pct = (el: HTMLElement | null): number => (el === null || f === null ? -100 : ((el.getBoundingClientRect().left - f.left) / f.width) * 100);
      return {
        scene: h.getAttribute('data-scene') ?? '', left: left?.textContent ?? null, right: right?.textContent ?? null,
        leftAt: pct(left), rightAt: pct(right), rightHidden: right?.getAttribute('aria-hidden') ?? null,
      };
    }));
    let numbered = 0;
    for (const h of seen) {
      const printed = numberOf.get(h.scene);
      expect(printed, `a heading for a scene the parser does not have (${h.scene})`).toBeDefined();
      if (printed === null || printed === undefined) {
        expect([h.left, h.right], `scene ${h.scene} prints no number, so none is drawn`).toEqual([null, null]);
        continue;
      }
      // The scene's OWN number, by its id — in both margins, read once.
      expect([h.left, h.right]).toEqual([printed, printed]);
      expect(Math.abs(h.leftAt - 0.5 * INCH), `scene ${h.scene}: left number at ${h.leftAt.toFixed(2)}%, not 0.5in`).toBeLessThan(TOLERANCE);
      expect(Math.abs(h.rightAt - 7.5 * INCH), `scene ${h.scene}: right number at ${h.rightAt.toFixed(2)}%, not 7.5in`).toBeLessThan(TOLERANCE);
      expect(h.rightHidden, 'the second copy is hidden from a screen reader').toBe('true');
      numbered += 1;
    }
    expect(numbered, 'no numbered heading on the open page').toBeGreaterThan(0);
  });

  test('a scene added in Scene Studio is left off the pages and said, and the book still stands', async ({ page, context }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('script-pages-added');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { scriptId, scenes } = await upload(page, 'pdf-standard.pdf');
    const pages = parserPages(scenes);
    const after = scenes[0]?.id;
    if (after === undefined) throw new Error('no scenes parsed');
    const added = await page.evaluate(async ([id, afterSceneId]) => {
      const r = await fetch(`/api/scripts/${id}/operations`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'add', afterSceneId, slug: 'INT. SIGNAL HUT - NIGHT', body: 'VESNA listens.' }),
      });
      return r.status;
    }, [scriptId, after] as const);
    expect(added, 'the add was refused').toBeLessThan(300);
    // Precondition, asserted: the listing the book reads now carries the added scene.
    const origins = await page.evaluate(async (id: string) => {
      const body = await (await fetch(`/api/scripts/${id}/scenes?limit=500`)).json() as { scenes: { origin: string }[] };
      return body.scenes.map((s) => s.origin);
    }, scriptId);
    expect(origins.filter((o) => o === 'added'), 'the listing has no added scene — nothing below is a test').toHaveLength(1);

    await openReader(page, scriptId);
    await expect(page.getByTestId('book-unpaginated'), 'one added scene stopped the whole book').toHaveCount(0);
    await expect(page.getByTestId('book-not-in-script')).toHaveAttribute('data-count', '1');
    const seen = await walk(page, async () => {});
    expect(seen, 'an added scene changed the parser\'s pages').toEqual([...pages.keys()]);
  });

  test('a script\'s printed lines are set as printed — none wraps again, the longest included — and a super says it is on screen', async ({ page, context }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('script-pages-printed');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { scriptId, scenes } = await upload(page, 'text-supers-at-cue-margin.txt');
    const elements = scenes.flatMap((s) => s.bodyElements);
    // Non-vacuity, by LENGTH: lines longer than the standard 60-character margin exist.
    expect(elements.filter((e) => e.text.length > 60).length, 'no printed line runs past 60 characters — nothing below is a test').toBeGreaterThan(0);
    expect(elements.filter((e) => e.type === 'super').length, 'no super stored').toBeGreaterThan(0);

    await openReader(page, scriptId);
    const column = page.locator('.book__leaf .book__column').first();
    await expect(column).toHaveAttribute('data-set-as', 'printed');
    let long = 0;
    let supers = 0;
    await walk(page, async (n) => {
      const lines = await page.locator(`.book__leaf [data-testid="book-face"][data-page="${n}"] [data-line]`).evaluateAll((els) => els.map((e) => ({
        lines: e.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(e).fontSize),
        chars: (e.textContent ?? '').length,
        role: e.getAttribute('data-role') ?? '',
        note: getComputedStyle(e, '::before').content,
        afterSuper: e.previousElementSibling?.getAttribute('data-role') === 'super',
      })));
      expect(lines.length, `page ${n} shows no lines`).toBeGreaterThan(0);
      for (const l of lines) {
        expect(l.lines, `page ${n}: a printed line of ${l.chars} characters wraps onto ${l.lines.toFixed(1)} lines`).toBeLessThan(1.5);
        if (l.chars > 60) long += 1;
        if (l.role !== 'super') continue;
        // Once per super: the first line of a card carries the note, a second line does not.
        expect(l.note, `page ${n}: a super's margin note`).toBe(l.afterSuper ? 'none' : '"on screen"');
        supers += 1;
      }
    });
    expect(long, 'no line past 60 characters was measured').toBeGreaterThan(0);
    expect(supers, 'no super was measured').toBeGreaterThan(0);
  });

  test('dual dialogue is set side by side, each column in its own order', async ({ page, context }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('script-pages-dual');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { scriptId, scenes } = await upload(page, 'fdx-dual-dialogue.fdx');
    const dual = scenes.flatMap((s) => s.bodyElements).filter((e) => typeof e.dual === 'string');
    const groups = new Set(dual.map((e) => e.dual));
    expect(groups.size, 'no dual block stored — re-parse, or persist dropped the columns').toBeGreaterThan(0);

    await openReader(page, scriptId);
    const blocks = page.locator('.book__leaf .book__dual');
    await expect(blocks.first()).toBeVisible();
    await expect(blocks).toHaveCount(groups.size);
    for (const group of groups) {
      const block = page.locator(`.book__leaf .book__dual[data-dual="${group ?? ''}"]`);
      const want = (side: string): number => dual.filter((e) => e.dual === group && e.column === side).length;
      await expect(block.locator('[data-column="left"] [data-line]')).toHaveCount(want('left'));
      await expect(block.locator('[data-column="right"] [data-line]')).toHaveCount(want('right'));
      const xs = await block.locator('.book__dual-col').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
      expect(xs.length).toBe(2);
      expect((xs[0] ?? 1) < (xs[1] ?? 0), 'the two speeches are not side by side').toBe(true);
    }
    // Every stored line appears once: dual lines are not also printed as a list.
    const total = scenes.reduce((n, s) => n + s.bodyElements.length, 0);
    await expect(page.locator('.book__leaf [data-line]')).toHaveCount(total);
    // A Final Draft file is paragraphs, not printed lines: they wrap at the standard margins.
    await expect(page.locator('.book__leaf .book__column').first()).toHaveAttribute('data-set-as', 'paragraphs');
    const wrapped = await page.locator('.book__leaf .book__action[data-line]').evaluateAll((els) =>
      els.filter((e) => e.getBoundingClientRect().height > Number.parseFloat(getComputedStyle(e).fontSize) * 1.5).length);
    expect(wrapped, 'no action paragraph wrapped — a paragraph script was set as printed lines').toBeGreaterThan(0);
  });

  test('the production house reads its raw script set as a screenplay, a rule where each parser page turns', async ({ page, context, browser }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('script-pages-house');
    await useSession(context, org);
    const { scenes } = await upload(page, 'pdf-standard.pdf');
    const pages = parserPages(scenes);
    const lineTotal = [...pages.values()].reduce((a, b) => a + b, 0);

    const h = await asHouse(browser, await houseFor(org));
    try {
      const hp = h.page;
      await hp.goto(`/portal/house/${org.projectId}?tab=script&mode=raw`);
      await pageReady(hp);
      const sheet = hp.getByTestId('house-script-text');
      await expect(sheet).toBeVisible();
      await expect(sheet.locator('[data-line]'), 'the sheet does not hold every line the parser read').toHaveCount(lineTotal);
      await expect(sheet.locator('section[data-scene]')).toHaveCount(scenes.length);
      const breaks = sheet.getByTestId('book-flow-break');
      await expect(breaks).toHaveCount(pages.size);
      expect(await breaks.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-page') ?? '-1')))).toEqual([...pages.keys()]);
      // The cue at 3.7in of the sheet's 8.5in, as on a page of the book.
      const cues = await sheet.locator('.book__cue[data-line]').evaluateAll((els) => {
        const text = els[0]?.closest('.book__flow-text')?.getBoundingClientRect();
        return els.map((e) => (text === undefined ? -100 : ((e.getBoundingClientRect().left - text.left) / text.width) * 100));
      });
      expect(cues.length).toBeGreaterThan(0);
      for (const at of cues) expect(Math.abs(at - 3.7 * INCH), `a cue at ${at.toFixed(2)}% of the sheet`).toBeLessThan(TOLERANCE);
      for (const width of [390, 320]) {
        await hp.setViewportSize({ width, height: 800 });
        await expect(sheet).toBeVisible();
        await expect.poll(async () => sideways(hp), { timeout: 5_000, message: `the house's raw script scrolls sideways at ${width}px` }).toBeLessThanOrEqual(1);
      }
    } finally {
      await h.close();
    }
  });
});
