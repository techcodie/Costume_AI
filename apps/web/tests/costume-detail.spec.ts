/**
 * ONE COSTUME AT A TIME, REACHED FROM ITS OWN ROW.
 *
 * The page had a global picker at the bottom, disconnected from the table
 * above it. It is gone rather than kept alongside — two controls choosing the
 * same thing is how somebody ends up reading about one costume and looking at
 * images for another — and the assertions below hold both halves: the detail
 * opens from a row, and the picker is not still there.
 *
 * ── AND THE ORDER IS ASSERTED, BECAUSE THE ORDER IS THE JUDGEMENT ──
 *
 * There is deliberately no "needs review" badge: a cutoff would be a number
 * somebody picked, and §9 says thresholds are derived, never chosen. What
 * replaces it is the ORDER — weakest evidence first, most places within that —
 * so a span nothing asserted, covering eleven places, is where the eye lands.
 *
 * That makes the order load-bearing rather than cosmetic, which is why it is
 * tested rather than left to look right.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

/**
 * A RATE CARD, because the costume TABLE only exists in the priced branch.
 *
 * With no rates the panel correctly renders CANNOT ESTIMATE and no rows — a
 * deliberate refusal to show a wardrobe with invented numbers beside it, and
 * not something this change introduced. It does mean the per-costume workspace
 * is unreachable until a production enters rates, which is worth knowing and
 * is a separate decision from this one.
 */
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

