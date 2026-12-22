/**
 * ══ THE WHOLE SITE ON BIG DATA, AS EVERY ROLE, AT A PHONE, A LAPTOP AND A WIDE SCREEN ══
 *
 * The client's ask (19 December 2026): one product that does not break. This opens every page each role reaches
 * (tests/no-break-plan.ts) at 390×844, 1024×768 and 1440×900, on an organisation filled by tests/big-data-seed.ts,
 * and records every break it finds — it never stops at the first:
 *
 *   page-overflow   the page itself scrolls sideways
 *   cut-off         an element runs past the window's right edge (tests/cut-off.ts cutOffAtRight)
 *   clipped-text    a box that hides its overflow cuts its own text (cut-off.ts clippedText)
 *   menu-scrolls    the open side menu scrolls sideways: something in it is wider than the menu
 *   pageerror       an uncaught error in the page
 *   console         a console error (no-break-verdict.ts CONSOLE_ALLOWED starts EMPTY)
 *   hydration       React's #418/#423/#425: the server and the browser drew different pages
 *   http-5xx        a response the server failed
 *   not-ready       the page did not load or never settled; it is measured anyway
 *   blank           the page's own content drew no text (the frame's does not count), so nothing of it was checked
 *   seed-not-shown  a witness page's own list showed fewer than WITNESS_FLOOR seeded rows: the big data did not reach it
 *   markup-ran      the seed's markup-shaped text ran as markup instead of staying text
 *
 * ── WHY THE DOCUMENT'S WIDTH IS NOT ENOUGH ──
 *
 * His frame's root clips sideways (`.sv-root { overflow-x: clip }`, studio-app.css): whatever runs past the window
 * inside the frame is cut, not scrolled to, and the document never grows. So the page-width checks elsewhere in this
 * suite cannot fail on a framed page. The geometric reads (cutOffAtRight, clippedText) are what can.
 *
 * ── READING A RED RUN ──
 *
 * Each role's test ends with ONE assertion over everything it found, its message grouped by kind, then by the
 * element a fix would touch, then the pages — one component's fix clears many rows. The full list is attached as
 * JSON and appended, finding by finding, to `findings.jsonl` in the test's output folder, which a timeout does not
 * lose. COPY `apps/web/test-results` BEFORE RE-RUNNING: the next run deletes it (the standing rule: capture
 * before you re-run). docs/qa-no-break-sweep.md.
 *
 * ── WHAT IT CANNOT SEE, STATED ──
 *
 * Content behind a client-side tab, a dialog or a menu that opens on a click is not measured by the walk: each page
 * is read as it first settles. The one exception is the last test here, which opens the night's fixed card grids at
 * 360, his Fashion Law glossary and comparison tabs among them. Squeezed text (a column a few letters wide) is
 * counted at 390, not failed.
 *
 * ── WHY THE SIDE MENU HAS A CHECK OF ITS OWN ──
 *
 * The open side menu (`.sv-sb`, at 1024 and 1440) scrolls (`overflow: auto`, studio.css), so text wider than it
 * makes it scroll sideways instead of running past it. cutOffAtRight and clippedText both treat what sits inside a
 * sideways scroller as reachable, so neither can see a name too long for the menu; `menu-scrolls` can.
 */
import { appendFileSync } from 'node:fs';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { seedBigData, type BigData } from '../tests/big-data-seed';
import { FRAME_PARTS, MARKER, WITNESS_FLOOR, witnessFor } from '../tests/big-data-witnesses';
import { clippedText, cutOffAtRight, cutOffAtRightExcusingDecoration, squeezedText } from '../tests/cut-off';
import { deskFor } from '../tests/desk-session';
import { useSession } from '../tests/fixtures';
import { ROLES, WIDTHS, planFor, type Role } from '../tests/no-break-plan';
import { FAKE_SOURCES_ORIGIN } from '../tests/ports';
import {
  BUSY_TEXT, CLIP_EXCUSES, CLIP_RULES, CUT_EXCUSES, RECORDER_EXCUSE, SANDBOX_BLOCK, classifyConsole, classifyPageError, elementOf,
  isServerFailure, sandboxBlockIsPagesOwn, summarise, tally, type Finding,
} from '../tests/no-break-verdict';

/* One test per role, so `--workers=N` splits the run and `-g designer` runs one role. Each worker seeds its own org. */
test.describe.configure({ mode: 'parallel' });

