/**
 * A CONDITION STATE MUST BE CREATABLE BY A PERSON, NOT ONLY BY `curl`.
 *
 * ── WHAT THIS EXISTS TO CATCH ──
 *
 * The table, the CHECK constraints, the price model, the API routes and the
 * grid's "2 states · 3 items" marker all shipped in one commit, and every one
 * of them was tested. Nothing on any screen could create a row. So the marker
 * was a field that stayed empty forever, the budget line was unreachable, and
 * the whole feature was indistinguishable from a broken one from the only
 * position a user occupies.
 *
 * Unit tests could not see it: each half was correct. The gap was between them,
 * which is what an end-to-end suite is for.
 *
 * ── AND THE VOCABULARY MUST GROW FROM HERE TOO ──
 *
 * `addTerm` had no route and its shape rule forbade spaces, so `blood stage
 * one` — the name the design uses as its canonical example, twice — could not
 * exist. A designer was locked to the seeded words with a comment overhead
 * calling the table open.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import {
  expectBreakdown, fixturePath, openACostume, OWNER_URL, RECORD_ITEMS, seedLooks, seedOrg,
  setPalette, setRates, useSession,
} from './fixtures';

/**
 * The ESTIMATE's per-costume figures, which are not the route's `costumes[]`.
 *
 * `physicalItems` and `stateCount` live on `budget.costumes` — the priced
 * lines — while the top-level array is the record a screen renders. Reading the
 * wrong one returns `undefined`, and `undefined - undefined` is NaN, which no
 * `toBe(0)` would catch as the wrong question.
 */
async function budgetFor(page: import('@playwright/test').Page): Promise<{
  total: number;
  costumes: {
    costumeId: string; garmentCount: number; physicalItems: number; stateCount: number;
  }[];
}> {
  const body = await page.evaluate(async () => {
    const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string }[] };
    const id = list.scripts[0]?.id ?? '';
    return (await (await fetch(`/api/scripts/${id}/budget`)).json()) as {
      budget: {
        total: number;
        costumes: {
          costumeId: string; garmentCount: number; physicalItems: number; stateCount: number;
        }[];
      } | null;
    };
  });
  // LOUD: a null budget means no rate card, and every figure below would be a
  // comparison between two absences.
  expect(body.budget, 'no budget — the rate-card fixture did not land').not.toBeNull();
  const budget = body.budget ?? { total: 0, costumes: [] };
  for (const c of budget.costumes) {
    expect(
      Number.isFinite(c.physicalItems) && Number.isFinite(c.garmentCount),
      `${c.costumeId} did not report both counts — the shape moved`,
    ).toBe(true);
  }
  return budget;
}

/**
 * WHAT "FILL THE REST" WOULD COST FOR THE COSTUME ON SCREEN.
 *
 * The figure that must not move when a STATE is rendered. Summed across the
 * script rather than picked per costume, so it cannot depend on which row the
 * detail happens to be showing.
 */
async function fillUsd(page: import('@playwright/test').Page): Promise<number> {
  const quotes = await page.evaluate(async () => {
    const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string }[] };
    const id = list.scripts[0]?.id ?? '';
    const body = await (await fetch(`/api/scripts/${id}/budget`)).json() as {
      costumes: { quotes?: { fillAll?: unknown } | null }[];
    };
    return body.costumes.map((c) => c.quotes?.fillAll ?? null);
  });
  /*
   * THE SERVER RENDERS THIS AS A STRING — `$0.0123` — because nothing on the
   * client is allowed to compute a price. Reading it as `{ usd }` returned
   * undefined, `?? 0` turned that into zero, and the assertion below passed
   * every comparison for the wrong reason. So the shape is asserted rather
   * than defaulted: a quote that stops being a string fails here instead of
   * silently becoming free.
   */
  let total = 0;
  let seen = 0;
  for (const quote of quotes) {
    if (quote === null) continue;
    expect(typeof quote, `fillAll is ${typeof quote}, not the rendered string`).toBe('string');
    const parsed = Number((quote as string).replace(/[^0-9.]/g, ''));
    expect(Number.isFinite(parsed), `fillAll "${String(quote)}" is not a figure`).toBe(true);
    total += parsed;
    seen += 1;
  }
  expect(seen, 'no costume quoted a fill at all — nothing here is measuring anything')
    .toBeGreaterThan(0);
  return total;
}

