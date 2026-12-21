/**
 * THE RECORD SUMMARY IS RENDERED FROM THE RECORD, AND SAYS SO.
 *
 * Two properties, and the second is the one that will matter later.
 *
 * IT CANNOT DRIFT. Every cell is a field — item, layer, specified attributes,
 * support. There is no stored sentence, so there is nothing that can come to
 * disagree with the garment it describes. The test holds that by comparing the
 * rendered rows against the API's own garment list rather than against a
 * fixture: if the two ever differ, one of them is inventing.
 *
 * IT NAMES ITS SUBJECT. It describes the costume RECORD, not the prompt. Today
 * the prompt is built from the record so the two agree; once the prompt can be
 * edited they can diverge, and a user needs to see which they are reading
 * rather than infer it from an image that does not match.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedLooks, seedOrg, useSession, OWNER_URL } from './fixtures';

/** The table only exists in the priced branch. See costume-detail.spec.ts. */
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
 * Seed one look so there are garments to summarise.
 *
 * Written against the key the API itself reports, so nothing here recomputes a
 * costume key. Anonymised items, chosen to cover both cases the summary has to
 * render: attributes specified, and none.
 */
const ITEMS = [
  { item: 'Dark burgundy blazer', layer: 'outer', worn: true },
  { item: 'plain shirt', layer: 'mid', worn: true },
  { item: 'Black leather belt', layer: 'accessory', worn: true },
  { item: 'work trousers', layer: 'base', worn: true },
];

/**
 * What a seeded plate was ASKED for — deliberately NOT `ITEMS`.
 *
 * Five names, none of them in the record above, so the assertion cannot pass
 * by accident against a list rebuilt from today's `costume_looks`. That
 * rebuild is exactly the bug the stored list exists to prevent: a look can be
 * re-extracted, and both its membership and its layer order can move, leaving
 * a caption naming garments the plate never contained.
 */
const PLATE_ASKED_FOR = ['cotton vest', 'grey tunic', 'canvas coat', 'ankle boots', 'flat cap'];

/**
 * Seed a costume plate against EVERY costume key, all with the same list.
 *
 * Every key, for the reason `seedLooks` seeds every costume: the table is
 * ordered by evidence, so whichever row `budget-open` opens must carry the
 * fixture. Seeding one and opening another is how the ordering bug was found.
 *
 * `garment_count` comes from the list's length rather than a literal — the
 * table CHECKs that the two agree, and a literal here would be a second place
 * to keep them in step.
 */
async function seedPlates(orgId: string, projectId: string, scriptId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const keys = await sql<{ costume_key: string }[]>`
      select distinct costume_key from costume_looks
      where script_id = ${scriptId}::uuid and is_current`;
    for (const { costume_key } of keys) {
      await sql`
        insert into costume_images (
          org_id, project_id, script_id, costume_key, item, storage_key,
          width, height, provider, model, prompt, prompt_source, scope,
          garment_count, garments, cost_usd
        ) values (
          ${orgId}::uuid, ${projectId}::uuid, ${scriptId}::uuid, ${costume_key},
          null, ${`seed/${costume_key}/plate`}, 1024, 1024, 'seeded', 'seeded-1',
          'a seeded plate', 'generated', 'costume',
          ${PLATE_ASKED_FOR.length}, ${sql.json(PLATE_ASKED_FOR)}, 0.0083
        )`;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}


async function openWorkspace(
  page: import('@playwright/test').Page, fixture = 'pdf-standard.pdf',
): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
}