let big: BigData | null = null;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(15 * 60_000);
  big = await seedBigData(browser);
  const { notWalked } = planFor(big.slots);
  process.stdout.write(`\n  no-break: ${notWalked.length} route patterns not walked (no record of their kind in the seed):\n`
    + `${notWalked.map((n) => `    ${n.pattern} — ${n.why}`).join('\n')}\n`
    + '  A teacher is the designer\'s frame plus /students/**, which the designer\'s walk opens.\n');
});

type Noted = Omit<Finding, 'role' | 'url' | 'width'>;

/** A browser signed in as the role, with motion reduced so no box is measured mid-animation. */
async function contextFor(browser: Browser, role: Role, data: BigData): Promise<BrowserContext> {
  if (role.kind === 'visitor') {
    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' });
    /*
     * THE SIGN-IN'S VIDEO IS THE SUITE'S, NOT THE SITE'S. playwright.config.ts points the hero video and its poster
     * at the stand-in's /brand/hero-e2e*, which answers 404 until a spec puts a video there. Matching the console
     * line on its location did not hold: Chrome gives a failed load's console line no address, so every signed-out
     * page reported the 404 (round of 21 December). The sweep answers that one path itself, with nothing, so the
     * page shows its poster-less panel and logs nothing; any other 404, the site's own included, is still a finding.
     */
    await visitor.route(`${FAKE_SOURCES_ORIGIN}/brand/hero-e2e*`, (r) => r.fulfill({ status: 204, body: '' }));
    return visitor;
  }
  if (role.kind === 'desk') {
    const desk = await deskFor(browser, { org: data.owner, vendorId: data.workshop.vendorId, vendorName: data.workshop.vendorName });
    await desk.shop.close();
    return desk.shopContext;
  }
  const who = data.accounts[role.name];
  if (who === undefined) throw new Error(`no account was seeded for the role "${role.name}"`);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await useSession(context, who);
  return context;
}

/**
 * Busy markers still on screen: an `aria-busy` region, or a placeholder that says it is still fetching in any of
 * the app's wordings (no-break-verdict.ts BUSY_TEXT — "Reading your cast's sizes…" as well as "Loading…"). Read
 * from the element that holds the words, over its whole text, so "Reading {name}…" drawn as three text nodes counts.
 */
function busy(page: Page): Promise<string[]> {
  return page.evaluate((busyText) => {
    const placeholder = new RegExp(busyText);
    const shown = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const name = (el: Element): string => {
      const id = el.getAttribute('data-testid');
      return `${el.tagName.toLowerCase()}${id === null ? '' : `[${id}]`}`;
    };
    const marked = Array.from(document.querySelectorAll('[aria-busy="true"]')).filter(shown).map((el) => `${name(el)} aria-busy`);
    const said = Array.from(document.querySelectorAll('body *')).filter((el) => {
      if (!Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '')) return false;
      const text = el.textContent ?? '';
      // A placeholder is a line, not a page: a long text is content, and is not read through on every poll.
      return text.length <= 400 && placeholder.test(text.replace(/\s+/g, ' ').trim()) && shown(el);
    }).map((el) => `${name(el)} "${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)}"`);
    return [...marked, ...said];
  }, BUSY_TEXT.source);
}

/** Wait, with auto-retrying expects only, until the page has drawn what it is going to draw. */
async function settle(page: Page): Promise<void> {
  await expect(page.getByTestId('page-loading'), 'the page skeleton never cleared').toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('main#main[data-page-hydrated="false"]'), 'the page never hydrated').toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => page.locator('main').count(), { timeout: 15_000, message: 'the page drew no <main>' }).toBeGreaterThan(0);
  // Which placeholders were still up is the finding's detail: "did not settle" alone hands the reader a search.
  let still: string[] = [];
  try {
    await expect.poll(async () => { still = await busy(page); return still.length; }, { timeout: 20_000 }).toBe(0);
  } catch {
    throw new Error(`the page was still loading after 20s: ${still.slice(0, 3).join('; ')}${still.length > 3 ? `; and ${still.length - 3} more` : ''}`);
  }
}

/**
 * What the page's OWN content drew: visible elements with text of their own inside <main>, the frame's parts left
 * out (big-data-witnesses.ts FRAME_PARTS), and how many of those carry the seed's marker. The frame draws text, and
 * the marker, on every page whatever the page did, so neither "drawn" nor "the seed reached it" may be read from it.
 */
