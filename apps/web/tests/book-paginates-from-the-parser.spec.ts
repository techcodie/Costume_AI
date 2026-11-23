/**
 * THE BOOK'S PAGES ARE THE PARSER'S PAGES.
 *
 * ── WHAT A WEAKER TEST WOULD MISS ──
 *
 * "Two columns appeared" passes over a book that paginates wrongly, and
 * paginating wrongly is the entire failure this feature can have. A rendering
 * that let CSS overflow decide its breaks would look completely correct — two
 * pages, screenplay margins, numbers in the corners — and its page 3 would not
 * be the script's page 3. Nobody spots that by looking; they spot it when a
 * costume director says "page 41" and means a different page than the tool.
 *
 * So this asserts the thing that would differ: EVERY line the book renders is
 * on the page the PARSER put it on, and the break between two pages falls
 * between the same two lines in the DOM as in the parsed data.
 *
 * ── THE GROUND TRUTH IS FETCHED, NOT SCRAPED ──
 *
 * The expected pagination comes from the API — `bodyElements[].page`, which is
 * what the parser computed while reading the PDF — and the actual pagination is
 * read from the rendered DOM. Two independent reads of the same claim. Deriving
 * the expectation from the DOM would make this a test that the DOM equals
 * itself.
 *
 * ── AND IT REFUSES TO PASS VACUOUSLY ──
 *
 * A span of one page has no boundary to check, so the boundary assertion would
 * be silently absent rather than failing. The test searches for a span that
 * crosses a page and fails loudly if it finds none — a green here must mean a
 * break was actually examined.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

/** The fixture, chosen because it is four pages: a span can cross a break. */
const FIXTURE = 'pdf-standard.pdf';

/** Rates, because the costume table — and so the detail — only exists priced. */
async function setRates(orgId: string, projectId: string, userId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** One rendered block: a scene's lines on one page. */
interface RenderedBlock { page: number; sceneId: string; lines: string[] }

/**
 * Every block the book is currently showing, across both resting leaves.
 *
 * Scoped to `.book__leaf` so the TURNING leaf's faces — which are copies, mid
 * animation — cannot be counted twice.
 */
async function visibleBlocks(page: import('@playwright/test').Page): Promise<RenderedBlock[]> {
  return page.evaluate(() => {
    const out: { page: number; sceneId: string; lines: string[] }[] = [];
    for (const leaf of document.querySelectorAll('.book__leaf')) {
      for (const face of leaf.querySelectorAll('[data-testid="book-face"]')) {
        const n = Number(face.getAttribute('data-page'));
        for (const block of face.querySelectorAll('[data-testid="book-block"]')) {
          const lines = [...(block.querySelector('[data-testid="book-lines"]')?.children ?? [])]
            .map((el) => el.textContent ?? '');
          out.push({ page: n, sceneId: block.getAttribute('data-scene') ?? '', lines });
        }
      }
    }
    return out;
  });
}

/**
 * How many pixels taller than its leaf each visible page renders.
 *
 * The column scrolls rather than clipping, so an over-tall page loses nothing
 * — which is exactly why this needs measuring rather than looking at. Silent
 * scroll is indistinguishable from a page that fits.
 */
async function pageOverflow(page: import('@playwright/test').Page): Promise<[number, number][]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.book__leaf [data-testid="book-face"]')].map((face) => {
      const col = face.querySelector('.book__column');
      const n = Number(face.getAttribute('data-page'));
      if (col === null) return [n, 0] as [number, number];
      return [n, col.scrollHeight - col.clientHeight] as [number, number];
    }));
}