test.describe('the costume record summary', () => {
  test('renders every garment with layer, specified attributes and support',
    async ({ page, context }) => {
      const org = await seedOrg('record-summary');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      const { scriptId } = await seedLooks(page, org.orgId, ITEMS);

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();
      await expect(page.getByTestId('costume-record')).toBeVisible();

      /*
       * AGAINST THE API'S OWN GARMENTS, not a fixture. The summary is supposed
       * to BE the record; comparing it to a third copy of the data would only
       * test that two fixtures agree.
       */
      // `.first()` — the record section has an h2 of its own now.
      const opened = await page.getByTestId('costume-detail').locator('h2').first().innerText();
      const character = opened.split('·')[0]?.trim() ?? '';
      const apiGarments = await page.evaluate(async (args) => {
        const r = await fetch(`/api/scripts/${args.id}/budget`);
        const body = await r.json() as {
          costumes: { character: string; garments: { item: string }[] }[];
        };
        return body.costumes.find((c) => c.character === args.character)?.garments ?? [];
      }, { id: scriptId, character });

      expect(apiGarments.length, 'the seeded look must be attached').toBe(ITEMS.length);
      await expect(
        page.getByTestId('record-row'),
        'one row per garment, no more and no fewer',
      ).toHaveCount(apiGarments.length);
      for (const g of apiGarments) {
        await expect(
          page.getByTestId('costume-record'), `the record omits ${g.item}`,
        ).toContainText(g.item);
      }

      // Layer and support are rendered, not merely present in the data.
      await expect(page.getByTestId('record-layer').first()).not.toBeEmpty();
      await expect(page.getByTestId('record-support').first()).not.toBeEmpty();
    });

  test('says NOTHING where the script specified nothing, rather than leaving a blank',
    async ({ page, context }) => {
      /*
       * Eleven of the twenty spike garments specify no attribute. An empty cell
       * reads as missing data; this is the script having said nothing, which is
       * a fact and the reason the prompt stays silent about it.
       */
      const org = await seedOrg('record-nothing');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      await seedLooks(page, org.orgId, [{ item: 'plain shirt', layer: 'mid', worn: true }]);

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();
      await expect(page.getByTestId('costume-record')).toBeVisible();

      await expect(
        page.getByTestId('record-specified').first(),
        'an attribute-free garment must say so, not render an empty cell',
      ).toHaveText(/nothing/i);
    });

  test('shows a specified attribute WITH the kind it is', async ({ page, context }) => {
    const org = await seedOrg('record-specified');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await openWorkspace(page);
    await seedLooks(page, org.orgId, [
      { item: 'Black leather belt', layer: 'accessory', worn: true },
    ]);

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').first().click();

    const cell = page.getByTestId('record-specified').first();
    await expect(cell, 'the colour the script gave').toContainText('black');
    await expect(cell, 'and the material').toContainText('leather');
    await expect(cell, 'named by KIND, so a reader knows what was specified')
      .toContainText(/colour/i);
  });

  test('the prompt\u2019s points are editable, start from the server\u2019s text, and are capped',
    async ({ page, context }) => {
      /*
       * THE POINTS A USER CHANGES are what the server builds the sent and
       * stored prompt from (sir, 20 December; 0239). They are fetched from the
       * server rather than rebuilt here, because a second copy of the template
       * is the one thing this feature must not have — and the template's own
       * words are not a point, so they cannot be edited away.
       */
      const org = await seedOrg('prompt-editor');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      await seedLooks(page, org.orgId, [
        { item: 'Black leather belt', layer: 'accessory', worn: true },
      ]);

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();

      /*
       * THE EDITOR MOVED INTO THE DETAIL. The gallery is a grid now, and a
       * cell is too small for the prompt editor, the record and the
       * provenance — so a cell OPENS the garment rather than carrying all of
       * it. With no image yet, the way in is the cell's generate control's
       * sibling: open the detail explicitly.
       */
      const cell = page.locator('[data-testid="grid-cell"]').first();
      await expect(cell, 'the grid must render a cell for the seeded garment').toBeVisible();
      await page.getByTestId('grid-name').first().click();

      const editor = page.getByTestId('prompt-editor');
      await expect(editor).toBeVisible();
      await editor.locator('summary').click();

      // The garment point, by its key — filled from the SERVER, not left blank.
      const point = editor.locator('[data-testid="prompt-point"][data-key="garment"]');
      const field = point.getByTestId('prompt-point-text');
      await expect(field, 'the point must be filled from the server, not left blank')
        .toHaveValue(/Black leather belt/);
      await expect(editor).toContainText('no model wrote these points');
      await expect(page.getByTestId('prompt-count')).toHaveText('Uses the suggested points.');

      // Typed, more than one character, so a row that remounts per keystroke would show.
      await field.fill('');
      await field.pressSequentially('a hand written belt, wide');
      await expect(field).toHaveValue('a hand written belt, wide');
      await expect(point, 'once changed it must say so').toHaveAttribute('data-changed', 'true');
      await expect(page.getByTestId('prompt-count')).toHaveText('Uses the 1 point you changed.');

      // Back to the suggested words, so an edit is reversible without a reload.
      await point.getByTestId('prompt-point-reset').click();
      await expect(field).toHaveValue(/Black leather belt/);
      await expect(point).toHaveAttribute('data-changed', 'false');

      /*
       * THE CAP STOPS THE REQUEST BEFORE IT IS MADE. The server refuses it
       * too — a limit that lives only on a screen is one the next caller does
       * not have — but a user should not spend a round trip to learn it.
       */
      await field.fill('x'.repeat(301));
      await expect(point.getByTestId('prompt-point-problem')).toHaveText(/Too long by 1 character/);
      await expect(
        page.getByTestId('garment-generate'),
        'generation must be refused while a point is over the cap',
      ).toBeDisabled();
    });

  test('the whole-costume action states the count, and counts are labelled by scope',
    async ({ page, context }) => {
      /*
       * THE COMPLETENESS RULE, ON SCREEN.
       *
       * "Whole" is a claim. The count is what makes it checkable — a reader
       * counts the plate against it. Rendering the first N and calling it the
       * complete outfit is the 267/644 defect in the worst possible place: a
       * costume director looks at that image and believes it is what the
       * character wears.
       *
       * And the two scopes are never added together. Seven garment images plus
       * one costume image is not "eight garments have images"; they count
       * different things.
       */
      const org = await seedOrg('whole-costume-count');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      await seedLooks(page, org.orgId, ITEMS);

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();

      const action = page.getByTestId('whole-costume-generate');
      await expect(action).toBeVisible();
      await expect(
        action,
        'the count is on the button before generating, not only after',
      ).toHaveText(new RegExp(`all ${ITEMS.length} garments`));

      /*
       * AND THE PRICE IS THE MEASURED ONE. A whole-costume plate enumerates
       * every garment, so its input tokens rise with the count: $0.0083 a
       * plate measured against $0.0064 for a per-garment image. Quoting the
       * per-garment figure would read about 30% low on exactly the costumes
       * where it matters most.
       */
      /*
       * THE PRICE COMES FROM THE SERVER'S FIT, not from a literal.
       *
       * Three hardcoded strings quoted `~$0.006`; a whole-costume plate costs
       * $0.0083, so all three read 26-30% low on the requests where a user
       * budgets against them. The figure is now fitted from eight generated
       * plates and quoted as a BAND, because a single number with no error
       * attached is how the last one came to be believed.
       */
      await expect(
        action,
        'the quoted price must not be the per-garment literal',
      ).not.toHaveText(/\$0\.006\b/);
      await expect(
        action,
        'a band, not a point — and not UNKNOWN, since the fit loaded',
      ).toHaveText(/~\$0\.\d+–\$0\.\d+/);

      /*
       * The per-garment GRID sits beside it: the whole-costume plate is a
       * different request, not a replacement for the cells. One cell per
       * garment, which is the completeness claim — the count IS the array.
       */
      await expect(page.getByTestId('grid-cell')).toHaveCount(ITEMS.length);
    });

  test('the plate renders the numbered list it was ASKED for, beside it',
    async ({ page, context }) => {
      /*
       * A COUNT IS NOT A CHECK.
       *
       * A reader who counts twelve shapes under a caption saying twelve has
       * learned nothing about whether they are the twelve that were asked for.
       * Scoring eight plates by hand found one invention — twelve rendered
       * against eleven listed, an extra tailored jacket — and it was findable
       * only by reading the list. So the list renders beside the plate, always,
       * numbered as the prompt numbered it.
       *
       * THE FIXTURE'S LIST IS NOT THE RECORD'S. `PLATE_ASKED_FOR` shares no
       * name with `ITEMS`, so a screen that rebuilt the list from today's
       * `costume_looks` — the failure the stored column exists to prevent —
       * fails here rather than passing by coincidence.
       */
      const org = await seedOrg('plate-asked-for');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      const { scriptId } = await seedLooks(page, org.orgId, ITEMS);
      await seedPlates(org.orgId, org.projectId, scriptId);

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();

      const list = page.getByTestId('whole-costume-asked-list');
      await expect(list, 'the list is in the view, not behind a disclosure').toBeVisible();
      await expect(page.getByTestId('whole-costume-asked-item'))
        .toHaveText(PLATE_ASKED_FOR);

      /*
       * AND IT SAYS WHAT IT IS. The number of objects requested, next to the
       * list, so the two claims a reader checks are on the same screen as the
       * thing they check.
       */
      await expect(page.getByTestId('whole-costume-asked-count'))
        .toHaveText(new RegExp(`${PLATE_ASKED_FOR.length} objects`));

      /*
       * The record is still on screen and still says what IT says. The two are
       * different documents and the point of showing both is that they can
       * disagree — a plate asked for garments the current record no longer
       * contains is a real state, and it must be visible rather than resolved.
       */
      await expect(page.getByTestId('record-row')).toHaveCount(ITEMS.length);
    });

  /**
   * ── THE FLAKE, MADE DETERMINISTIC ──
   *
   * `costume-record.spec.ts:329` failed on CI on three runs (61, 67) and passed
   * on the identical tree on others. The trace's error context answered what
   * reasoning could not: at the moment of failure the list was ABSENT, and the
   * panel read "0 generated" with a Generate button — for a costume whose plate
   * had been seeded.
   *
   * The cause is a latch, not a delay. `CostumeDetail` collapses "not loaded"
   * (null) into "none" ([]) when it renders the panel, and the panel stores
   * that in `useState`, which ignores the prop on every later render. Mount
   * before the images fetch resolves and the panel holds an empty list FOREVER.
   * No timeout can help, which is why the 15s one did not.
   *
   * That is a product bug and not a test problem: a user who opens a costume
   * detail on a slow connection is shown "0 generated" for garments that
   * already have images, and a button offering to buy them again.
   *
   * The delay here is what a loaded CI runner supplies by accident. 1500ms is
   * comfortably longer than the panel's first paint and far under the 15s the
   * assertion allows, so a pass means the panel ADOPTED the late list rather
   * than that the test waited.
   */
  test('a slow images fetch does not latch the panel empty', async ({ page, context }) => {
    const org = await seedOrg('images-arrive-late');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await openWorkspace(page);
    const { scriptId } = await seedLooks(page, org.orgId, ITEMS);
    await seedPlates(org.orgId, org.projectId, scriptId);

    /*
     * DELAY THE READ, not the render. The panel mounts on time and the data is
     * late — which is exactly the ordering CI hits under load, and the ordering
     * that used to be unrecoverable.
     */
    let delayed = 0;
    await page.route('**/api/scripts/*/images', async (route) => {
      delayed += 1;
      await new Promise((resolve) => { setTimeout(resolve, 1500); });
      await route.continue();
    });

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').first().click();

    const list = page.getByTestId('whole-costume-asked-list');
    await expect(
      list,
      'the panel latched an empty list and never took the one that arrived',
    ).toBeVisible();
    await expect(page.getByTestId('whole-costume-asked-item')).toHaveText(PLATE_ASKED_FOR);

    // NON-VACUITY: if the route never matched, the delay proved nothing.
    expect(delayed, 'the images fetch was never intercepted — nothing was delayed')
      .toBeGreaterThan(0);
  });

  test('labels itself the RECORD, not the prompt', async ({ page, context }) => {
    /*
     * The label that stops mattering the day it is wrong. Once a prompt can be
     * edited the two describe different things, and this sentence is what a
     * user reads while comparing them.
     */
    const org = await seedOrg('record-label');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await openWorkspace(page);
    await seedLooks(page, org.orgId, ITEMS);

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').first().click();

    const record = page.getByTestId('costume-record');
    await expect(record).toContainText(/WHAT THE COSTUME RECORD SAYS/i);
    await expect(
      record,
      'it must say what it is NOT, because that is the distinction that will matter',
    ).toContainText(/not the prompt/i);
  });
});