function ownContent(page: Page): Promise<{ texts: number; marked: number; root: string }> {
  return page.evaluate(({ frame, marker }) => {
    const mains = Array.from(document.querySelectorAll('main'));
    const root = document.querySelector('main#main') ?? (mains.length === 1 ? mains[0] ?? null : null);
    if (root === null) return { texts: 0, marked: 0, root: `no main#main, and ${mains.length} <main> elements` };
    let texts = 0;
    let marked = 0;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (frame.some((part) => el.closest(part) !== null)) continue;
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
      if (own === '') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      texts += 1;
      if (own.includes(marker)) marked += 1;
    }
    return { texts, marked, root: root.id === '' ? 'main' : `main#${root.id}` };
  }, { frame: [...FRAME_PARTS], marker: MARKER });
}

/** One address at one width, in a page of its own so every listener belongs to this load alone. */
async function visit(
  context: BrowserContext, url: string, size: { width: number; height: number }, witness: boolean, record: (f: Noted) => void,
): Promise<{ measured: boolean; squeezed: number; excused: Record<string, number> }> {
  const page = await context.newPage();
  const seen = new Set<string>();
  let sandboxBlocks = 0;
  let framesRead = false;
  // An error reported twice (once as a console line, once as an uncaught error) is one finding.
  const once = (f: Noted): void => {
    const key = `${f.kind}|${f.detail}`;
    if (seen.has(key)) return;
    seen.add(key);
    record(f);
  };
  try {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    page.on('pageerror', (e) => {
      const v = classifyPageError(`${e.name}: ${e.message}`);
      once({ kind: v.kind, element: null, detail: v.detail });
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      // A sandboxed frame refusing a script: decided once the page's frames are read (no-break-verdict.ts). One that
      // arrives after that read is counted as the page's, since nothing is left to tell it apart.
      if (SANDBOX_BLOCK.test(m.text().trim())) {
        if (framesRead) once({ kind: 'console', element: null, detail: m.text().trim() });
        else sandboxBlocks += 1;
        return;
      }
      // The suite's own hero video no longer 404s: contextFor answers its path (the visitor's context).
      const v = classifyConsole(m.text());
      if (v.kind !== 'allowed') once({ kind: v.kind, element: null, detail: v.detail });
    });
    page.on('response', (r) => {
      if (isServerFailure(r.status())) once({ kind: 'http-5xx', element: null, detail: `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}` });
    });

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    } catch (e) {
      once({ kind: 'not-ready', element: null, detail: `did not load: ${String(e).split('\n')[0] ?? ''}` });
    }
    try {
      await settle(page);
    } catch (e) {
      once({ kind: 'not-ready', element: null, detail: `did not settle: ${String(e).split('\n')[0] ?? ''}` });
    }
    if (witness) {
      // The page's own list, the frame left out: the crumbs and the side menu name the marker on every page.
      let marked = 0;
      try {
        await expect.poll(async () => { marked = (await ownContent(page)).marked; return marked; }, { timeout: 15_000 }).toBeGreaterThanOrEqual(WITNESS_FLOOR);
      } catch {
        once({ kind: 'seed-not-shown', element: null, detail: `its own content showed ${marked} "${MARKER}" texts, fewer than ${WITNESS_FLOOR}: the big data did not reach its list` });
      }
    }

    // Measured only once the page has settled (or been given up on, which is itself recorded above).
    const doc = await page.evaluate(() => ({
      sw: Math.max(document.documentElement.scrollWidth, document.body === null ? 0 : document.body.scrollWidth),
      cw: document.documentElement.clientWidth,
    }));
    if (doc.sw > doc.cw + 1) once({ kind: 'page-overflow', element: null, detail: `the page scrolls sideways: ${doc.sw}px of content in ${doc.cw}px` });
    const cut = await cutOffAtRightExcusingDecoration(page, 'body');
    for (const line of cut.lines) once({ kind: 'cut-off', element: elementOf(line), detail: line });
    const clipped = await clippedText(page, 'body', CLIP_RULES);
    const own = await ownContent(page);
    if (own.texts === 0) once({ kind: 'blank', element: null, detail: `the page's own content drew no text (${own.root}; the frame's text does not count)` });
    for (const f of clipped.findings) once({ kind: 'clipped-text', element: f.element, detail: f.detail });
    const frames = await page.evaluate(() => [...document.querySelectorAll('iframe[sandbox][srcdoc]')]
      .filter((f) => !(f.getAttribute('sandbox') ?? '').split(/\s+/).includes('allow-scripts'))
      .map((f) => f.getAttribute('srcdoc') ?? ''));
    framesRead = true;
    let recorder = 0;
    if (sandboxBlocks > 0) {
      if (sandboxBlockIsPagesOwn(frames)) {
        once({ kind: 'console', element: null, detail: `a sandboxed frame refused a script ${sandboxBlocks} time(s), and ${frames.length === 0 ? 'no sandboxed frame was left to read' : 'one of them holds script-like markup'}` });
      } else recorder = sandboxBlocks;
    }
    if (await page.evaluate(() => Reflect.get(window, '__xss') !== undefined)) {
      once({ kind: 'markup-ran', element: null, detail: 'the seed\'s <img onerror>/<script> text ran as markup' });
    }
    const menu = await page.evaluate(() => {
      const sb = document.querySelector('[data-testid="sidebar"]');
      // Folded (a phone, or closed): hidden on purpose, so there is nothing to scroll.
      if (sb === null || sb.clientWidth < 2) return null;
      return sb.scrollWidth > sb.clientWidth + 1 ? `${sb.scrollWidth}px of content in ${sb.clientWidth}px` : null;
    });
    if (menu !== null) once({ kind: 'menu-scrolls', element: 'aside[sidebar].sv-sb', detail: `the side menu scrolls sideways: ${menu}` });
    const squeezed = size.width <= 390 ? (await squeezedText(page, 'body')).length : 0;
    return {
      measured: own.texts > 0, squeezed,
      excused: { ...clipped.excused, decoration: cut.decoration, 'carousel (cut-off)': cut.carousel, [RECORDER_EXCUSE.rule]: recorder },
    };
  } catch (e) {
    once({ kind: 'not-ready', element: null, detail: `could not be measured: ${String(e).split('\n')[0] ?? ''}` });
    return { measured: false, squeezed: 0, excused: {} };
  } finally {
    await page.close();
  }
}

