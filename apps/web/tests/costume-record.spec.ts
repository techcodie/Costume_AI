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

import { expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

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
 * Seed a look for EVERY costume, and return them.
 *
 * Not just the first: the table is ordered by evidence, so the API's array
 * index is not the row index — seeding one costume and clicking `nth(index)`
 * opened a different one, which is how this was found. Seeding all of them
 * removes the coupling between the fixture and the sort order entirely.
 */
async function seedLooks(
  page: import('@playwright/test').Page,
  orgId: string,
  items: { item: string; layer: string; worn: boolean }[],
): Promise<{ scriptId: string; count: number }> {
  const scriptId = await page.evaluate(async () => {
    const r = await fetch('/api/drafts');
    return (await r.json() as { scripts: { id: string }[] }).scripts[0]?.id ?? '';
  });
  const costumes = await page.evaluate(async (id) => {
    const r = await fetch(`/api/scripts/${id}/budget`);
    const body = await r.json() as {
      costumes: { id: string; character: string; sceneKeys: string[] }[];
    };
    return body.costumes;
  }, scriptId);
  expect(costumes.length, 'no costumes derived — nothing to summarise').toBeGreaterThan(0);

  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    for (const c of costumes) {
      await sql`
        insert into costume_looks (
          org_id, script_id, costume_key, "character", scene_keys, items,
          provider, model, prompt_version, status, is_current
        ) values (
          ${orgId}, ${scriptId}::uuid, ${c.id}, ${c.character},
          ${c.sceneKeys}, ${sql.json(items)},
          'seeded', 'seeded-1', 'look-v5', 'ok', true
        )`;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  return { scriptId, count: costumes.length };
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

  test('the prompt is editable, starts from the server\u2019s text, and is capped',
    async ({ page, context }) => {
      /*
       * The box a user edits is the text that will be SENT and STORED. It is
       * fetched from the server rather than rebuilt here, because a second
       * copy of the template is the one thing this feature must not have.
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

      const editor = page.getByTestId('prompt-editor');
      await expect(editor).toBeVisible();
      await editor.locator('summary').click();

      const field = page.getByTestId('prompt-field');
      await expect(field).toBeVisible();
      // The SERVER's template, so an edit starts from what would be sent.
      await expect(field, 'the box must be filled from the server, not left blank')
        .toHaveValue(/Black leather belt/);
      await expect(page.getByTestId('prompt-count')).toContainText(/generated from the record/);

      await field.fill('a hand written prompt for this belt');
      await expect(
        page.getByTestId('prompt-count'),
        'once changed it must say so — the record no longer describes it',
      ).toContainText(/edited/);

      // Back to the generated text, so an edit is reversible without a reload.
      await page.getByTestId('prompt-reset').click();
      await expect(field).toHaveValue(/Black leather belt/);

      /*
       * THE CAP STOPS THE REQUEST BEFORE IT IS MADE. The database enforces it
       * too — a limit that lives only in a route is one the next caller does
       * not have — but a user should not spend a round trip to learn it.
       */
      await field.fill('x'.repeat(4001));
      await expect(page.getByTestId('prompt-too-long')).toBeVisible();
      await expect(
        page.getByTestId('garment-generate'),
        'generation must be refused while the prompt is over the cap',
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
       * The per-garment list is unchanged beside it: the whole-costume action
       * is a different request, not a replacement for them.
       */
      await expect(page.getByTestId('garment-row')).toHaveCount(ITEMS.length);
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