test.describe('chosen is never presented as specified', () => {
  /*
   * THE SCREEN HALF OF THE FOUNDING RULE.
   *
   * `specified` is what the script says; `chosen` is a decision we made. The
   * API half is asserted in apps/api/test/chosen-is-never-specified.test.ts.
   * This is the half that matters to the person holding the printout: every
   * chosen value carries its marker IN THE SAME ELEMENT, not in a legend
   * elsewhere on the page. A legend is a promise about a screenshot nobody
   * takes with them, and this table is exactly what gets photographed.
   */
  test('every chosen value carries its own marker, in its own cell',
    async ({ page, context }) => {
      const org = await seedOrg('chosen-marker');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      const { scriptId } = await seedLooks(page, org.orgId, ITEMS);

      // A decision on one garment, written the way the product writes it.
      const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
      try {
        /*
         * SEEDED AGAINST THE CHANGE, not the span (migration 0064). The anchor
         * is the look's own first scene key — the same value the server derives
         * — so a fixture cannot drift onto a shape production cannot store.
         */
        const keys = await sql<{ costume_key: string; change_key: string }[]>`
          select distinct costume_key, 'c:' || "character" || ':' || scene_keys[1] as change_key
          from costume_looks
          where script_id = ${scriptId}::uuid and is_current`;
        for (const { change_key } of keys) {
          await sql`
            insert into garment_choices (
              org_id, script_id, change_key, aggregation_key, chosen, chosen_source, state
            ) values (
              ${org.orgId}::uuid, ${scriptId}::uuid, ${change_key}, 'shirt',
              ${sql.json([{ kind: 'colour', word: 'cream' }])}, 'proposed', 'chosen'
            )`;
        }
      } finally {
        await sql.end({ timeout: 5 });
      }

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();

      const chosenCells = page.getByTestId('record-chosen');
      await expect(chosenCells.first()).toBeVisible();

      /*
       * THE ASSERTION: a cell showing a chosen WORD also shows the marker. Not
       * "the page contains a marker somewhere" — that would pass with the
       * marker in a footnote and the value bare in the table.
       */
      const marked = page.getByTestId('record-choice-mark');
      await expect(marked, 'a chosen value rendered without its marker')
        .toHaveCount(1);
      const cellWithValue = page.getByTestId('record-chosen').filter({ hasText: 'cream' });
      await expect(cellWithValue).toHaveCount(1);
      await expect(cellWithValue.getByTestId('record-choice-mark')).toBeVisible();
      await expect(cellWithValue).toContainText('our choice');

      /*
       * AND THE SCRIPT'S COLUMN DOES NOT CARRY IT. If the chosen word appeared
       * under "The script specified", the whole distinction is lost on the one
       * surface a supplier reads.
       */
      const specifiedCells = page.getByTestId('record-specified');
      await expect(
        specifiedCells.filter({ hasText: 'cream' }),
        'a chosen word appeared in the column labelled as the script\'s',
      ).toHaveCount(0);
    });
});

