/**
 * ASSIGNING A COLOUR MUST BE FAST, AND THE TWO RENDER PATHS MUST LOOK DIFFERENT.
 *
 * ── WHY SPEED IS A TESTABLE PROPERTY ──
 *
 * The write path has existed for a while. What did not work was the effort:
 * open the editor, click, watch it close, move on, open the next one. Measured
 * across both scripts, 93.5% of 1045 garments have no chosen colour, so the
 * job is hundreds of repetitions and the ceremony around each one is the whole
 * cost.
 *
 * "Fast" as a test means: from the costume view, ONE click puts the palette on
 * every garment, and after assigning one the palette is still there for the
 * next. A test that opened one editor and set one colour would pass over the
 * version that closes itself every time, which is the version that was slow.
 *
 * ── AND THE FALLBACK MUST BE VISIBLE ──
 *
 * A garment rendering from a swatch and one rendering from a word land at mean
 * dE 7.62 and 41.76 respectively and are otherwise indistinguishable on this
 * screen. The user does not need the number; they need to know which of the two
 * they are looking at.
 *
 * ── NO BULK DEFAULT, ASSERTED ──
 *
 * There is deliberately no "apply to all". That would be the tool costuming
 * the wardrobe, and worse than leaving garments empty because the result would
 * look like a decision somebody made. Asserted, because a helpful future
 * change would add it back.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedLooks, seedOrg, useSession, OWNER_URL } from './fixtures';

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

/**
 * The garments a costume's record shows.
 *
 * Seeded rather than extracted: a look comes from the model, and this suite
 * runs against the fake provider. What is under test is the ASSIGNMENT of a
 * colour to a garment, which needs garments to exist and does not care where
 * they came from.
 */
const ITEMS = [
  { item: 'wool overcoat', layer: 'outer', worn: true },
  { item: 'cotton shirt', layer: 'base', worn: true },
  { item: 'leather boots', layer: 'footwear', worn: true },
];

/**
 * A PALETTE, because assigning is choosing FROM one.
 *
 * The assign control does not render without a palette, deliberately: a picker
 * over an empty set is a control that cannot do anything. A fresh project has
 * no palette, so a designer's real first step is setting one — which is worth
 * knowing and is not what this spec is testing.
 */
async function setPalette(page: import('@playwright/test').Page): Promise<void> {
  const failure = await page.evaluate(async () => {
    const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string }[] };
    const id = list.scripts[0]?.id;
    if (id === undefined) return 'no script to set a palette on';
    const r = await fetch(`/api/scripts/${id}/palette`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'test palette',
        colours: [
          { word: 'navy', role: 'key', reason: 'seeded by the assign-colour spec' },
          { word: 'burgundy', role: 'key', reason: 'seeded by the assign-colour spec' },
          { word: 'sage', role: 'neutral', reason: 'seeded by the assign-colour spec' },
        ],
      }),
    });
    return r.ok ? null : `palette PUT ${r.status}: ${await r.text()}`;
  });
  // LOUD. A silently absent palette would make every assertion below vacuous.
  expect(failure, 'the palette fixture did not write').toBeNull();
}

/** A costume with garments, reached from its own row. */
async function openACostume(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/costume');
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
  const rows = page.getByTestId('budget-open');
  const total = await rows.count();
  expect(total, 'no costumes derived — nothing below is a test').toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').nth(i).click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    /*
     * ── WAIT BEFORE DECIDING A COSTUME HAS NO RECORD ──
     *
     * `count()` reads the DOM once, right now. The record renders after its
     * own fetch resolves, so a bare `count() > 0` asks the question before the
     * answer exists and treats "not yet" as "not ever" — skipping a costume
     * that does have garments and eventually exhausting the list.
     *
     * It passed 16 of 16 alone and failed roughly one full run in three, which
     * is exactly what a race looks like: the second call here lands right
     * after a palette save has triggered a refetch, so it is the one most
     * likely to ask early.
     */
    const record = page.getByTestId('costume-record');
    try {
      await expect(record).toBeVisible({ timeout: 5_000 });
      return;
    } catch {
      // Genuinely no garments on this costume. Try the next one.
    }
  }
  throw new Error('no costume rendered a record — nothing below is a test');
}