for (const role of ROLES) {
  test(`${role.name}: every page it reaches, at 390, 1024 and 1440 wide, on big data — nothing cut off, nothing thrown`, async ({ browser }, testInfo) => {
    if (big === null) throw new Error('the big-data seed did not run (see beforeAll)');
    const data = big;
    const mine = planFor(data.slots).roles.find((r) => r.role.name === role.name);
    if (mine === undefined) throw new Error(`the plan has no role named "${role.name}"`);
    // From its own size: the 18 December crawl's medians were 2-3s a page; a page that never settles costs ~30s more.
    test.setTimeout(mine.urls.length * WIDTHS.length * 30_000 + 5 * 60_000);
    expect(mine.urls.length, `${role.name} has nothing to open — the sweep would be vacuous`).toBeGreaterThan(0);

    const findings: Finding[] = [];
    const log = testInfo.outputPath('findings.jsonl');
    const excused: Record<string, number> = {};
    let squeezed = 0;
    let visits = 0;
    let measured = 0;
    const context = await contextFor(browser, role, data);
    try {
      for (const url of mine.urls) {
        const witness = role.kind === 'designer' && witnessFor(url) !== undefined;
        for (const size of WIDTHS) {
          const result = await visit(context, url, { width: size.width, height: size.height }, witness, (f) => {
            const finding: Finding = { role: role.name, url, width: size.width, ...f };
            findings.push(finding);
            appendFileSync(log, `${JSON.stringify(finding)}\n`);
          });
          visits += 1;
          if (result.measured) measured += 1;
          squeezed += result.squeezed;
          for (const [rule, n] of Object.entries(result.excused)) excused[rule] = (excused[rule] ?? 0) + n;
        }
      }
    } finally {
      await context.close();
    }

    const summary = summarise(findings);
    await testInfo.attach(`no-break-${role.name}.json`, {
      contentType: 'application/json',
      body: JSON.stringify({ role: role.name, planned: mine.urls, visits, measured, tally: tally(findings), excused, squeezed, findings }, null, 2),
    });
    process.stdout.write(`\n  ${role.name}: ${visits} visits of ${mine.urls.length} pages, ${measured} with the page's own content measured; ${findings.length} breaks ${JSON.stringify(tally(findings))}; `
      + `${squeezed} squeezed texts at 390 (counted, not failed)\n`
      + `${CLIP_EXCUSES.map((e) => `    clipped text excused by ${e.rule}: ${excused[e.rule] ?? 0} — ${e.why}`).join('\n')}\n`
      + `${CUT_EXCUSES.map((e) => `    cut-off excused by ${e.rule}: ${excused[e.rule === 'carousel' ? 'carousel (cut-off)' : e.rule] ?? 0} — ${e.why}`).join('\n')}\n`
      + `    console excused by ${RECORDER_EXCUSE.rule}: ${excused[RECORDER_EXCUSE.rule] ?? 0} — ${RECORDER_EXCUSE.why}\n${summary}\n`);

    // Non-vacuity: every planned visit measured text in the page's own content. A visit that threw, or drew only the
    // frame, is not measured — and is also a finding below; soft, so the grouped report still prints beside it.
    expect.soft(measured, 'visits whose own content was measured, of those planned').toBe(mine.urls.length * WIDTHS.length);
    expect(findings.length === 0 ? 'no breaks' : summary, `${role.name}: breaks, grouped by kind, then element, then page`).toBe('no breaks');
  });
}

