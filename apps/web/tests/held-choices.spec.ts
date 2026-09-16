/**
 * A CHANGE THAT IS HOLDING CHOICES MUST NOT READ LIKE ONE THAT NEVER HAD ANY.
 *
 * ── WHY THIS EXISTS ──
 *
 * "no outfit described yet" was TRUE while a costume split destroyed the
 * garment choices along with the look. Migration 0064 stopped it destroying
 * them — the half that keeps the change keeps its choices — and the same
 * sentence became a lie by standing still. Fixing what is stored turned a
 * correct message false, and nothing on screen would have caught it: the words
 * did not change, so no test that read them failed.
 *
 * So the discrimination is the assertion. Two costumes, both with no look:
 *
 *   heldChoices > 0   holding a designer's decisions
 *   heldChoices === 0 a genuinely new change, holding nothing
 *
 * They must not render the same string, and the second must not claim to be
 * holding anything.
 *
 * ── AND THE NEGATIVE ──
 *
 * No string anywhere may say the choices were LOST. That is the failure this
 * whole line of work removed, and copy is where it would come back — a sentence
 * written by somebody who remembers the old behaviour is indistinguishable, at
 * review, from one describing the new.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, setRates, useSession, OWNER_URL, } from './fixtures';

/** Sentences that would claim the choices are gone. None may appear. */
const CLAIMS_LOSS = [
  /choices? (?:were |are |have been )?lost/i,
  /choices? (?:were |are |have been )?discarded/i,
  /choices? (?:were |are |have been )?deleted/i,
  /lost your choices/i,
  /start again/i,
];

test.describe('a change that is holding choices says so', () => {
  test('held and not-held read differently, and neither claims a loss', async ({
    page, context,
  }) => {
    const org = await seedOrg('held-choices');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await setRates(org.orgId, org.projectId, org.userId);

    /*
     * SEED THE CHOICE AT THE ANCHOR THE SPLIT WILL LAND ON.
     *
     * Not an arbitrary span: the first continuity question is what the first
     * split control answers, and after that split the FIRST half keeps that
     * question's change anchor. Seeding anywhere else would leave the held
     * branch below untaken, and the test would pass having exercised only the
     * empty case that the second test already covers.
     */
    const idSql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let scriptId = '';
    try {
      const [row] = await idSql<{ id: string }[]>`
        select id::text from scripts where org_id = ${org.orgId}::uuid limit 1`;
      scriptId = row?.id ?? '';
    } finally {
      await idSql.end({ timeout: 5 });
    }
    expect(scriptId, 'no script to work from').not.toBe('');

    const anchor = await page.evaluate(async (id: string) => {
      const cont = await (await fetch(`/costumeai/api/scripts/${id}/continuity`)).json() as
        { questions?: { costumeKey: string }[] };
      const target = cont.questions?.[0]?.costumeKey;
      if (target === undefined) return '';
      const bud = await (await fetch(`/costumeai/api/scripts/${id}/budget`)).json() as
        { costumes?: { id: string; changeKey?: string }[] };
      return bud.costumes?.find((c) => c.id === target)?.changeKey ?? '';
    }, scriptId);
    expect(anchor, 'no continuity question to split, or it carries no anchor').toMatch(/^c:.+:[pma]:/);

    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`
        insert into garment_choices (org_id, script_id, change_key, aggregation_key,
                                     chosen, chosen_source, state)
        values (${org.orgId}::uuid, ${scriptId}::uuid, ${anchor}, 'shirt',
                ${sql.json([{ kind: 'colour', word: 'oxblood' }] as never)},
                'user_edited', 'chosen')`;
    } finally {
      await sql.end({ timeout: 5 });
    }

    await page.goto(at('/costume'));
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });

    /*
     * THE SURFACE A DESIGNER ACTUALLY READS AFTER A SPLIT.
     *
     * Not the `not_described` strings in the worklist and the not-costed list:
     * `estimate.ts` no longer emits that reason at all ("EVERY COSTUME IS
     * COSTED. THAT IS THE CHANGE."), so both are unreachable today and a test
     * driving them would assert against dead code. The live sentence is the
     * quote block, which appears the moment a boundary operation leaves
     * costumes without a look.
     */
    const splitButton = page.getByTestId('continuity-split').first();
    await expect(splitButton, 'no split control — nothing produces the quote block')
      .toBeVisible({ timeout: 15_000 });
    await splitButton.click();

    const quote = page.getByTestId('look-quote');
    await expect(quote, 'the split must leave costumes with no outfit')
      .toBeVisible({ timeout: 20_000 });

    /*
     * NON-VACUITY. The discrimination below is meaningless unless the split
     * actually left a change holding something.
     */
    /*
     * REQUIRED, NOT OPTIONAL. A choice was seeded at the anchor this split
     * lands on, so the note must be here; an `if` around it would let the test
     * pass having taken the empty branch and checked nothing this test exists
     * for.
     */
    const heldNote = page.getByTestId('quote-held');
    await expect(heldNote, 'a choice was seeded at this anchor; the note must render')
      .toBeVisible({ timeout: 15_000 });
    await expect(heldNote).toHaveAttribute('data-held', '1');
    await expect(quote, 'a change holding choices must say what it holds')
      .toContainText(/still holding 1 garment choice\b/);

    /*
     * THE NEGATIVE, over the whole page: no string may say the choices were
     * lost. That is the failure this line of work removed, and copy is where it
     * would come back.
     */
    const body = await page.locator('body').innerText();
    expect(body.trim().length, 'the page rendered nothing to scan').toBeGreaterThan(200);
    for (const pattern of CLAIMS_LOSS) {
      expect(body, `a string claims the choices were lost — matched ${pattern}`)
        .not.toMatch(pattern);
    }
  });

  test('the held note is keyed off the count, and says nothing when it is zero', async ({
    page, context,
  }) => {
    /*
     * THE OTHER HALF OF THE DISCRIMINATION, with no choice seeded at all: a
     * split here leaves two changes neither of which holds anything, and the
     * block must be silent about holding rather than say "0".
     */
    const org = await seedOrg('held-choices-none');
    await useSession(context, org);
    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await setRates(org.orgId, org.projectId, org.userId);

    await page.goto(at('/costume'));
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    const splitButton = page.getByTestId('continuity-split').first();
    await expect(splitButton).toBeVisible({ timeout: 15_000 });
    await splitButton.click();

    const quote = page.getByTestId('look-quote');
    await expect(quote).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('quote-held'), 'nothing is held; no note may render')
      .toHaveCount(0);
    await expect(quote, 'a change holding nothing must not claim to hold')
      .not.toContainText(/still holding/);
  });
});