test.describe('assigning a palette colour', () => {
  test('one click shows the palette on every garment, and it stays after a pick', async ({
    page, context,
  }) => {
    const org = await seedOrg('assign-colour');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, ITEMS);
    await setPalette(page);
    await openACostume(page);

    const toggle = page.getByTestId('record-assign-toggle');
    await expect(
      toggle,
      'the palette must be one click away from the costume view',
    ).toBeVisible({ timeout: 15_000 });

    // BEFORE: the swatches are not on screen, so the count is the baseline.
    const closed = await page.getByTestId('choice-swatch').count();

    await toggle.click();
    const open = await page.getByTestId('choice-swatch').count();
    expect(
      open,
      'one click must put the palette on the garments, not open a single editor',
    ).toBeGreaterThan(closed);

    /*
     * MORE THAN ONE GARMENT'S WORTH. If only one row opened, this is the old
     * two-click-per-garment control wearing a different label.
     */
    const editors = await page.getByTestId('choice-editor').count();
    expect(editors, 'every garment must show the palette, not just the first')
      .toBeGreaterThan(1);

    /*
     * ── AND IT SURVIVES A PICK ──
     * The version that closed itself after every save is the version that made
     * this job feel like hundreds of tasks instead of one.
     */
    const progress = page.getByTestId('record-colour-progress');
    const before = (await progress.innerText()).trim();
    await page.getByTestId('choice-swatch').first().click();

    await expect
      .poll(async () => (await progress.innerText()).trim(), { timeout: 15_000 })
      .not.toBe(before);
    expect(
      await page.getByTestId('choice-editor').count(),
      'the palette must still be on screen after assigning — collapsing after '
      + 'every pick is the cost this change exists to remove',
    ).toBeGreaterThan(1);
  });

  test('shows which of the two render paths each garment will take', async ({ page, context }) => {
    const org = await seedOrg('render-path-visible');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, ITEMS);
    await setPalette(page);
    await openACostume(page);

    const markers = page.getByTestId('render-path');
    expect(
      await markers.count(),
      'every garment must say how its picture will be made',
    ).toBeGreaterThan(0);

    /*
     * A FRESH BREAKDOWN HAS NO CHOSEN COLOURS, so every garment is on the word
     * path. That is the state being asserted — 93.5% of garments across both
     * real scripts are here — and it must be VISIBLE rather than implied by
     * the absence of something.
     */
    const word = await page.locator('[data-testid="render-path"][data-path="word"]').count();
    expect(word, 'a garment with no chosen colour must say it is named in words')
      .toBeGreaterThan(0);

    // Assign one, and that garment's marker must change to the swatch path.
    await page.getByTestId('record-assign-toggle').click();
    await page.getByTestId('choice-swatch').first().click();
    await expect
      .poll(
        async () => page.locator('[data-testid="render-path"][data-path="swatch"]').count(),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
  });

  /**
   * ── THE COLD START, ON A FRESH ORG ──
   *
   * A fresh org is a distinct test surface and has already caught two defects
   * nothing else did. This is its third question: a project with NO palette
   * has nothing to assign from, so the assign control correctly does not
   * render — and a missing control is indistinguishable from a broken one
   * unless something says which.
   *
   * Deliberately does NOT call setPalette. Every other test here does, which
   * means every other test runs warm past exactly this state.
   */
  test('a project with no palette says what the first step is', async ({ page, context }) => {
    const org = await seedOrg('cold-start-palette');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    /*
     * COLOURED ITEMS, because the shortcut counts what the WRITER specified.
     * Seeding `wool overcoat` offers nothing to count — measured on the real
     * scripts, only 46 of 1045 garments name a colour — so a fresh project
     * whose garments name none gets no shortcut at all, and this test would
     * have been asserting a control that legitimately does not exist.
     */
    await seedLooks(page, org.orgId, [
      { item: 'navy wool overcoat', layer: 'outer', worn: true },
      { item: 'white cotton shirt', layer: 'base', worn: true },
      { item: 'black leather boots', layer: 'footwear', worn: true },
    ]);
    await openACostume(page);

    // The control is absent, which is correct — there is nothing to assign from.
    await expect(
      page.getByTestId('record-assign-toggle'),
      'with no palette there is nothing to assign from, so the control must not render',
    ).toHaveCount(0);

    /*
     * AND SOMETHING STANDS IN ITS PLACE. Without this a designer sees a screen
     * of colourless garments and no indication the first step is elsewhere.
     */
    const signpost = page.getByTestId('record-no-palette');
    await expect(
      signpost,
      'a missing control must say why it is missing and where to go',
    ).toBeVisible();
    await expect(signpost).toContainText(/costume list/i);

    /*
     * ── AND THE PATH OUT WORKS, END TO END, FROM COLD ──
     *
     * Measured here rather than asserted: proposing is one click and saving is
     * a second. Two, not one — the draft exists so a human confirms the
     * palette rather than the tool setting it.
     */
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    const suggested = page.getByTestId('palette-suggested');
    await expect(
      suggested,
      'a fresh project must be offered the script\'s own colours',
    ).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('palette-use-suggested').click();
    await page.getByTestId('palette-save').click();

    // AND THE ASSIGN CONTROL APPEARS. The whole point of the path out.
    await openACostume(page);
    await expect(
      page.getByTestId('record-assign-toggle'),
      'after saving a palette the assign control must appear',
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('record-no-palette')).toHaveCount(0);
  });

  /**
   * ── THE OTHER ATTRIBUTES, AND THE ONE THAT IS ABSENT ON PURPOSE ──
   *
   * Material, pattern, era and fit are editable from the same controlled
   * vocabulary. CONDITION is not, and its absence is asserted rather than
   * assumed: a silent gap reads as an oversight and the next person fills it
   * in. A condition state is a distinct physical garment — a rain-soaked coat
   * is a second coat to source — so building it as a field now means holding
   * it in two places later.
   */
  test('material, pattern, era and fit are editable; condition is not', async ({
    page, context,
  }) => {
    const org = await seedOrg('attribute-editors');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, ITEMS);
    await setPalette(page);
    await openACostume(page);
    await page.getByTestId('record-assign-toggle').click();

    for (const kind of ['material', 'pattern', 'era', 'fit']) {
      const editor = page.locator(`[data-testid="attribute-editor"][data-kind="${kind}"]`);
      expect(
        await editor.count(),
        `${kind} must be editable from the controlled vocabulary`,
      ).toBeGreaterThan(0);
      // NON-VACUITY: an editor with no words is a control that cannot be used.
      expect(
        await editor.first().getByTestId('attribute-word').count(),
        `${kind} rendered an editor with nothing in it`,
      ).toBeGreaterThan(0);
    }

    // CONDITION: no control, and the absence is explained.
    await expect(
      page.locator('[data-testid="attribute-editor"][data-kind="condition"]'),
      'condition must NOT be editable — it is becoming a garment, not a field',
    ).toHaveCount(0);
    await expect(
      page.getByTestId('condition-not-editable').first(),
      'the gap must be stated, or the next person fills it in',
    ).toBeVisible();

    /*
     * ── AND A PICK STORES, THROUGH THE SAME PATH AS COLOUR ──
     * Provenance is recorded because it writes through PUT /choices, which
     * marks the row `user_edited`. Asserted against the API rather than the
     * screen, so a rendered-but-unsaved control cannot pass.
     */
    const materialEditor = page
      .locator('[data-testid="attribute-editor"][data-kind="material"]').first();
    const word = (await materialEditor.getByTestId('attribute-word').first().innerText()).trim();
    await materialEditor.getByTestId('attribute-word').first().click();

    await expect.poll(async () => page.evaluate(async () => {
      const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string }[] };
      const id = list.scripts[0]?.id ?? '';
      const b = await (await fetch(`/api/scripts/${id}/budget`)).json() as {
        costumes: { garments: { chosen: { kind: string; word: string }[] | null }[] }[];
      };
      return b.costumes.some((c) => c.garments.some(
        (g) => (g.chosen ?? []).some((a) => a.kind === 'material'),
      ));
    }), { timeout: 15_000 }).toBe(true);
    expect(word.length, 'the vocabulary offered an empty word').toBeGreaterThan(0);
  });

  test('offers NO bulk default — the tool does not costume the wardrobe', async ({
    page, context,
  }) => {
    const org = await seedOrg('no-bulk-colour');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await seedLooks(page, org.orgId, ITEMS);
    await setPalette(page);
    await openACostume(page);
    await page.getByTestId('record-assign-toggle').click();

    /*
     * "Assign to all" would be a decision nobody made, rendered as though
     * somebody had. It is worse than leaving the garments empty, because empty
     * is legible as unfinished and a wrong colour is legible as a choice.
     */
    for (const forbidden of [/apply to all/i, /assign to all/i, /fill all/i, /all garments/i]) {
      await expect(
        page.getByTestId('costume-record').getByText(forbidden),
        `a bulk colour default (${forbidden}) must not exist — see CostumeRecord`,
      ).toHaveCount(0);
    }
  });
});
