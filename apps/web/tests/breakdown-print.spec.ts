/**
 * WHAT THE PRINTED BREAKDOWN MUST NEVER SAY.
 *
 * ── WHY THESE ARE TESTS AND NOT A DESIGN NOTE ──
 *
 * Two obligations were written down long before this document existed, and both
 * were unenforceable until now because nothing exported either fact:
 *
 *   `docs/specified-vs-chosen.md` — a colour the DESIGNER picked must never
 *   read as the writer's word. Everywhere, including on paper.
 *
 *   `docs/story-day.md` §8(c) — the heading-time fraction goes wherever a story
 *   day appears. That document flags its own claim as VACUOUSLY TRUE, satisfied
 *   only because no export carried a story day, and says in as many words:
 *   "the day it becomes possible to violate that, it must be a test, not a
 *   sentence in this document." This is that day and this is that test.
 *
 * ── AND WHY IT SEEDS A CHOSEN GARMENT WITH NO SPECIFIED WORD ──
 *
 * `overcoat` carries no attribute word, so `specifiedAttributes` returns
 * nothing for it and the ONLY way `oxblood` can appear beside it is as a
 * choice. If the renderer ever conflated the two channels, the word would show
 * up marked `(script)` against a garment whose text does not contain it — which
 * is precisely the laundering the specified/chosen split exists to prevent.
 *
 * `cotton shirt` is the mirror: a script-stated material with no choice
 * recorded. Having both is what makes the assertions non-vacuous — an empty
 * channel would satisfy "no chosen word appears as script" by having no chosen
 * words at all, which is the unfalsifiable shape this repo keeps finding.
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { at, OWNER_URL, expectBreakdown, fixturePath, seedLooks, seedOrg, useSession, } from './fixtures';

/**
 * TWO GARMENTS, DELIBERATELY DISJOINT, AND ON DIFFERENT AGGREGATION KEYS.
 *
 * `overcoat` and `cotton shirt` aggregate to `overcoat` and `shirt`, so a
 * choice recorded against one cannot land on the other. Seeding both on the
 * same key would make a passing run prove nothing about which garment the mark
 * belonged to.
 */
const ITEMS = [
  { item: 'overcoat', layer: 'outer', worn: true },
  { item: 'cotton shirt', layer: 'base', worn: true },
];

/** The colour a designer picked. NOT a word in any item text above. */
const CHOSEN_WORD = 'oxblood';
/** The material the script stated, inside `cotton shirt`. */
const SPECIFIED_WORD = 'cotton';

async function seedChoice(orgId: string, scriptId: string): Promise<number> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    /*
     * Every costume gets the choice, because `seedLooks` writes the same items
     * to every derived span and the print sheet renders whichever the fixture
     * produced. Keyed on `overcoat` — the aggregation key, which is how the
     * product itself joins a choice to a garment.
     */
    /*
     * SEEDED AGAINST THE CHANGE, not the span (migration 0064).
     *
     * `garment_choices` is keyed on where the costume change BEGINS —
     * `c:<CHARACTER>:<first scene's derived key>` — so the anchor is built the
     * same way the migration's backfill built it, from the look's own
     * `scene_keys[1]`. Seeding on the span hash inserts a column that no longer
     * exists, which is how five tests in this file went red in CI.
     */
    const rows = await sql<{ change_key: string }[]>`
      select distinct 'c:' || "character" || ':' || scene_keys[1] as change_key
        from costume_looks
       where script_id = ${scriptId}::uuid and is_current
         and scene_keys[1] is not null`;
    for (const r of rows) {
      await sql`
        insert into garment_choices (
          org_id, script_id, change_key, aggregation_key, chosen, chosen_source, state
        ) values (
          ${orgId}::uuid, ${scriptId}::uuid, ${r.change_key}, 'overcoat',
          ${sql.json([{ kind: 'colour', word: CHOSEN_WORD }])}, 'user_edited', 'chosen'
        )`;
    }
    return rows.length;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openSheet(page: Page, context: Parameters<typeof useSession>[0]): Promise<void> {
  const org = await seedOrg('breakdown-print');
  await useSession(context, org);
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  const { scriptId, count } = await seedLooks(page, org.orgId, ITEMS);
  expect(count, 'no costumes derived — the sheet would have nothing to print').toBeGreaterThan(0);
  const choices = await seedChoice(org.orgId, scriptId);
  expect(choices, 'no garment choices seeded — the chosen channel would be empty').toBeGreaterThan(0);

  await page.goto(at('/breakdown/print'));
  /*
   * AN AUTO-RETRYING WAIT, not a one-shot read. Everything below counts
   * elements, and a count taken before the server component's data arrives is
   * zero — which would satisfy every "no chosen word appears as script"
   * assertion by having looked at nothing.
   */
  await expect(page.getByTestId('bd-table')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('bd-row').first()).toBeVisible({ timeout: 30_000 });
}