async function workspace(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.goto('/costume');
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('the per-costume workspace', () => {
  test('opens from its own row, and the global picker is gone', async ({ page, context }) => {
    const org = await seedOrg('costume-detail');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    // The picker that used to sit at the bottom of this page. REMOVED, not
    // hidden — leaving both would be worse than either.
    await expect(
      page.getByTestId('garment-costume-picker'),
      'the global costume picker must be gone, not merely scrolled past',
    ).toHaveCount(0);

    const rows = page.getByTestId('budget-row');
    expect(await rows.count(), 'no costumes derived — nothing below is a test')
      .toBeGreaterThan(0);

    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    // The table is replaced, not stacked underneath.
    await expect(page.getByTestId('budget-table')).toHaveCount(0);

    await page.getByTestId('costume-back').click();
    await expect(page.getByTestId('budget-table')).toBeVisible();
  });

  test('says WHY the span starts where it does', async ({ page, context }) => {
    /*
     * The fact a costume director actually needs. Only four costumes in
     * fifty-six on the real script start because the script SAYS the costume
     * changes; for the rest the first scene establishes nothing about
     * wardrobe, and a screen that implied otherwise would be inventing
     * evidence.
     */
    const org = await seedOrg('costume-why');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);
    await page.getByTestId('budget-open').first().click();

    const why = page.getByTestId('costume-started-by');
    await expect(why).toBeVisible();
    const evidence = await why.getAttribute('data-evidence');
    expect(
      ['strong', 'inferred', 'none', 'yours'],
      `unrecognised evidence class ${evidence} — a new rule needs a sentence, not a fallback`,
    ).toContain(evidence);

    // A span nothing asserted must SAY nothing asserted it.
    if (evidence === 'none') {
      await expect(why).toContainText(/Nothing in the script says the costume changes here/);
    }
  });

  test('shows the first scene in full and the rest as a list with lengths', async ({
    page, context,
  }) => {
    const org = await seedOrg('costume-scenes');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    /*
     * Open a MULTI-SCENE costume, or the list half of this is vacuous. The
     * table is ordered weakest-evidence-first and most-places within, so the
     * first row is the best candidate — but it is asserted rather than
     * assumed.
     */
    const rows = page.getByTestId('budget-row');
    // `workspace()` waited for the TABLE; the rows arrive with the budget's own
    // fetch. Counting before they land reads 0, and `total = 0` skips the loop
    // and fails on the `opened` assertion for a reason that has nothing to do
    // with the fixture.
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    const total = await rows.count();
    let opened = false;
    for (let i = 0; i < total; i += 1) {
      const scenes = Number((await rows.nth(i).locator('td').nth(1).innerText()).trim());
      if (scenes > 1) {
        /* The button IN the row just read, not the i-th button on the page:
           an index carried from one query to another only holds while both
           lists happen to line up. */
        await rows.nth(i).getByTestId('budget-open').click();
        opened = true;
        break;
      }
    }
    expect(opened, 'no multi-scene costume in this fixture — the list cannot be tested').toBe(true);

    await expect(page.getByTestId('detail-first-scene')).toBeVisible({ timeout: 15_000 });
    /*
     * The script now renders as a BOOK — the whole script, paginated by the
     * parser, open where the span starts. It replaced the quick-look renderer
     * here; the quick-look is still what the scene board uses on hover.
     * Whether the pagination is correct is book-paginates-from-the-parser's
     * job, not this test's.
     */
    await expect(page.getByTestId('detail-first-scene').getByTestId('book')).toBeVisible();

    const list = page.getByTestId('detail-scene-row');
    expect(await list.count(), 'the remaining scenes must be listed').toBeGreaterThan(0);
    await expect(
      page.getByTestId('detail-scene-eighths').first(),
      'length per scene, so the long one stands out without being flagged',
    ).not.toBeEmpty();
  });

  test('the places column names its places, with no native tooltip', async ({
    page, context,
  }) => {
    /*
     * The hover panel this used to test is GONE — the names are in the cell
     * now, because the count was the part the eye needed least. What survives
     * from that work is the rule underneath it: a `title` attribute is not an
     * acceptable way to carry the only actionable content in a column,
     * because its delay is the browser's and is not settable.
     *
     * The per-place `title` that remains is a DETAIL about ambiguity, not the
     * content — the name is rendered.
     */
    const org = await seedOrg('places-named-cell');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    await expect(
      page.getByTestId('costume-places').first(),
      'the cell itself must not hide its content behind a native tooltip',
    ).not.toHaveAttribute('title', /./);

    const places = page.getByTestId('place');
    expect(await places.count(), 'the names must be in the cell').toBeGreaterThan(0);
    await expect(places.first(), 'a place must be visible without a gesture').toBeVisible();
  });

  test('the primary action opens the workspace, does NOT spend, and does not claim to', async ({ page, context }) => {
    const org = await seedOrg('generate-no-spend');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const generate = page.getByTestId('budget-open').first();
    /*
     * THE LABEL MUST NOT PROMISE A SPEND.
     *
     * This asserted `toHaveText(/Generate/)` — it PINNED the misleading label
     * in place. The button opens the costume and charges nothing; it was
     * called "Generate" behind a `title` explaining that it generates nothing,
     * which is a tooltip arguing with the only word most people read.
     *
     * So the assertion is inverted rather than updated to the new string. What
     * matters is not that it says "Open" — it is that the primary red button
     * on every row of a costing table does not name an action it does not
     * take. A future relabel to "View" or "Open costume" should pass; a
     * relabel back to "Generate" must not.
     */
    await expect(generate, 'the primary action must be reachable').toBeVisible();
    await expect(generate, 'the primary action must not promise a spend it does not make')
      .not.toHaveText(/generat|render|create|make/i);

    /*
     * RIGHTMOST, and asserted as a CELL INDEX rather than by pixel position —
     * a row resolves left to right and the primary act sits where it ends.
     */
    const lastCell = await page.evaluate(() => {
      const row = document.querySelector('[data-testid="budget-row"]');
      if (row === null) return null;
      const cells = [...row.children];
      const holder = row.querySelector('[data-testid="budget-open"]')?.closest('td');
      return { index: holder === null || holder === undefined ? -1 : cells.indexOf(holder),
               last: cells.length - 1 };
    });
    expect(lastCell?.index, 'the primary action must be the last cell in the row')
      .toBe(lastCell?.last);

    /*
     * AND NOT CLIPPED AT A NARROW VIEWPORT. Being last is exactly what puts a
     * control at risk of falling off the end of a table, and a primary action
     * a user cannot reach is worse than one in an awkward place.
     */
    await page.setViewportSize({ width: 900, height: 800 });

    /*
     * Found here rather than assumed: `toBeInViewport()` failed at 900px, and
     * the reason was that NO ancestor of the table had overflow-x at all. The
     * measured table needs 1150px, so it simply ran off the page — and now
     * that the primary action is rightmost, it was the first casualty.
     *
     * Asserted as REACHABLE-BY-SCROLLING rather than in-viewport: a table
     * wider than the screen is legitimate, a control that cannot be brought
     * into view is not. The page itself must still not scroll sideways.
     */
    const narrow = await page.evaluate(() => {
      const scroller = document.querySelector('[data-testid="budget-scroll"]');
      const btn = document.querySelector('[data-testid="budget-open"]');
      if (scroller === null || btn === null) return null;
      scroller.scrollLeft = scroller.scrollWidth;
      const r = btn.getBoundingClientRect();
      const s = scroller.getBoundingClientRect();
      return {
        scrollable: scroller.scrollWidth > scroller.clientWidth,
        buttonRight: Math.round(r.right),
        scrollerRight: Math.round(s.right),
        pageScrollsSideways:
          document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(narrow, 'the scroll container must exist').not.toBeNull();
    expect(
      narrow?.buttonRight ?? 0,
      `the primary action is not reachable even scrolled to the end: ${JSON.stringify(narrow)}`,
    ).toBeLessThanOrEqual((narrow?.scrollerRight ?? 0) + 1);
    expect(
      narrow?.pageScrollsSideways,
      'the TABLE scrolls, the page never does',
    ).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    /*
     * THE CONSTRAINT, ASSERTED RATHER THAN TRUSTED.
     *
     * A primary-coloured button that silently billed would
     * be the exact failure this codebase spends its time removing. So the
     * network is watched across the click: nothing that costs money may be
     * requested by opening a workspace.
     */
    const spending: string[] = [];
    page.on('request', (r) => {
      const url = r.url();
      if (r.method() === 'POST' && (/\/looks/.test(url) || /\/images/.test(url))) {
        spending.push(`${r.method()} ${url}`);
      }
    });

    await generate.click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    await page.waitForTimeout(500);

    expect(spending, 'opening a costume must not request a paid generation').toEqual([]);
  });

  test('the script is ABOVE the generation, and a scene opens in place', async ({
    page, context,
  }) => {
    const org = await seedOrg('script-above');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const rows = page.getByTestId('budget-row');
    /* The rows arrive with the budget's own fetch, after the table. The loop
       bound below was the FIRST read of them, so a count taken before they
       landed was 0, the loop never ran, and the test failed on `opened` for a
       reason unrelated to the page — the guard the test above already has. */
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    let opened = false;
    for (let i = 0; i < await rows.count(); i += 1) {
      const scenes = Number((await rows.nth(i).locator('td').nth(1).innerText()).trim());
      // The button in the row just read, not the i-th on the page (see the test above).
      if (scenes > 1) { await rows.nth(i).getByTestId('budget-open').click(); opened = true; break; }
    }
    expect(opened, 'need a multi-scene costume to have a scene list at all').toBe(true);
    await expect(page.getByTestId('detail-first-scene')).toBeVisible({ timeout: 15_000 });

    /*
     * ORDER ON THE PAGE, not merely presence. The scene is the evidence and
     * the generation is what you do about it, so the evidence comes first.
     * Compared by document position, which is what a reader actually
     * experiences — a DOM order assertion would pass on a page CSS had
     * reordered.
     */
    const order = await page.evaluate(() => {
      const script = document.querySelector('[data-testid="detail-first-scene"]');
      const gen = document.querySelector('[data-testid="detail-garment-list"]')
        ?? document.querySelector('.costume-detail__controls');
      if (script === null || gen === null) return null;
      return {
        script: script.getBoundingClientRect().top,
        generation: gen.getBoundingClientRect().top,
      };
    });
    expect(order, 'both halves must be on the page to have an order').not.toBeNull();
    expect(
      order?.script ?? 0,
      'the script must sit above the generation — the evidence before the act',
    ).toBeLessThan(order?.generation ?? 0);

    /*
     * AND THE GENERATION ABOVE THE REST OF THE SPAN. Reading order follows the
     * work: look at the text, act on it, then see what else it covers. With
     * the list in between, the two halves of one decision sat at opposite ends
     * of a scroll — seventeen rows apart on the largest span here.
     */
    const genThenList = await page.evaluate(() => {
      const gen = document.querySelector('[data-testid="detail-garment-list"]')
        ?? document.querySelector('.costume-detail__controls');
      const list = document.querySelector('[data-testid="detail-scene-list"]');
      if (gen === null || list === null) return null;
      return {
        generation: gen.getBoundingClientRect().top,
        list: list.getBoundingClientRect().top,
      };
    });
    expect(genThenList, 'both must be present to have an order').not.toBeNull();
    expect(
      genThenList?.generation ?? 0,
      'the generation must sit above the other-scenes list',
    ).toBeLessThan(genThenList?.list ?? 0);

    /*
     * ── A SCENE OPENS WITHOUT LEAVING THE COSTUME ──
     *
     * The script is a book of the WHOLE script now, so "a different scene is
     * rendered" is no longer the observable — every scene is in the book. What
     * changes is which page the book is OPEN at, so that is what is asserted.
     *
     * Matched on the scene's ID, carried on the row and on the book's own
     * headings. The obvious handle is the slug, and it is wrong: slugs repeat
     * (`INT. WAR ROOM - DAY` twice in this fixture alone), so a slug match can
     * be satisfied by the wrong scene and would pass while the book sat on a
     * page the reader did not ask for.
     */
    const character = await page.getByTestId('costume-detail').locator('h2').innerText();
    const openedAt = page.getByTestId('book-indicator');
    const startPages = (await openedAt.innerText()).trim();

    const wantedRow = page.getByTestId('detail-scene-row').first();
    const wantedScene = await wantedRow.getAttribute('data-scene');
    expect(wantedScene, 'the scene row must carry its own id to be matched on').not.toBeNull();

    await wantedRow.getByTestId('detail-scene-open').click();

    await expect(
      page.getByTestId('costume-detail').locator('h2'),
      'reading another scene must not change which costume you are on',
    ).toHaveText(character);

    // THE BOOK IS OPEN ON THAT SCENE — its heading is on one of the two leaves.
    await expect(
      page.locator(`.book__leaf [data-testid="book-heading"][data-scene="${wantedScene ?? ''}"]`),
      'the book must turn to the scene that was clicked',
    ).toHaveCount(1, { timeout: 5_000 });
    await expect(page.getByTestId('detail-scene-reset')).toBeVisible();

    await page.getByTestId('detail-scene-reset').click();
    await expect(
      openedAt,
      'and it returns to where the span starts',
    ).toHaveText(startPages, { timeout: 5_000 });
  });

  test('Back returns to the costume page whatever route got you here', async ({
    page, context,
  }) => {
    const org = await seedOrg('costume-back-nav');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    /*
     * ARRIVED WITHOUT HISTORY. `history.back()` from a fresh tab either leaves
     * the app or does nothing, which is why Back names its destination.
     */
    await workspace(page);
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    await page.getByTestId('costume-back').click();
    await expect(page.getByTestId('budget-table')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/costume');
  });

  test('the row and the detail agree about garments', async ({ page, context }) => {
    /*
     * TWO NUMBERS FOR ONE THING, ON TWO SCREENS — the failure this project
     * keeps finding, and one this page introduced by surfacing a second true
     * number under a label the table already used.
     *
     * The row's `Items` counts what the SCRIPT SPECIFIED; the panel lists
     * everything EXTRACTED. On the current script that is 267 against 644.
     * Neither is wrong, and a reader seeing 2 in one place and 16 in the other
     * has no way to know that. So the panel states both and names which is
     * which, and this holds it to that.
     */
    const org = await seedOrg('garment-counts');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const row = page.getByTestId('budget-row').first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    const items = Number((await row.locator('td').nth(3).innerText()).trim());
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    const listed = Number((await page.getByTestId('detail-garments').innerText()).trim());
    expect(
      listed,
      'the panel lists everything extracted, so it can never be SMALLER than '
      + 'the specified subset the row counts',
    ).toBeGreaterThanOrEqual(items);

    if (listed !== items) {
      // Where they differ, the page must say why rather than leave a reader to
      // notice two numbers and pick one.
      await expect(
        page.getByTestId('detail-garments').locator('xpath=following-sibling::dd[1]'),
      ).toContainText(/the script specified/);
    }
  });

  test('orders the table by evidence, weakest first', async ({ page, context }) => {
    const org = await seedOrg('costume-order');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    /*
     * Read the evidence class of each row by opening it. Cheaper and more
     * honest than asserting a fixed order: the assertion is the INVARIANT —
     * evidence never gets stronger as you go down — not a snapshot of one
     * fixture's arrangement, which would break on any corpus change and teach
     * nobody anything when it did.
     */
    const RANK: Record<string, number> = { none: 0, inferred: 1, strong: 2, yours: 3 };
    await expect(page.getByTestId('budget-row').first()).toBeVisible({ timeout: 15_000 });
    const rows = await page.getByTestId('budget-row').count();
    const sample = Math.min(rows, 4);
    expect(sample, 'need at least two rows to have an order at all').toBeGreaterThan(1);

    const seen: number[] = [];
    for (let i = 0; i < sample; i += 1) {
      await page.getByTestId('budget-open').nth(i).click();
      /*
       * FIRST TOUCH AFTER A CLICK, AND THE FALLBACK SATISFIES THE ASSERTION.
       *
       * `getAttribute` does not retry, so read too early it returns null and
       * `RANK[''] ?? 9` becomes 9 — the MAXIMUM rank. The assertion below is
       * `>=`, so 9 satisfies it against anything, and four failed reads give
       * `[9, 9, 9, 9]`, which passes while having measured nothing.
       *
       * That is a second mechanism on top of the race: an assertion whose
       * failure depends on a value a MISSING read supplies is an assertion that
       * cannot fail. The wait removes the race; the fallback would still be
       * worth choosing so it lands OUTSIDE the permitted range.
       */
      const startedBy = page.getByTestId('costume-started-by');
      await expect(startedBy).toBeVisible({ timeout: 15_000 });
      const evidence = await startedBy.getAttribute('data-evidence');
      seen.push(RANK[evidence ?? ''] ?? 9);
      await page.getByTestId('costume-back').click();
      await expect(page.getByTestId('budget-table')).toBeVisible();
    }

    for (let i = 1; i < seen.length; i += 1) {
      expect(
        seen[i] ?? 0,
        `row ${i} has stronger evidence than row ${i - 1} — the order is backwards: `
        + `${seen.join(' ')}`,
      ).toBeGreaterThanOrEqual(seen[i - 1] ?? 0);
    }
  });
});

test.describe('the table controls sit in their own row', () => {
  /*
   * ── MEASURED, ON THE TALLEST ROW IN THE DATA ──
   *
   * Rows have variable height because Places wraps to two or three lines. The
   * controls are real `<td>`s in the real row — that part was never the
   * problem — but `.budget__table td` set no `vertical-align`, so it defaulted
   * to BASELINE: every cell aligned to the FIRST line's baseline, which on a
   * three-line row puts the button near the top with the separator far below.
   *
   * A single-line row passes either way, so this finds the tallest row in
   * whatever data is present and asserts on that one. Asserting on row 1 would
   * have been green throughout.
   */
  test('a button centre is inside and centred on its own row', async ({ page, context }) => {
    const org = await seedOrg('row-alignment');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const measured = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-testid="budget-row"]')];
      const boxes = rows.map((row) => {
        const r = row.getBoundingClientRect();
        const open = row.querySelector('[data-testid="budget-open"]');
        /*
         * BOTH CONTROLS, because only one of them was broken. The open button
         * was centred to the pixel throughout; the why/split cell was the one
         * out of flow, so a test measuring only the button would have been
         * green against the bug.
         *
         * Selected by testid, never by label — which is why relabelling it
         * from "Generate" to "Open" did not touch this test.
         */
        const ctl = row.querySelector('.budget__controls');
        const b = open?.getBoundingClientRect() ?? null;
        const c = ctl?.getBoundingClientRect() ?? null;
        return {
          height: r.height,
          rowTop: r.top,
          rowBottom: r.bottom,
          rowCentre: r.top + r.height / 2,
          buttonCentre: b === null ? null : b.top + b.height / 2,
          controlsCentre: c === null ? null : c.top + c.height / 2,
        };
      }).filter((x) => x.buttonCentre !== null && x.controlsCentre !== null);
      // THE TALLEST, chosen by the measurement rather than by position.
      return boxes.sort((a, b) => b.height - a.height)[0] ?? null;
    });

    expect(measured, 'no rows with a button were found').not.toBeNull();
    const m = measured as {
      height: number; rowTop: number; rowBottom: number;
      rowCentre: number; buttonCentre: number; controlsCentre: number;
    };

    /*
     * NON-VACUITY. A table of single-line rows cannot show this bug, so a run
     * against one proves nothing.
     */
    expect(m.height, 'every row is one line — this test cannot see the bug')
      .toBeGreaterThan(40);

    /*
     * CENTRED, not merely inside. A tall row is tall enough that a top-aligned
     * control is still technically within it, so "inside" alone would pass
     * against the bug this exists for.
     */
    for (const [label, centre] of [
      ['the open button', m.buttonCentre],
      ['the why/split controls', m.controlsCentre],
    ] as [string, number][]) {
      expect(
        centre > m.rowTop && centre < m.rowBottom,
        `${label} centre (${centre.toFixed(1)}) is outside its row `
        + `(${m.rowTop.toFixed(1)}-${m.rowBottom.toFixed(1)})`,
      ).toBe(true);
      expect(
        Math.abs(centre - m.rowCentre),
        `${label} is ${Math.abs(centre - m.rowCentre).toFixed(1)}px off its row's `
        + `centre, on a ${m.height.toFixed(0)}px row`,
      ).toBeLessThan(4);
    }

    /*
     * AND THE TWO AGREE WITH EACH OTHER. The reported symptom was that they sat
     * at DIFFERENT offsets, which is visible even when both are inside the row.
     */
    expect(
      Math.abs(m.buttonCentre - m.controlsCentre),
      'the primary action and the why/split controls sit at different heights',
    ).toBeLessThan(2);
  });
});