test.describe('the palette, and the choice it makes editable', () => {
  /*
   * TWO CONTROLS THAT DID NOT EXIST.
   *
   * GET/PUT /palette and PUT /choices both worked and nothing called either.
   * A labelled choice a designer cannot change is a decision imposed rather
   * than offered, and that was the largest gap in the feature.
   */
  test('a palette can be set from the script, and it names its own source',
    async ({ page, context }) => {
      const org = await seedOrg('palette-chooser');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      const { scriptId } = await seedLooks(page, org.orgId, ITEMS);

      await page.goto('/costume');
      await expect(page.getByTestId('palette-panel')).toBeVisible({ timeout: 15_000 });

      /*
       * THE DEFAULT IS THE FILM'S OWN. `ITEMS` specifies burgundy and black,
       * so the suggestion is a COUNT of what the writer wrote — which is why
       * it cannot be wrong, and why the reason says where it came from.
       */
      const suggestions = page.getByTestId('palette-suggestion');
      await expect(suggestions.first()).toBeVisible();
      await expect(
        suggestions.first(),
        'a swatch must carry its reason, not hide it behind a hover',
      ).toContainText('the script specifies this colour on');

      await page.getByTestId('palette-use-suggested').click();
      await expect(page.getByTestId('palette-row').first()).toBeVisible();
      await page.getByTestId('palette-save').click();

      /*
       * THE REFUSAL, IF THERE IS ONE, SAID OUT LOUD.
       *
       * The server names the word it refused. Asserting the notice is ABSENT
       * before asserting the rows are present means a failure reports the
       * reason rather than "element not found", which is the difference
       * between a debuggable failure and a puzzle.
       */
      await expect(page.getByTestId('palette-notice')).toHaveCount(0);

      // Saved and read back, so the assertion is about the database rather
      // than about local state that never left the browser.
      await expect(page.getByTestId('palette-conflicts')).toBeVisible();
      /*
       * PERSISTENCE ASSERTED BY IDENTITY, NOT BY RELOADING.
       *
       * A first version reloaded and looked for rows. It passed alone and
       * failed in the full run, because the page resolves "the current draft"
       * and the fixture reads `scripts[0]` — top-of-the-list, which is only
       * this test's script when no other test has uploaded one.
       *
       * The claim is that the palette SAVED and reads back. So it is read back
       * against the script this test uploaded, by id.
       */
      const stored = await page.evaluate(async (id) => {
        const r = await fetch(`/api/scripts/${id}/palette`);
        return await r.json() as {
          palette: { name: string; colours: { word: string; reason: string }[] } | null;
        };
      }, scriptId);
      expect(stored.palette, 'the palette did not persist').not.toBeNull();
      expect(stored.palette?.colours.length ?? 0).toBeGreaterThan(0);
      for (const c of stored.palette?.colours ?? []) {
        expect(c.reason, `"${c.word}" saved without a reason`).not.toBe('');
      }
    });

  test('typing a colour name keeps focus — several characters, not one',
    async ({ page, context }) => {
      /*
       * ── A TEST THAT TYPES ONE CHARACTER PASSES AGAINST THE BUG ──
       *
       * The list was keyed `${i}-${hex ?? word}`, so for a row with no hex the
       * key WAS the word. One keystroke changed the key, React unmounted the
       * row, and the input lost focus — the second character went nowhere.
       *
       * So this types a whole word in one go and asserts the whole word
       * arrived. A single-character assertion would have passed throughout.
       */
      const org = await seedOrg('palette-focus');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      await seedLooks(page, org.orgId, ITEMS);

      await page.goto('/costume');
      await expect(page.getByTestId('palette-panel')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('palette-add').click();

      const field = page.getByTestId('palette-word').last();
      await field.click();
      // Typed as keystrokes, not `fill`. `fill` sets the value in one
      // operation and would never have exercised the remount.
      await page.keyboard.type('oxblood');
      await expect(field, 'the input lost focus mid-word').toHaveValue('oxblood');
      await expect(
        field,
        'focus left the field, so the next keystroke would go nowhere',
      ).toBeFocused();

      /*
       * AND THE REASON FIELD TOO. It is a different element with the same
       * exposure — the row remounts around both.
       */
      const reason = page.getByTestId('palette-reason').last();
      await reason.click();
      await page.keyboard.type('the coat in the diner');
      await expect(reason).toHaveValue('the coat in the diner');
      await expect(reason).toBeFocused();
    });

  test('picking a colour resolves to a WORD, and the resolution is visible',
    async ({ page, context }) => {
      /*
       * THE RULE THAT DOES NOT BEND: the word is what gets stored and sent.
       * A prompt takes words, not hex.
       *
       * So the grid IS the vocabulary — every swatch is a term the proposer
       * already accepts — and the picker is an escape hatch that RESOLVES to a
       * term rather than storing a colour. The resolution is shown, because
       * silently renaming a designer's choice is the thing this whole feature
       * exists to avoid.
       */
      const org = await seedOrg('colour-picker');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      await seedLooks(page, org.orgId, ITEMS);

      await page.goto('/costume');
      await expect(page.getByTestId('palette-panel')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('palette-add').click();

      /*
       * NO WALL OF CHIPS. Nothing is listed until something is searched for —
       * forty-six chips is a thing to scan, not a control.
       */
      await expect(
        page.getByTestId('picker-swatch'),
        'the picker shows a wall of chips before anything is asked for',
      ).toHaveCount(0);

      // SEARCH FINDS ONE, and picking it writes the WORD into the field.
      await page.getByTestId('picker-search').last().fill('burgun');
      const swatches = page.getByTestId('picker-swatch');
      expect(await swatches.count(), 'search found nothing').toBeGreaterThan(0);
      const chosen = await swatches.first().getAttribute('title');
      await swatches.first().click();
      await expect(page.getByTestId('palette-word').last()).toHaveValue(chosen ?? '');

      /*
       * AND A MODIFIER IS NOT OFFERED. `muted` is in the DETECTION lexicon so
       * a prompt containing it can be caught; offering it as a colour to pick
       * is a modifier presented as a decision.
       */
      await page.getByTestId('picker-search').last().fill('muted');
      await expect(
        page.getByTestId('picker-swatch'),
        '`muted` is offered as a colour — the detection set has leaked into choice',
      ).toHaveCount(0);

      // Same for a duplicate spelling of a colour already on offer.
      await page.getByTestId('picker-search').last().fill('gray');
      await expect(
        page.getByTestId('picker-swatch'),
        '`gray` is offered beside `grey` — the same decision twice',
      ).toHaveCount(0);
      await page.getByTestId('picker-search').last().fill('grey');
      expect(await page.getByTestId('picker-swatch').count(), '`grey` should be offered')
        .toBeGreaterThan(0);
      await page.getByTestId('picker-search').last().fill('');

      /*
       * THE ESCAPE HATCH. A precise colour resolves to a term, and the term is
       * NAMED on screen before anything is stored.
       */
      // `fill` rather than setting `.value` and dispatching: React tracks the
      // value on the node, so a hand-dispatched event is ignored and the test
      // would fail against working code.
      await page.getByTestId('picker-input').last().fill('#7b3f00');
      const resolved = page.getByTestId('picker-resolved');
      await expect(resolved, 'the resolution was not shown').toBeVisible();
      const word = await page.getByTestId('picker-resolved-word').innerText();
      expect(word.length, 'it resolved to nothing').toBeGreaterThan(0);

      // Accepting it writes the WORD, never the hex.
      await page.getByTestId('picker-accept').click();
      const field = page.getByTestId('palette-word').last();
      await expect(field).toHaveValue(word);
      await expect(field, 'a hex reached the field the prompt reads')
        .not.toHaveValue(/^#/);
    });

  test('a designer can change a chosen colour, and the marker says they did',
    async ({ page, context }) => {
      const org = await seedOrg('choice-editor');
      await useSession(context, org);
      await setRates(org.orgId, org.projectId, org.userId);
      await openWorkspace(page);
      const { scriptId } = await seedLooks(page, org.orgId, ITEMS);

      const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
      try {
        /*
         * A palette, and a PROPOSED choice to edit over. The proposed source is
         * the thing the edit must replace — and once edited, no proposal may
         * ever overwrite it again.
         */
        const [user] = await sql<{ id: string }[]>`
          select user_id::text as id from memberships where org_id = ${org.orgId}::uuid limit 1`;
        const [pal] = await sql<{ id: string }[]>`
          insert into palettes (org_id, project_id, name, created_by)
          values (${org.orgId}::uuid, ${org.projectId}::uuid, 'Test',
                  ${user?.id ?? ''}::uuid) returning id::text`;
        for (const word of ['black', 'blue']) {
          await sql`
            insert into attribute_vocabulary (org_id, word, kind, added_by, source)
            values (${org.orgId}::uuid, ${word}, 'colour', ${user?.id ?? ''}::uuid, 'seed')
            on conflict do nothing`;
          await sql`
            insert into palette_colours (org_id, palette_id, word, role, reason)
            values (${org.orgId}::uuid, ${pal?.id ?? ''}::uuid, ${word}, 'key',
                    'because the precinct is dark')`;
        }
        /*
         * SEEDED AGAINST THE CHANGE, not the span (migration 0064). The anchor
         * is the look's own first scene key — the same value the server derives
         * — so a fixture cannot drift onto a shape production cannot store.
         */
        const keys = await sql<{ costume_key: string; change_key: string }[]>`
          select distinct costume_key, 'c:' || "character" || ':' || scene_keys[1] as change_key
          from costume_looks
          where script_id = ${scriptId}::uuid and is_current`;
        for (const { change_key } of keys) {
          await sql`
            insert into garment_choices (
              org_id, script_id, change_key, aggregation_key, chosen, chosen_source, state
            ) values (
              ${org.orgId}::uuid, ${scriptId}::uuid, ${change_key}, 'shirt',
              ${sql.json([{ kind: 'colour', word: 'black' }])}, 'proposed', 'chosen'
            )`;
        }
      } finally {
        await sql.end({ timeout: 5 });
      }

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('budget-open').first().click();

      const marker = page.getByTestId('record-choice-mark');
      await expect(marker.first()).toBeVisible();
      await expect(
        marker.first(),
        'a proposed choice must not claim to have been edited',
      ).not.toContainText('edited');

      await page.getByTestId('choice-edit').first().click();
      await expect(page.getByTestId('choice-editor')).toBeVisible();
      /*
       * THE SWATCH CARRIES THE PALETTE'S REASON. A designer picking a colour
       * should see why it is in the palette at the moment of picking it.
       */
      await expect(page.getByTestId('choice-swatch').first())
        .toHaveAttribute('title', /because the precinct/);

      await page.getByTestId('choice-swatch').filter({ hasText: 'blue' }).first().click();

      /*
       * THE PROVENANCE MARKER, WHICH IS THE POINT.
       *
       * `user_edited` is what makes a designer's decision outrank the model's
       * permanently — the proposal path refuses to write over it in the INSERT
       * itself. Before this control existed the banner had been seen once, by
       * hand, on one garment.
       */
      await expect(
        page.getByTestId('record-choice-mark').filter({ hasText: 'edited' }).first(),
        'the edit did not set the user-edited provenance',
      ).toBeVisible({ timeout: 15_000 });
    });
});