test.describe('the printed master breakdown', () => {
  test('a chosen garment never prints as specified', async ({ page, context }) => {
    await openSheet(page, context);

    /*
     * NON-VACUITY FIRST, both channels. Asserting "no chosen word is marked
     * script" against a page with no chosen words is a true sentence about
     * nothing, and it would pass for ever after somebody broke the join.
     */
    const chosen = page.locator('[data-testid="bd-attr-chosen"]');
    const script = page.locator('[data-testid="bd-attr-script"]');
    await expect(chosen.first(), 'no chosen attribute rendered — the test proves nothing')
      .toBeVisible();
    await expect(script.first(), 'no script attribute rendered — the test proves nothing')
      .toBeVisible();

    // THE ASSERTION. Every element carrying the designer's word says `chosen`,
    // and no element carrying it says `script`.
    const scriptMarked = page.locator(
      `[data-testid="bd-attr-script"]:has-text("${CHOSEN_WORD}")`,
    );
    await expect(
      scriptMarked,
      `"${CHOSEN_WORD}" was picked by a designer and appears in no item text; `
      + 'printing it as the script\'s word attributes a decision to the writer',
    ).toHaveCount(0);

    // And the mirror, so a renderer that marked EVERYTHING `chosen` fails too.
    const chosenMarked = page.locator(
      `[data-testid="bd-attr-chosen"]:has-text("${SPECIFIED_WORD}")`,
    );
    await expect(
      chosenMarked,
      `"${SPECIFIED_WORD}" is in the item text, so it is the script's word, not a decision`,
    ).toHaveCount(0);

    /*
     * THE WORD, NOT ONLY THE TYPEFACE. Weight and slant do not survive a
     * photocopier and this document is made to be photocopied, so the source is
     * spelled out in the cell and that is what is asserted.
     */
    await expect(chosen.first()).toContainText('(chosen)');
    await expect(script.first()).toContainText('(script)');
  });

  test('a story day never prints without its provenance or the heading fraction', async ({
    page, context,
  }) => {
    await openSheet(page, context);

    // docs/story-day.md §8(c). The fraction is a header fact, and the whole
    // point is that it sits beside the day count rather than somewhere else.
    const fraction = page.getByTestId('bd-heading-fraction');
    await expect(fraction).toBeVisible();
    await expect(fraction).toHaveText(/\d+ of \d+ headings printed a time/);

    /*
     * THE HEADER IS TIED TO THE ROWS IT SUMMARISES.
     *
     * The sheet renders a time cell exactly where a heading printed one, so
     * the count of those cells IS the printed figure. Asserting they agree
     * is what stops the summary and the detail drifting — and they had:
     * the header showed the RESOLVED count under a label promising the
     * printed one, which is 6 against 18 on one real script and 83 against
     * 83 on the other. The second is why it survived review.
     *
     * A count, not a text match: no span of script text identifies anything,
     * and a count catches the summary moving away from its own rows.
     */
    const shown = await fraction.innerText();
    const printed = Number.parseInt(shown.replace(/^[^\d]*/, ''), 10);
    expect(Number.isNaN(printed), `could not read a number from "${shown}"`).toBe(false);
    await expect(
      page.getByTestId('bd-time'),
      'the header fraction disagrees with the number of rows that show a time',
    ).toHaveCount(printed);
    expect(printed, 'no heading printed a time — the tie is untested').toBeGreaterThan(0);

    /*
     * §8(b): NEVER A BARE DAY NUMBER. Counted rather than sampled — one row
     * rendering a provenance proves nothing about the other eighty-three, and
     * a count is the honest form of "every day carries one".
     */
    const days = page.getByTestId('bd-day');
    const provenance = page.getByTestId('bd-day-provenance');
    const dayCount = await days.count();
    expect(dayCount, 'no story day rendered — the obligation is untested').toBeGreaterThan(0);
    await expect(
      provenance,
      'a day printed without a provenance is the founding failure handed to a crew on paper',
    ).toHaveCount(dayCount);

    /*
     * ASSUMED AND OBSERVED MUST BE DISTINGUISHABLE BY SOMEBODY HOLDING THE
     * PAPER. The attribute is for this test; the WORD is what the reader has,
     * so the word is what is checked.
     */
    for (const value of ['observed', 'assumed', 'set by a person']) {
      const marked = page.locator(`[data-testid="bd-day-provenance"]:has-text("${value}")`);
      const n = await marked.count();
      if (n === 0) continue;
      await expect(marked.first()).toBeVisible();
    }
    const distinct = new Set(
      await provenance.evaluateAll((els) => els.map((e) => e.textContent?.trim() ?? '')),
    );
    expect(
      [...distinct].every((t) => t !== ''),
      'a provenance cell rendered empty, which reads as a day nobody decided',
    ).toBe(true);
  });

  test('a cross-reference to another row says whose number it is', async ({ page, context }) => {
    await openSheet(page, context);

    /*
     * The fixture is a SPEC SCRIPT — pdf-standard.pdf prints no scene numbers —
     * so every reference the sheet makes to another row is OUR count. The Scene
     * cell already says `(position)`; this said "continues from scene 12" with
     * nothing beside it, which is worse than both being unmarked: a reader who
     * has learned to trust the mark reads its absence as "this one is real".
     */
    const continues = page.getByTestId('bd-continues');
    const n = await continues.count();
    expect(n, 'no continuation row — the marker is untested').toBeGreaterThan(0);
    await expect(
      page.getByTestId('bd-continues-position'),
      'a cross-reference printed our own count as though it were the production\'s',
    ).toHaveCount(n);
  });

  test('states what it does not carry, rather than printing blanks', async ({ page, context }) => {
    await openSheet(page, context);

    /*
     * THE GAPS ARE AN OUTPUT OF THE MEASUREMENT, not a footnote. A reader who
     * discovers a gap by noticing an empty column has already half-believed it
     * was an answer.
     */
    const caveats = page.getByTestId('bd-caveats');
    await expect(caveats).toBeVisible();
    const text = await caveats.innerText();
    for (const gap of [/actor names/i, /extras count/i, /character cues/i, /costume numbers/i]) {
      expect(text, `the sheet must name this gap: ${gap}`).toMatch(gap);
    }

    // AND THE COLUMNS THAT WOULD LIE ARE ABSENT. `background_count` is filled
    // on 97-99% of scenes and every value is 0; a column of zeros asserts the
    // production has no background artists.
    const headers = await page.locator('[data-testid="bd-table"] thead th')
      .evaluateAll((els) => els.map((e) => e.textContent?.trim().toLowerCase() ?? ''));
    expect(headers.length, 'no header row read').toBeGreaterThan(0);
    expect(headers, 'an Extras column would print a constant zero as a fact')
      .not.toContain('extras');
  });

  /**
   * THE PER-CHARACTER SHEET IS A VIEW OF THE SAME PAYLOAD, and the obligations
   * do not weaken because the document is smaller. A binder holds both sheets
   * side by side, so a garment described two ways across them is worse than a
   * garment described badly once.
   */
  test('the per-character plot carries the same provenance and the same fraction', async ({
    page, context,
  }) => {
    await openSheet(page, context);

    await page.goto(at('/breakdown/print/character'));
    const index = page.getByTestId('bd-character-index');
    await expect(index).toBeVisible({ timeout: 30_000 });
    const links = index.locator('a');
    const n = await links.count();
    expect(n, 'no character listed — nothing to print a plot for').toBeGreaterThan(0);

    /*
     * FOLLOWED BY CLICKING, not by constructing the URL. The index existing and
     * the index working are different claims, and only one of them is what a
     * person does.
     */
    await links.first().click();
    await expect(page.getByTestId('bd-plot-table')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('bd-character-name')).not.toBeEmpty();

    // §8(c) again. A smaller sheet is not an exempt sheet.
    await expect(page.getByTestId('bd-heading-fraction'))
      .toHaveText(/\d+ of \d+ headings printed a time/);

    // Same non-vacuity, same assertion as the master sheet.
    const chosen = page.locator('[data-testid="bd-attr-chosen"]');
    await expect(chosen.first(), 'no chosen attribute — the assertion proves nothing')
      .toBeVisible();
    await expect(
      page.locator(`[data-testid="bd-attr-script"]:has-text("${CHOSEN_WORD}")`),
      'the per-character sheet laundered a designer\'s decision into the script',
    ).toHaveCount(0);

    /*
     * CHANGES ARE IN ORDER. Asserted on the rendered ordinals rather than on
     * row position — the rows ARE the order, so reading position to check
     * order would be checking the list against itself.
     */
    const ordinals = await page.locator('[data-testid="bd-plot-row"] th').evaluateAll(
      (els) => els.map((e) => Number.parseInt(e.textContent?.trim() ?? '', 10)),
    );
    expect(ordinals.length, 'no costume changes rendered').toBeGreaterThan(0);
    expect(
      ordinals.every((v, i) => i === 0 || v >= (ordinals[i - 1] ?? 0)),
      `costume changes out of order: ${ordinals.join(', ')}`,
    ).toBe(true);
  });
});