/**
 * THE CARD GRIDS FIXED ON 19 DECEMBER, ON A NARROW PHONE. Each asked for a column of at least 280-320px, and the
 * fix lets the column shrink to the grid where the grid is narrower (`minmax(min(<floor>, 100%), 1fr)`). The walk
 * cannot tell the fix from the old CSS: at 390 a card that keeps its floor mostly eats into the page's own padding,
 * ending before the window's edge, so neither cutOffAtRight nor the frame's clip is involved; his Fashion Law cards
 * are drawn only once their tab is opened (FashionLawApp draws a tab when first visited), which the walk never does;
 * and the billing lists draw only with something kept in them (the seed keeps a paper bill and a bank statement).
 * So this opens each one at 360, where every grid is narrower than its floor (the frame leaves 304px, before the
 * page's padding), and fails if a card runs past its own grid, or past the window.
 */
const GRIDS_AT_360: readonly { page: string; tab?: string; grid: string; item: string }[] = [
  { page: '/payments', grid: '.pay__two', item: '.pay__col' },
  { page: '/designer/billing/upload', grid: '.bpv__list', item: '[data-testid="paper-bill"]' },
  { page: '/designer/billing/statements', grid: '.bpv__list', item: '[data-testid="statement"]' },
  { page: '/fashion-law', tab: 'gloss', grid: '.fl-gls', item: '[data-testid="fl-term"]' },
  { page: '/fashion-law', tab: 'protect', grid: '.fl-cmp', item: '[data-testid="fl-right"]' },
];

test('the card grids fixed on 19 December fit a 360-wide phone, with their tabs opened', async ({ browser }) => {
  if (big === null) throw new Error('the big-data seed did not run (see beforeAll)');
  const designer = ROLES.find((r) => r.name === 'designer');
  if (designer === undefined) throw new Error('no role named "designer" in no-break-plan.ts ROLES');
  const context = await contextFor(browser, designer, big);
  try {
    for (const g of GRIDS_AT_360) {
      const where = `${g.grid} on ${g.page}${g.tab === undefined ? '' : ` (${g.tab} tab)`}`;
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: 360, height: 780 });
        await page.goto(g.page, { waitUntil: 'domcontentloaded' });
        await settle(page);
        if (g.tab !== undefined) await page.getByTestId(`fl-tabbtn-${g.tab}`).click();
        const grid = page.locator(`${g.grid}:visible`);
        await expect(grid, `${where}: the grid`).toHaveCount(1);
        // Non-vacuity before the measure: a grid with no cards has none to be too wide.
        await expect.poll(() => grid.locator(g.item).count(), { message: `${where} drew no cards` }).toBeGreaterThan(0);
        const past = await grid.evaluate((el, item) => {
          const right = el.getBoundingClientRect().right;
          return Array.from(el.querySelectorAll(item)).map((c) => c.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.right > right + 1).map((r) => Math.round(r.right - right));
        }, g.item);
        expect.soft(past, `${where}: cards past their own grid at 360 (px past it)`).toEqual([]);
        expect.soft(await cutOffAtRight(page, g.grid), `${where}: anything past the window at 360`).toEqual([]);
      } finally {
        await page.close();
      }
    }
  } finally {
    await context.close();
  }
});