test.describe('the book paginates from the parser', () => {
  test('every line falls on the page the parser assigned it', async ({ page, context }) => {
    const org = await seedOrg('book-pagination');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
    await expectBreakdown(page);

    /*
     * THE PARSER'S ANSWER. Found by FILENAME, never by taking the first script
     * off a list ordered by time — the org is fresh so there is exactly one,
     * and matching on the name is what keeps that true when there is not.
     */
    const parsed = await page.evaluate(async (filename: string) => {
      const list = await (await fetch('/api/drafts')).json() as {
        scripts: { id: string; filename: string | null; pageCount: number | null }[];
      };
      const script = list.scripts.find((s) => s.filename === filename);
      if (script === undefined) return null;
      const body = await (await fetch(`/api/scripts/${script.id}/scenes?limit=500`)).json() as {
        scenes: { id: string; bodyElements: { text: string; page?: number }[] }[];
      };
      return { pageCount: script.pageCount, scenes: body.scenes };
    }, FIXTURE);

    expect(parsed, `no script named ${FIXTURE} — nothing below is a test`).not.toBeNull();
    if (parsed === null) return;

    /*
     * PRECONDITION, ASSERTED RATHER THAN ASSUMED. The book refuses to lay out
     * a script whose lines carry no page number, and would render its honest
     * empty state instead — which would make every assertion below vacuous.
     */
    const withoutPage = parsed.scenes
      .flatMap((s) => s.bodyElements)
      .filter((e) => typeof e.page !== 'number').length;
    expect(withoutPage, 'lines with no parser page — re-parse before reading this result')
      .toBe(0);

    const byScene = new Map(parsed.scenes.map((s) => [s.id, s.bodyElements]));

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    const rows = page.getByTestId('budget-open');
    const rowCount = await rows.count();
    expect(rowCount, 'no costumes derived — nothing below is a test').toBeGreaterThan(0);

    /*
     * Walk the rows until one opens a span of more than one page. This is a
     * SEARCH, not a positional claim: which costume it lands on does not
     * matter, because every assertion below is keyed on the scene ids the book
     * itself reports.
     */
    let boundariesChecked = 0;
    let pagesChecked = 0;
    let spansExamined = 0;

    for (let i = 0; i < rowCount; i += 1) {
      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').nth(i).click();
      await expect(page.getByTestId('costume-detail')).toBeVisible();

      /*
       * WAIT BEFORE DECIDING A COSTUME HAS NO BOOK.
       *
       * This was `if (await book.count() === 0) continue;`. `count()` reads the
       * DOM ONCE and does not retry, and the book renders after the costume
       * detail's own fetch resolves — so a slow fetch made this skip a costume
       * that DOES have a book. When it skipped every costume, `spansExamined`
       * stayed 0 and the non-vacuity guard at the end fired:
       *
       *     Error: no costume rendered a book — this test proved nothing
       *     Expected: > 0   Received: 0
       *
       * The same shape as `characters.spec.ts:262`, and harder to see because
       * the one-shot read is inside an `if` deciding control flow rather than
       * in front of an assertion. A scan for "reads not preceded by a
       * visibility check" walks straight past it.
       *
       * Same remedy as `openACostume` in `fixtures.ts`, which carries this scar
       * already: wait on a retrying assertion, and treat the timeout — not a
       * single empty read — as "genuinely no book here".
       */
      const book = page.getByTestId('book');
      try {
        await expect(book).toBeVisible({ timeout: 5_000 });
      } catch {
        continue;
      }
      await expect(page.getByTestId('book-stage')).toBeVisible({ timeout: 15_000 });
      spansExamined += 1;

      /*
       * Page through the whole book, collecting what each leaf shows. Reading
       * only the open spread would leave later pages — where a drift
       * accumulates — unchecked.
       */
      /*
       * REWIND FIRST. The book opens where the span starts, which is not
       * necessarily page one — so walking forward from wherever it landed
       * silently skips every page before it. That is a coverage hole that
       * reads as a pass: measured, it dropped this walk from 4 pages to 3.
       */
      for (let guard = 0; guard < 400; guard += 1) {
        const back = page.getByTestId('book-prev');
        if (await back.isDisabled()) break;
        await back.click();
        await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
      }

      const seen = new Map<number, RenderedBlock[]>();
      const overflowByPage = new Map<number, number>();
      for (;;) {
        for (const block of await visibleBlocks(page)) {
          const at = seen.get(block.page) ?? [];
          at.push(block);
          seen.set(block.page, at);
        }
        // How much taller than its leaf each visible page renders. Zero is the
        // only acceptable answer; see the assertion below.
        for (const [n, over] of await pageOverflow(page)) overflowByPage.set(n, over);
        const next = page.getByTestId('book-next');
        if (await next.isDisabled()) break;
        await next.click();
        // The leaf takes 620ms; wait for it to be gone rather than for a clock.
        await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
      }

      /*
       * ── THE ASSERTION ──
       * Rebuild the expected pagination from the PARSER for exactly the scenes
       * the book showed, and require the DOM to match line for line.
       */
      const sceneIds = [...new Set([...seen.values()].flat().map((b) => b.sceneId))];
      const expected = new Map<number, Map<string, string[]>>();
      for (const id of sceneIds) {
        for (const element of byScene.get(id) ?? []) {
          const n = element.page;
          if (typeof n !== 'number') continue;
          const forPage = expected.get(n) ?? new Map<string, string[]>();
          forPage.set(id, [...(forPage.get(id) ?? []), element.text]);
          expected.set(n, forPage);
        }
      }

      for (const [n, blocks] of seen) {
        pagesChecked += 1;
        /*
         * ── A PAGE MUST FIT ON ITS LEAF ──
         *
         * The parser decided these lines fit on one printed page, so a leaf
         * that has to scroll means the RENDERING is taller than the page it
         * claims to be — leading, not pagination, but it makes the book stop
         * being a book.
         *
         * It happened: the parser emits one element per printed line, and
         * giving every element a leading blank line doubled the page. Page 26
         * of a 124-page script rendered 64 visual lines into a 54-line page
         * and scrolled. Nothing was lost — the column scrolls rather than
         * clipping — but a page you have to scroll is not a page.
         */
        const fits = overflowByPage.get(n);
        if (fits !== undefined) {
          expect(
            fits,
            `page ${n} is ${fits}px taller than its leaf, so it scrolls. The `
            + 'parser fitted these lines on one page; the rendering does not. '
            + 'See the blank-line rule on .book__action in globals.css.',
          ).toBe(0);
        }
        for (const block of blocks) {
          expect(
            block.lines,
            `page ${n}: the book renders lines for scene ${block.sceneId} that the `
            + 'parser did not put on this page. Pagination has stopped coming from '
            + 'the parser — see lib/paginate.ts.',
          ).toEqual(expected.get(n)?.get(block.sceneId) ?? []);
        }
      }

      /*
       * ── AND THE BREAK ITSELF, NAMED ──
       * For each consecutive pair of pages the parser produced, the last line
       * before the break and the first line after it must land on either side
       * in the DOM. This is the assertion that fails on a book laid out by
       * overflow: it would put the break a line or two off, and everything
       * either side would still look like script.
       */
      const pages = [...expected.keys()].sort((a, b) => a - b);
      for (let p = 0; p + 1 < pages.length; p += 1) {
        const before = pages[p] as number;
        const after = pages[p + 1] as number;
        const lastBefore = [...(expected.get(before)?.values() ?? [])].flat().at(-1);
        const firstAfter = [...(expected.get(after)?.values() ?? [])].flat()[0];
        if (lastBefore === undefined || firstAfter === undefined) continue;

        const renderedBefore = (seen.get(before) ?? []).flatMap((b) => b.lines);
        const renderedAfter = (seen.get(after) ?? []).flatMap((b) => b.lines);

        expect(
          renderedBefore.at(-1),
          `the parser ends page ${before} with this line; the book does not. `
          + 'The break is in the wrong place.',
        ).toBe(lastBefore);
        expect(
          renderedAfter[0],
          `the parser starts page ${after} with this line; the book does not. `
          + 'The break is in the wrong place.',
        ).toBe(firstAfter);
        /*
         * HOW MANY lines are on each side, not whether a given line appears.
         * A layout-decided break moves lines ACROSS the boundary, so the counts
         * shift; that is the symptom, and it cannot be faked by the script
         * repeating itself.
         *
         * The obvious version of this check — "page N must not contain the
         * first line of page N+1" — is wrong, and wrong in the way this repo
         * keeps finding: it treats a LINE OF TEXT as an identity. A character
         * cue recurs on both pages perfectly legitimately, so that assertion
         * fails on a correct book.
         */
        expect(
          renderedBefore.length,
          `page ${before} renders a different number of lines than the parser `
          + 'put on it. Lines have moved across the break.',
        ).toBe([...(expected.get(before)?.values() ?? [])].flat().length);
        expect(
          renderedAfter.length,
          `page ${after} renders a different number of lines than the parser `
          + 'put on it. Lines have moved across the break.',
        ).toBe([...(expected.get(after)?.values() ?? [])].flat().length);
        boundariesChecked += 1;
      }

      if (boundariesChecked > 0) break;
    }

    /*
     * NON-VACUITY, both halves. A green with nothing examined is the failure
     * mode this whole file exists to avoid reproducing at the test level.
     */
    expect(spansExamined, 'no costume rendered a book — this test proved nothing')
      .toBeGreaterThan(0);
    expect(pagesChecked, 'no pages were read — this test proved nothing')
      .toBeGreaterThan(0);
    expect(
      boundariesChecked,
      `no span in ${FIXTURE} crossed a page boundary, so the break was never `
      + 'checked. Use a fixture whose spans span pages.',
    ).toBeGreaterThan(0);

    /*
     * WHAT THIS RUN ACTUALLY COVERED, printed rather than implied. "2 passed"
     * says the assertions held; it does not say how many pages they held over,
     * and a run that checked one page reads identically to one that checked
     * twelve.
     */
    console.log(
      `[book] ${spansExamined} span(s) examined, ${pagesChecked} page(s) compared `
      + `against the parser, ${boundariesChecked} page boundary/boundaries checked.`,
    );
  });

  /**
   * TYPE MUST BE THE PAGE'S OWN 12 POINT, AND "THE BOOK RENDERED" DOES NOT SAY THAT.
   *
   * The font size here is arithmetic, not style: 12pt on an 8.5in page is the
   * page width / 51. A two-page spread at a 1280 laptop once put that at
   * 9.35px — measured, and unreadable — and a single page as wide as the
   * window put it at 22px, which the teacher read as "very large" and not as a
   * page. So a page is at most 680px (preview36's e-book page) and the book
   * shows one at that size where two do not fit (23 November 2026).
   *
   * A test that asserted the book appeared would pass at 9px and at 22px,
   * which is the whole reason this asserts the computed pixel size at three
   * real laptop widths instead.
   */
  test('type is the page\'s own 12 point at laptop widths, on one page-sized page', async ({
    page, context,
  }) => {
    const org = await seedOrg('book-single-page');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
    await expectBreakdown(page);
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    await expect(page.getByTestId('book-stage')).toBeVisible({ timeout: 15_000 });

    /**
     * The floor and the ceiling. 11px was measured as the least that reads
     * comfortably and 9.35px was the rejected spread; 16px is 12pt at 96dpi,
     * true size, and the full-width page's 22px the rejected opposite.
     */
    const MIN_PX = 12;
    const MAX_PX = 16;
    const measured: { width: number; fontPx: number; leafPx: number; leaves: string | null }[] = [];

    for (const width of [1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // The leaf count comes from a ResizeObserver, so let it land.
      await expect
        .poll(async () => page.locator('.book__leaf').count(), { timeout: 5_000 })
        .toBeGreaterThan(0);
      await page.waitForTimeout(400);

      const seen = await page.evaluate(() => {
        const col = document.querySelector('.book__leaf .book__column');
        const leaf = document.querySelector('.book__leaf');
        const stage = document.querySelector('[data-testid="book-stage"]');
        return {
          fontPx: col === null ? 0 : Number.parseFloat(getComputedStyle(col).fontSize),
          leafPx: leaf === null ? 0 : leaf.getBoundingClientRect().width,
          leaves: stage === null ? null : stage.getAttribute('data-leaves'),
        };
      });
      measured.push({ width, ...seen });
    }

    for (const m of measured) {
      expect(
        m.leaves,
        `${m.width}px: two full-size pages do not fit at this width — `
        + 'the book must show one. See SPREAD_NEEDS_PX.',
      ).toBe('1');
      expect(m.leafPx, `${m.width}px: a page is ${m.leafPx}px wide; at most 680px`).toBeLessThanOrEqual(680.5);
      expect(
        Math.abs(m.fontPx - m.leafPx / 51),
        `${m.width}px: type ${m.fontPx}px is not 12pt on a ${m.leafPx}px page`,
      ).toBeLessThan(0.1);
      expect(m.fontPx, `${m.width}px: type is ${m.fontPx}px, under the ${MIN_PX}px floor`).toBeGreaterThan(MIN_PX);
      expect(m.fontPx, `${m.width}px: type is ${m.fontPx}px, over true size`).toBeLessThanOrEqual(MAX_PX);
    }

    // Printed, because the assertion above passes anywhere above the floor and
    // the actual sizes are the thing worth knowing.
    console.log(
      `[book] type by viewport: ${measured
        .map((m) => `${m.width}->${m.fontPx.toFixed(2)}px (${m.leaves} leaf)`)
        .join(', ')}`,
    );
  });

  /**
   * A PAGE TURN ASKED FOR IS A PAGE TURN TAKEN.
   *
   * The flip guards against re-entry — two leaves turning at once is
   * incoherent — and it used to guard by DROPPING the click. Anybody paging
   * through a script clicks faster than the 620ms transition, so presses
   * vanished silently: the book just did not go as far as asked, and the only
   * symptom is a reader who thinks they are on a page they are not.
   *
   * This dispatches clicks FASTER than the transition on purpose. A test that
   * clicks at human pace waits out the very window the bug lives in and passes
   * over it, which is exactly what the earlier suite did.
   */
  test('clicks faster than the animation are queued, not dropped', async ({ page, context }) => {
    const org = await seedOrg('book-queue');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
    await expectBreakdown(page);
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    // Narrow, so the book is one page per spread and there are more of them to
    // walk than a two-up view of the same script would give.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    const stage = page.getByTestId('book-stage');
    await expect(stage).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);

    // Rewind, so there is as much book ahead as this fixture allows. The book
    // opens where the span starts, which leaves fewer turns than it looks.
    for (let guard = 0; guard < 400; guard += 1) {
      const back = page.getByTestId('book-prev');
      if (await back.isDisabled()) break;
      await back.click();
      await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
    }

    const start = Number(await stage.getAttribute('data-spread'));
    const maxSpread = Number(await stage.getAttribute('data-max-spread'));
    const clicks = Math.min(3, maxSpread - start);
    expect(
      clicks,
      'this fixture has too few pages to click past one turn — nothing below is a test',
    ).toBeGreaterThan(1);

    /*
     * ── SPACED INSIDE THE TRANSITION, NOT IN ONE TASK ──
     *
     * A tight synchronous loop does NOT reproduce this, and a test using one
     * passes against the broken build — verified by reverting the fix. All the
     * presses land in a single task, React has not re-rendered, so every
     * handler still reads `turning === null` and every click starts a flip.
     *
     * The bug needs presses far enough apart for React to have rendered the
     * turn (so the guard sees it) and closer together than the 620ms
     * transition (so the guard is still up). 150ms is comfortably both, and it
     * is roughly how fast somebody actually clicks through a script.
     */
    await page.evaluate(async (n: number) => {
      const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
      for (let i = 0; i < n; i += 1) {
        const button = document.querySelector('[data-testid="book-next"]');
        if (button !== null) (button as HTMLButtonElement).click();
        await wait(150);
      }
    }, clicks);

    // Every queued turn plays out, so settling takes about clicks x FLIP_MS.
    await expect
      .poll(async () => stage.getAttribute('data-queued'), { timeout: 15_000 })
      .toBe('0');
    await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });

    const landed = Number(await stage.getAttribute('data-spread'));
    expect(
      landed - start,
      `sent ${clicks} clicks faster than the ${'620'}ms transition and the book `
      + `moved ${landed - start}. Clicks during a turn are being dropped rather `
      + 'than queued.',
    ).toBe(clicks);
    console.log(`[book] ${clicks} clicks at 150ms -> advanced ${landed - start} spreads`);

    /*
     * ── AND THE SAME-TASK BURST ──
     *
     * The other timing, and a different defect: presses in one task are all
     * invisible to a state-based guard, so each starts its own animation and
     * several leaves turn at once with racing timers. The re-entry guard reads
     * a ref for this reason. Asserted going backwards so it also covers the
     * reverse direction, which shares none of the same array arithmetic.
     */
    const beforeBurst = Number(await stage.getAttribute('data-spread'));
    await page.evaluate((n: number) => {
      const button = document.querySelector('[data-testid="book-prev"]');
      if (button === null) return;
      for (let i = 0; i < n; i += 1) (button as HTMLButtonElement).click();
    }, clicks);
    await expect
      .poll(async () => stage.getAttribute('data-queued'), { timeout: 15_000 })
      .toBe('0');
    await expect(page.getByTestId('book-turning')).toHaveCount(0, { timeout: 5_000 });
    const afterBurst = Number(await stage.getAttribute('data-spread'));
    expect(
      beforeBurst - afterBurst,
      `sent ${clicks} clicks back in ONE task and the book moved `
      + `${beforeBurst - afterBurst}. Presses React has not rendered yet are `
      + 'not being seen by the re-entry guard.',
    ).toBe(clicks);
    console.log(`[book] ${clicks} clicks in one task -> moved back ${beforeBurst - afterBurst} spreads`);
  });

  test('the spread shows two pages, at screenplay margins', async ({ page, context }) => {
    const org = await seedOrg('book-spread');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    /*
     * WIDE ENOUGH FOR A SPREAD TO BE THE RIGHT ANSWER. Below SPREAD_NEEDS_PX
     * the book correctly shows one page, so at a default viewport this test
     * would be asserting two leaves against a build that is right to render
     * one — a test failing on correct behaviour, which is the shape CLAUDE.md
     * now has a rule about. Two 680px pages need 1360px of book: the costume
     * sheet's book measured 1336px at 1700 and 1556px at 1920 (23 Nov 2026).
     */
    await page.setViewportSize({ width: 1920, height: 1080 });

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
    await expectBreakdown(page);
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    await expect(page.getByTestId('book-stage')).toBeVisible({ timeout: 15_000 });

    /*
     * THE MARGINS ARE MEASURED, NOT EYEBALLED. A character cue sits at 3.7" on
     * an 8.5" page with a 1.5" left margin — 36.667% into a 70.588%-wide
     * column. Those are industry positions; a cue drifting to the middle is a
     * page that has stopped being a screenplay, and it is invisible in a
     * screenshot review.
     */
    /*
     * WHERE THE WORDS LAND, AND HOW WIDE THE BLOCK IS. The column's box spans
     * the page and holds the margins as padding (so the scene numbers and the
     * span marker sit inside it), so its border box is the page, by design.
     * The start is measured on an action line, flush to the 1.5in margin; the
     * width on the text block itself — the column less its padding — because
     * a printed line may run half a character past the margin rather than
     * wrap (Courier's advance is a hair over 0.6em).
     */
    const geometry = await page.evaluate(() => {
      const face = document.querySelector('.book__leaf [data-testid="book-face"]');
      const action = face?.querySelector('.book__action');
      const column = face?.querySelector('.book__column');
      if (face === null || face === undefined || action === null || action === undefined
        || column === null || column === undefined) return null;
      const f = face.getBoundingClientRect();
      const a = action.getBoundingClientRect();
      const c = getComputedStyle(column);
      const block = column.clientWidth - Number.parseFloat(c.paddingLeft) - Number.parseFloat(c.paddingRight);
      const cue = face.querySelector('.book__cue');
      return {
        columnLeftPct: ((a.left - f.left) / f.width) * 100,
        columnWidthPct: (block / f.width) * 100,
        cueLeftPct: cue === null ? null
          : ((cue.getBoundingClientRect().left - a.left) / block) * 100,
      };
    });
    expect(geometry, 'no page face rendered').not.toBeNull();
    if (geometry === null) return;

    // 1.5in of 8.5in, and 6.0in of 8.5in. Half a percent of slack for rounding.
    expect(geometry.columnLeftPct).toBeCloseTo(17.647, 0);
    expect(geometry.columnWidthPct).toBeCloseTo(70.588, 0);
    if (geometry.cueLeftPct !== null) {
      // 3.7in absolute is 2.2in into a 6in column.
      expect(geometry.cueLeftPct).toBeCloseTo(36.667, 0);
    }

    /*
     * ── THE SPAN MARKER IS INSIDE THE CLIP ──
     *
     * It sits in the column's gutter at a negative offset, and the column
     * scrolls — which makes its `overflow-x` compute to `auto` and clips
     * anything to the left of the padding box. That is not a visible failure:
     * the marker simply is not there, and the page looks like a page with no
     * costume on it. It happened once already, so it is asserted rather than
     * looked at.
     */
    const marker = await page.evaluate(() => {
      const blocks = [...document.querySelectorAll('.book__leaf .book__block')];
      const inSpan = blocks.filter((b) => b.getAttribute('data-in-span') === 'true');
      const column = document.querySelector('.book__leaf .book__column');
      if (inSpan.length === 0 || column === null) {
        return { inSpan: inSpan.length, clipped: null as boolean | null };
      }
      const c = column.getBoundingClientRect();
      // Mirrors `.book__block.is-span::before { left: -2.5% }`.
      const clipped = inSpan.some((b) => {
        const r = b.getBoundingClientRect();
        return r.left - r.width * 0.025 < c.left;
      });
      return { inSpan: inSpan.length, clipped };
    });
    expect(
      marker.inSpan,
      'no scene on the open spread is marked as being in this costume\'s span — '
      + 'either the highlight is not wired up, or the book did not open at the span',
    ).toBeGreaterThan(0);
    expect(
      marker.clipped,
      'the span marker sits outside the scrolling column and is being clipped, '
      + 'so it renders invisibly. See the gutter comment on .book__column.',
    ).toBe(false);

    /*
     * ── THE LEAF ACTUALLY TURNS ──
     *
     * The pagination test waits for the turning leaf to be GONE, which is
     * satisfied by a leaf that never appeared. So the animation is asserted
     * here instead: after Next, a leaf exists, is hinged on the spine, and is
     * mid-rotation. Without this the flip could quietly become an instant
     * swap and every other assertion in this file would still pass.
     */
    const before = await page.getByTestId('book-indicator').textContent();
    await page.getByTestId('book-next').click();
    const leaf = page.getByTestId('book-turning');
    await expect(leaf, 'clicking Next did not produce a turning leaf').toHaveCount(1);
    const rotating = await leaf.evaluate((el) => {
      const s = getComputedStyle(el);
      return { origin: s.transformOrigin, transform: s.transform, duration: s.transitionDuration };
    });
    // A matrix3d means it is rotated out of the plane; `none` means it is not.
    expect(rotating.transform, 'the leaf is not rotating').not.toBe('none');
    expect(rotating.duration, 'the leaf has no transition').not.toBe('0s');
    await expect(leaf).toHaveCount(0, { timeout: 5_000 });
    expect(
      await page.getByTestId('book-indicator').textContent(),
      'the spread did not change after the flip',
    ).not.toBe(before);

    // TWO leaves, side by side, filling the width — the spread itself.
    const stage = await page.evaluate(() => {
      const s = document.querySelector('.book__stage');
      const leaves = document.querySelectorAll('.book__leaf');
      if (s === null) return null;
      const r = s.getBoundingClientRect();
      const widths = [...leaves].map((l) => l.getBoundingClientRect().width);
      return { width: r.width, height: r.height, leaves: widths };
    });
    expect(stage, 'no stage rendered').not.toBeNull();
    if (stage === null) return;
    expect(stage.leaves, 'a spread is two pages').toHaveLength(2);
    // Two US Letter pages: (8.5 * 2) / 11.
    expect(stage.width / stage.height).toBeCloseTo(17 / 11, 1);
    for (const w of stage.leaves) {
      expect(w).toBeCloseTo(stage.width / 2, 0);
    }
  });
});