test.describe('condition state, from the screen', () => {
  test('a designer can add a state, and it moves the item count and the budget', async ({
    page, context,
  }) => {
    const org = await seedOrg('state-reachable');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, RECORD_ITEMS);
    await setPalette(page);
    await openACostume(page);

    const editor = page.getByTestId('state-editor').first();
    await expect(
      editor,
      'a garment must offer a way to add the second physical version of itself',
    ).toBeVisible({ timeout: 15_000 });

    /*
     * ── THE DEFAULT COSTS NOTHING, AND THE BASELINE IS MEASURED NOT ASSUMED ──
     *
     * Every garment is implicitly in one state, which the costume rate already
     * covers. `physicalItems` must equal `garmentCount` before anybody touches
     * anything — the review found that difference sitting at 3 with zero
     * states, because the two counts were counting different things.
     */
    const before = await budgetFor(page);
    expect(before.costumes.length, 'no costumes — nothing after this is a test')
      .toBeGreaterThan(0);
    for (const c of before.costumes) {
      expect(
        c.physicalItems - c.garmentCount,
        `${c.costumeId} reports extra physical items with no states`,
      ).toBe(0);
    }
    await expect(editor.getByTestId('state-none')).toBeVisible();

    await editor.getByTestId('state-add-open').click();
    const names = editor.getByTestId('state-name');
    expect(
      await names.count(),
      'a picker over an empty vocabulary is a control that cannot be used',
    ).toBeGreaterThan(0);
    /*
     * ── PICK BY IDENTITY, NOT BY POSITION ──
     *
     * `nth(0)` would silently follow the vocabulary's ordering, and the
     * assertion below is about THIS name. `bloodied` is a seeded condition
     * word, so the picker holds it on any fresh org.
     */
    const chosen = 'bloodied';
    await expect(
      names.filter({ hasText: new RegExp(`^${chosen}$`) }),
      'the seeded condition vocabulary must reach the picker',
    ).toHaveCount(1);
    await names.filter({ hasText: new RegExp(`^${chosen}$`) }).click();

    // The row appears, addressed by the name rather than by its position.
    await expect(
      editor.locator(`[data-testid="state-row"][data-state="${chosen}"]`),
    ).toBeVisible({ timeout: 15_000 });

    /*
     * ── AND IT REACHES THE BUDGET ──
     *
     * Asserted against the API rather than the DOM, so a rendered-but-unsaved
     * control cannot pass. Exactly one extra physical item across the whole
     * script — a state with one multiple is one more garment to buy.
     */
    await expect.poll(async () => {
      const now = await budgetFor(page);
      return now.costumes.reduce((n, c) => n + (c.physicalItems - c.garmentCount), 0);
    }, { timeout: 15_000 }).toBe(1);

    const after = await budgetFor(page);
    expect(
      after.total,
      'a second physical garment is a cost — a state that changes nothing is not a state',
    ).toBeGreaterThan(before.total);
    expect(
      after.costumes.reduce((n, c) => n + c.stateCount, 0),
      'exactly one state, counted as one',
    ).toBe(1);

    /*
     * ── AND REMOVING IT PUTS THE FIGURE BACK ──
     *
     * Deleting is a decision too: a blood double nobody is building should stop
     * being budgeted for. This is also the assertion that catches an add path
     * that writes two rows and a display that shows one.
     */
    const row = editor.locator(`[data-testid="state-row"][data-state="${chosen}"]`);
    await row.getByTestId('state-remove').click();
    // Deletes ask first now, naming what is lost (ConfirmAction); confirmed here.
    await row.getByTestId('state-remove-confirm').click();
    await expect.poll(async () => {
      const now = await budgetFor(page);
      return now.costumes.reduce((n, c) => n + (c.physicalItems - c.garmentCount), 0);
    }, { timeout: 15_000 }).toBe(0);
    expect((await budgetFor(page)).total, 'the figure must come back to where it was')
      .toBe(before.total);
  });

  test('a production can add a state name the seed did not have', async ({ page, context }) => {
    const org = await seedOrg('state-vocabulary');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, RECORD_ITEMS);
    await setPalette(page);
    await openACostume(page);

    const editor = page.getByTestId('state-editor').first();
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.getByTestId('state-add-open').click();

    const PHRASE = 'blood stage one';
    await expect(
      editor.locator(`[data-testid="state-name"][data-name="${PHRASE}"]`),
      'the phrase must not already exist, or the assertion below proves nothing',
    ).toHaveCount(0);

    /*
     * ── TYPE THE WHOLE THING, NOT ONE CHARACTER ──
     *
     * A test that types one character passes against a field that remounts on
     * every keystroke — verified once, on the palette editor, where the input
     * held `"o"` of `"oxblood"`. Any test of a text field must type more than
     * one character or it asserts nothing about the thing most likely to be
     * broken. `fill` would set the value in one operation and miss it too, so
     * this presses keys.
     */
    const field = editor.getByTestId('state-new-name');
    await field.click();
    await field.pressSequentially(PHRASE, { delay: 10 });
    await expect(field, 'the field lost characters — it is remounting as you type')
      .toHaveValue(PHRASE);

    await editor.getByTestId('state-new-name-save').click();

    // It is now offerable, as a name — and the picker is where that shows.
    await expect(
      editor.locator(`[data-testid="state-name"][data-name="${PHRASE}"]`),
      'a term added here must appear without a reload, or the path looks broken',
    ).toHaveCount(1, { timeout: 15_000 });

    /*
     * ── AND IT IS NOT OFFERED AS A GARMENT ATTRIBUTE ──
     *
     * A chosen attribute reaches the image prompt and is checked there a word
     * at a time; a phrase is invisible to that scan. So a phrase is stored
     * unchoosable, and this asserts the database agrees rather than trusting
     * the write path to have remembered.
     */
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await sql<{ kind: string; choosable: boolean; source: string }[]>`
        select kind, choosable, source from attribute_vocabulary
        where org_id = ${org.orgId}::uuid and word = ${PHRASE}`;
      expect(row?.kind, 'a state name is a condition term').toBe('condition');
      expect(row?.choosable, 'a phrase must never reach the attribute picker').toBe(false);
      expect(row?.source, 'a word a person chose is not a word the seed put there')
        .toBe('designer');
    } finally {
      await sql.end({ timeout: 5 });
    }

    // And it can then NAME a state, which is the whole point of adding it.
    await editor.locator(`[data-testid="state-name"][data-name="${PHRASE}"]`).click();
    await expect(
      editor.locator(`[data-testid="state-row"][data-state="${PHRASE}"]`),
    ).toBeVisible({ timeout: 15_000 });
  });

  /**
   * THE REFUSAL IS PART OF THE FEATURE.
   *
   * A vocabulary that accepts anything is free text with extra steps, and free
   * text gives `bloodstained` and `blood-stained` as two states with nothing
   * able to tell they are one. The reason has to reach the screen, because a
   * refusal that does not say why sends a designer to retype the same word.
   */
  test('a refused term says why, on screen', async ({ page, context }) => {
    const org = await seedOrg('state-vocabulary-refusal');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, RECORD_ITEMS);
    await setPalette(page);
    await openACostume(page);

    const editor = page.getByTestId('state-editor').first();
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.getByTestId('state-add-open').click();

    const field = editor.getByTestId('state-new-name');
    await field.click();
    // Five words: a description of a state rather than a name for one.
    await field.pressSequentially('blood stage one after the fight', { delay: 5 });
    await editor.getByTestId('state-new-name-save').click();

    const error = editor.getByTestId('state-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error, 'the message must name the word that was refused')
      .toContainText('blood stage one after the fight');
  });

  /**
   * ── ONE GARMENT, ONE STATE, ONE IMAGE ──
   *
   * The picture is the last thing that makes a state a real object rather than
   * a line in a budget. Two properties, and the second is the one that fails
   * silently:
   *
   *   1. Generating a state produces an image FILED UNDER THE STATE, not under
   *      the garment.
   *   2. It does NOT retire the garment. "Fill the rest" prices the garments
   *      with no image, and counting a bloodied coat as the coat would drop the
   *      coat from the quote and from the fill, permanently, with no error.
   *
   * Runs against the fake image provider, so nothing is spent.
   */
  test('a state gets its own image, and the garment still needs one', async ({
    page, context,
  }) => {
    const org = await seedOrg('state-images');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, RECORD_ITEMS);
    await setPalette(page);
    await openACostume(page);

    // A state to photograph, made the way a designer makes one.
    const editor = page.getByTestId('state-editor').first();
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.getByTestId('state-add-open').click();
    const STATE = 'bloodied';
    await editor.getByTestId('state-name').filter({ hasText: new RegExp(`^${STATE}$`) }).click();
    await expect(
      editor.locator(`[data-testid="state-row"][data-state="${STATE}"]`),
    ).toBeVisible({ timeout: 15_000 });

    /*
     * WHICH GARMENT THE STATE LANDED ON. The editor is the FIRST garment's, and
     * the assertions below are about that same garment — read from the DOM
     * rather than assumed, because a costume orders its garments by layer and
     * "the first one" is not a name.
     */
    const item = await editor.getAttribute('data-item');
    expect(item, 'the state editor must say which garment it belongs to').not.toBeNull();

    const fillBefore = await fillUsd(page);
    expect(fillBefore, 'nothing left to fill — the comparison below would be vacuous')
      .toBeGreaterThan(0);

    /*
     * Open THAT garment's detail, by name rather than by position — the grid
     * orders cells by layer, so "the first one" is not a name and would drift
     * the moment a fixture's layers changed.
     *
     * `grid-name` and not `grid-open`: the image area of an empty cell IS the
     * generate button, so `grid-open` exists only once a garment already has a
     * picture — which is exactly what it does not have here.
     */
    await page.getByTestId('grid-name').filter({ hasText: item ?? '' }).first().click();
    const stateCard = page.locator(`[data-testid="garment-state-image"][data-state="${STATE}"]`);
    await expect(
      stateCard,
      'a state must have somewhere to put its own picture',
    ).toBeVisible({ timeout: 15_000 });

    await stateCard.getByTestId('garment-generate').click();
    await expect(
      stateCard.locator('img'),
      'the state must show ITS image, not the garment\'s',
    ).toBeVisible({ timeout: 30_000 });

    /*
     * AND THE GARMENT IS STILL UNRENDERED. Asserted against the API, so a
     * screen that merely looks right cannot pass — and by VALUE, because the
     * figure moving to a smaller non-zero number would be just as wrong as it
     * reaching zero.
     */
    expect(
      await fillUsd(page),
      'a bloodied coat is a second coat — rendering it must not retire the first',
    ).toBe(fillBefore);
  });
});
