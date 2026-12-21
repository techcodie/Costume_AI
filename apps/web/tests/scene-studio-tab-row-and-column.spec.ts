/**
 * SCENE STUDIO'S TAB ROW AND RIGHT-HAND COLUMN (preview36 7052–7061 and
 * 7418–7452), offered for Ritik's review.
 *
 * Every tab and quick action is found by its key, never by position; the
 * design's order is asserted once, as the list of labels, because the order IS
 * the claim there. Every figure is written by this file and asserted against
 * the arithmetic beside it. The first touch of anything that arrives with a
 * fetch is an auto-retrying expect.
 */
import { createHash } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import {
  OWNER_URL, expectBreakdown, expectation, fixturePath, pageReady, seedOrg, seedWarnedScript, useSession, type Seeded,
} from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

/** A second draft with one scene, `minutesAgo` old: the drafts list is newest first, so an older one does not open. */
async function seedDraft(org: Seeded, label: string, minutesAgo: number): Promise<string> {
  return withSql(async (sql) => {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (
        org_id, project_id, filename, sha256, source_format, parser_version,
        page_count, scene_count, parse_profile, warnings, status, created_at
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, ${`${label}.fountain`},
        ${createHash('sha256').update(`${label}-${org.projectId}`).digest('hex')}, 'fountain', '0.1.0', 1, 1,
        ${sql.json({
          style: 'intext', confidence: 0.9, hasSceneNumbers: false, isShootingScript: false,
          candidateCounts: { intext: 1, custom: 0, numbered: 0, scene_keyword: 0, none: 0 },
        } as never)},
        ${sql.json([] as never)}, 'ready', now() - make_interval(mins => ${minutesAgo})
      ) returning id`;
    const scriptId = script?.id ?? '';
    await sql`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, display_number,
        fingerprint, slug_fingerprint, slug_occurrence, slug, int_ext, location_parts,
        time_of_day, body, boundary_rule_id, eighths, eighths_source,
        page_start, page_end, printed_page_start
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, ${scriptId}::uuid, 0, 1000, null,
        ${`dfp-${label}`}, 'dsfp', 0, 'INT. GENERATOR ROOM - NIGHT', 'INT', ${sql.array(['GENERATOR ROOM'])},
        'NIGHT', 'body', 'slug.intext.v1', 8, 'measured', 1, 1, null
      )`;
    return scriptId;
  });
}

/** The production's allocated costume budget: its rate card's total, in minor units (paise). */
async function allocate(org: Seeded, totalMinor: number): Promise<void> {
  await withSql((sql) => sql`
    insert into rate_cards (org_id, project_id, version, currency, costume_principal, costume_supporting, costume_incidental,
      principal_count, buffer_bps, total_budget, created_by)
    values (${org.orgId}, ${org.projectId}, 1, 'INR', 600000, 250000, 80000, 1, 1000, ${totalMinor}, ${org.userId}::uuid)`);
}

/** An invoice recorded on a script's budget; a reason makes it a voided one, which is paid by nobody. */
async function pay(org: Seeded, scriptId: string, amountMinor: number, voided: string | null = null): Promise<void> {
  await withSql((sql) => sql`
    insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by, voided_reason)
    values (${org.orgId}, ${scriptId}, 'c:VESNA:p:k1', ${amountMinor}, 'INR', current_date, ${org.userId}::uuid, ${voided})`);
}

const tab = (page: Page, key: string) => page.locator(`[data-testid="sstudio-tab"][data-tab="${key}"]`);
const action = (page: Page, key: string) => page.locator(`[data-testid="sstudio-quick-action"][data-action="${key}"]`);

async function openStudio(page: Page): Promise<void> {
  await page.goto('/scene');
  await pageReady(page);
  await expect(page.locator('[data-testid="scene-studio"][data-hydrated="true"]')).toBeVisible();
}

test('the tab row: the design’s eight, in its order, each opening its page for this production and the script on screen', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-row');
  const { scriptId } = await seedWarnedScript(org);
  await withSql(async (sql) => {
    /* Three characters with a cue in the script's first scene — the parser's own link — and a fourth that only an
       earlier reading named: a row with no scene, as a re-read leaves it. The figure counts the script's three. */
    const [scene] = await sql<{ id: string }[]>`select id from scenes where script_id = ${scriptId}::uuid and scene_index = 0`;
    for (const [normalized, name] of [['VESNA', 'Vesna'], ['DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic'], ['ALEXEI', 'Alexei']] as const) {
      const [row] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, ${normalized}, ${name}) returning id`;
      await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, extensions, line_count, first_line_index, joint_cues, source)
                values (${org.orgId}, ${scene?.id ?? ''}::uuid, ${row?.id ?? ''}::uuid, ${normalized}, true, true, ${sql.array([] as string[])}, 1, 0, ${sql.array([] as string[])}::text[], 'parser')`;
    }
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'NADIA', 'Nadia')`;
  });
  await openStudio(page);

  const row = page.getByTestId('sstudio-tabs');
  await expect(row).toHaveAttribute('data-script', scriptId);
  await expect(page.getByTestId('sstudio-tab')).toHaveCount(8);
  await expect(row.getByTestId('sstudio-tab-label'))
    .toHaveText(['Characters', 'Cost Table', 'Budget Calc', 'Tailors', 'Sizes', 'Moodboard', 'Shot Flow', 'Report']);

  const s = encodeURIComponent(scriptId);
  const expected: Record<string, string> = {
    characters: '/characters',
    cost: `/costume?script=${s}`,
    budget: `/budget/plan?script=${s}`,
    tailors: `/projects/${org.projectId}/tailors`,
    sizes: '/measurements',
    moodboard: '/moodboards',
    flow: `/scene/flow?script=${s}`,
    report: `/breakdown/print/scene?script=${s}`,
  };
  for (const [key, href] of Object.entries(expected)) {
    await expect(tab(page, key), `the ${key} tab`).toHaveAttribute('href', href);
  }

  // The three the script names, not the fourth row: the figure beside Characters and Sizes, and nowhere else.
  await expect(tab(page, 'characters').getByTestId('sstudio-tab-count')).toHaveText('3');
  await expect(tab(page, 'sizes').getByTestId('sstudio-tab-count')).toHaveText('3');
  for (const key of ['cost', 'budget', 'tailors', 'moodboard', 'flow', 'report']) {
    await expect(tab(page, key).getByTestId('sstudio-tab-count'), `no count on ${key}`).toHaveCount(0);
  }
  // The studio is none of the eight, so none is drawn as the current page.
  await expect(row.locator('[aria-current]')).toHaveCount(0);

  await tab(page, 'flow').click();
  await expect(page).toHaveURL(new RegExp(`/scene/flow\\?script=${scriptId}$`));
});

test('Budget Overview: what was paid on the plan against the production’s costume budget; the quick actions open real things', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-budget');
  const { scriptId } = await seedWarnedScript(org);
  // ₹5,000 allocated. ₹1,000 + ₹500 paid; ₹9,999 entered and voided, which nobody paid.
  await allocate(org, 500_000);
  await pay(org, scriptId, 100_000);
  await pay(org, scriptId, 50_000);
  await pay(org, scriptId, 999_900, 'entered twice');
  await openStudio(page);

  const card = page.getByTestId('sstudio-budget');
  await expect(card).toHaveAttribute('data-state', 'figures');
  await expect(card).toHaveAttribute('data-script', scriptId);
  // The plan is the script's: named by its file, as seedWarnedScript wrote it.
  await expect(page.getByTestId('sstudio-budget-for')).toHaveText('Plan for revised-pages.pdf');
  const bullet = page.getByTestId('sstudio-budget-bullet');
  await expect(bullet).toContainText('Paid so far');
  // ₹1,500 of ₹5,000 is 30%, inside the allocation.
  await expect(bullet).toContainText('₹1,500 of ₹5,000 allocated');
  await expect(bullet).toContainText('30% of the allocation');
  await expect(bullet).toHaveAttribute('data-state', 'within');
  await expect(page.getByTestId('sstudio-budget-open')).toHaveAttribute('href', `/budget/plan?script=${encodeURIComponent(scriptId)}`);
  // The overview sits under the scene now (sir, 10 December); the column carries no money, and no model's advice.
  await expect(page.getByTestId('sstudio-side').getByTestId('sstudio-budget')).toHaveCount(0);
  await expect(page.getByTestId('sstudio-side')).not.toContainText(/scene\s*\d/i);
  await expect(page.getByTestId('sstudio-side')).not.toContainText('AI Recommendations');

  // Four quick actions, by key; "+ Add to Moodboard" is not one of them.
  await expect(page.getByTestId('sstudio-quick-action')).toHaveCount(4);
  // Full width, the label at the left, as the design's `.quick button` draws them.
  await expect(action(page, 'report')).toHaveCSS('justify-content', 'flex-start');
  await expect(action(page, 'report')).toHaveAttribute('href', `/breakdown/print/scene?script=${encodeURIComponent(scriptId)}`);
  await expect(action(page, 'report')).toHaveText(/Preview Report/);
  await expect(action(page, 'moodboard')).toHaveAttribute('href', '/moodboards');
  await expect(action(page, 'moodboard')).toHaveText(/Open Moodboard/);
  await expect(action(page, 'share')).toHaveAttribute('href', '/discussion');
  await expect(action(page, 'share')).toHaveText(/Share with Team/);
  await expect(page.getByTestId('sstudio-quick')).not.toContainText('Add to Moodboard');
  await expect(action(page, 'quote')).toHaveText(/Request Tailor Quote/);
  await action(page, 'quote').click();
  await expect(page).toHaveURL(new RegExp(`/tailor-requests\\?new=1&project=${org.projectId}$`));
  await expect(page.getByTestId('new-request')).toBeVisible();
  await expect(page.getByTestId('trq-filter-project')).toBeVisible();
});

test('Budget Overview: paid over the allocation says so, and by how much', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-over');
  const { scriptId } = await seedWarnedScript(org);
  // ₹1,000 allocated, ₹1,500 paid: over by ₹500.
  await allocate(org, 100_000);
  await pay(org, scriptId, 150_000);
  await openStudio(page);
  const bullet = page.getByTestId('sstudio-budget-bullet');
  await expect(bullet).toHaveAttribute('data-state', 'over');
  await expect(bullet).toContainText('₹1,500 of ₹1,000 allocated');
  await expect(bullet).toContainText('⚠ Over by ₹500');
});

test('Budget Overview: no script, no plan and no allocation each say so — none is a zero', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-empty');
  // A fresh production: nothing uploaded, so no scene and no overview under one — not an overview of zeros.
  await openStudio(page);
  const card = page.getByTestId('sstudio-budget');
  await expect(page.getByTestId('empty')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('sstudio-budget-bullet')).toHaveCount(0);
  // The row still opens every page; with no script there is none to carry.
  await expect(page.getByTestId('sstudio-tabs')).toHaveAttribute('data-script', '');
  await expect(tab(page, 'cost')).toHaveAttribute('href', '/costume');
  await expect(tab(page, 'report')).toHaveAttribute('href', '/breakdown/print/scene');
  // A fresh production has no characters: the figure is a real 0, read, and shown.
  await expect(tab(page, 'characters').getByTestId('sstudio-tab-count')).toHaveText('0');

  // A script, and no plan of any kind.
  const { scriptId } = await seedWarnedScript(org);
  await openStudio(page);
  await expect(card).toHaveAttribute('data-state', 'no-plan');
  await expect(card).toContainText('No budget plan yet.');
  await expect(page.getByTestId('sstudio-budget-open')).toHaveAttribute('href', `/budget/plan?script=${encodeURIComponent(scriptId)}`);
  await expect(page.getByTestId('sstudio-budget-open')).toHaveText('Make a budget plan →');

  // A rupee plan with ₹50 paid and no allocation.
  await withSql((sql) => sql`insert into budget_plans (script_id, org_id, currency, updated_by) values (${scriptId}, ${org.orgId}, 'INR', ${org.userId}::uuid)`);
  await pay(org, scriptId, 5_000);
  await openStudio(page);
  await expect(card).toHaveAttribute('data-state', 'no-allocation');
  await expect(page.getByTestId('sstudio-budget-paid')).toHaveText('₹50');
  await expect(card).toContainText('No costume budget allocated yet.');
  await expect(page.getByTestId('sstudio-budget-bullet')).toHaveCount(0);
});

test('Budget Overview: a failed read says it failed, and draws no figure', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-unread');
  const { scriptId } = await seedWarnedScript(org);
  await allocate(org, 500_000);
  await pay(org, scriptId, 150_000);
  await page.route('**/api/scripts/*/budget-plan', (route) => route.fulfill({ status: 500, body: '{"error":"down"}' }));
  await openStudio(page);
  const card = page.getByTestId('sstudio-budget');
  await expect(card).toHaveAttribute('data-state', 'unreadable');
  await expect(page.getByTestId('sstudio-budget-unreadable')).toHaveText('The budget could not be read. Reload to try again.');
  await expect(page.getByTestId('sstudio-budget-bullet')).toHaveCount(0);
  await expect(card).not.toContainText('₹');
});

test('the row and the column follow the script on screen: a draft switch, then an upload', async ({ page, context }) => {
  const org = await signedIn(context, 'sst-follow');
  const { scriptId: newer } = await seedWarnedScript(org);
  const older = await seedDraft(org, 'SCRIPT-A', 60);
  // One production budget of ₹5,000; ₹1,500 paid on the newer draft's plan, ₹700 on the older one's.
  await allocate(org, 500_000);
  await pay(org, newer, 150_000);
  await pay(org, older, 70_000);
  await openStudio(page);

  const row = page.getByTestId('sstudio-tabs');
  const card = page.getByTestId('sstudio-budget');
  // Which script, by identity, before any figure: the newest draft opens.
  await expect(row).toHaveAttribute('data-script', newer);
  await expect(card).toHaveAttribute('data-script', newer);
  await expect(card).toHaveAttribute('data-state', 'figures');

  await page.getByTestId('draft-select').selectOption(older);
  await expect(row).toHaveAttribute('data-script', older);
  await expect(card).toHaveAttribute('data-script', older);
  await expect(tab(page, 'cost')).toHaveAttribute('href', `/costume?script=${older}`);
  await expect(action(page, 'report')).toHaveAttribute('href', `/breakdown/print/scene?script=${older}`);
  await expect(page.getByTestId('sstudio-budget-for')).toHaveText('Plan for SCRIPT-A.fountain');
  await expect(page.getByTestId('sstudio-budget-bullet')).toContainText('₹700 of ₹5,000 allocated');

  // And back: each draft's plan carries its own paid figure against the one production budget.
  await page.getByTestId('draft-select').selectOption(newer);
  await expect(card).toHaveAttribute('data-script', newer);
  await expect(page.getByTestId('sstudio-budget-for')).toHaveText('Plan for revised-pages.pdf');
  await expect(page.getByTestId('sstudio-budget-bullet')).toContainText('₹1,500 of ₹5,000 allocated');

  /*
   * AN UPLOAD IS NOT WRITTEN INTO THE ADDRESS by the studio (the switches
   * above were), so following the URL would leave the row on the newer draft.
   * It follows the studio instead: to the very script the studio's own views
   * carry.
   */
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('fountain-standard.fountain'));
  await expectBreakdown(page);
  // The count the corpus expects for that file — not the two-scene draft's, which was on screen before.
  const { scenes } = await expectation('fountain-standard');
  expect(scenes.length, 'the fixture is not two scenes long, so its count tells it from the draft before').not.toBe(2);
  await expect(page.getByTestId('scene-count')).toContainText(`${scenes.length} scenes`, { timeout: 60_000 });
  const studioCostume = page.locator('[data-testid="scene-tab"][data-tab="costume"]');
  await expect(studioCostume).toHaveAttribute('href', /^\/costume\?script=[0-9a-f-]{36}$/);
  await expect(studioCostume).not.toHaveAttribute('href', `/costume?script=${newer}`);
  const uploaded = ((await studioCostume.getAttribute('href')) ?? '').replace('/costume?script=', '');
  expect([newer, older], 'the upload is a new draft').not.toContain(uploaded);
  await expect(row).toHaveAttribute('data-script', uploaded);
  await expect(tab(page, 'cost')).toHaveAttribute('href', `/costume?script=${uploaded}`);
  await expect(card).toHaveAttribute('data-script', uploaded);
  // The production's budget, and nothing paid yet on the new draft's plan.
  await expect(page.getByTestId('sstudio-budget-bullet')).toContainText('₹0 of ₹5,000 allocated');
});

test('the column sits beside the studio only where the studio keeps its width; at 320px nothing scrolls sideways', async ({ page, context }) => {
  await signedIn(context, 'sst-layout');
  const studio = page.getByTestId('scene-studio');
  const side = page.getByTestId('sstudio-side');
  const row = page.getByTestId('sstudio-tabs');
  const boxes = async () => {
    await expect(side).toBeVisible();
    await expect(page.getByTestId('approval-card')).toBeVisible();
    await expect(page.getByTestId('sstudio-quick')).toBeVisible();
    const [a, b, r, approval, quick] = await Promise.all([
      studio.boundingBox(), side.boundingBox(), row.boundingBox(),
      page.getByTestId('approval-card').boundingBox(), page.getByTestId('sstudio-quick').boundingBox(),
    ]);
    if (a === null || b === null || r === null || approval === null || quick === null) throw new Error('a part of the page has no box');
    return { studio: a, side: b, row: r, approval, quick };
  };
  /** Quick Actions under the director's approval, as the design's column stacks its cards. */
  const stacked = (at: Awaited<ReturnType<typeof boxes>>): boolean => at.quick.y >= at.approval.y + at.approval.height;

  /*
   * A breakdown the current parser made, by uploading — the page a person sees
   * after an upload. (A seeded row from an older parser also shows the studio's
   * stale-parse banner, which is not this change's; see the build log.)
   */
  await page.setViewportSize({ width: 1700, height: 1000 });
  await openStudio(page);
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('fountain-standard.fountain'));
  await expectBreakdown(page);

  /*
   * 1700px: beside. The studio's scene panel splits into two columns from
   * 1280px, where the studio is 968px wide; beside the column it must keep that.
   */
  let at = await boxes();
  expect(at.side.x, 'at 1700px the column is to the right of the studio').toBeGreaterThanOrEqual(at.studio.x + at.studio.width);
  expect(at.studio.width, 'at 1700px the studio keeps the width it has at 1280px').toBeGreaterThanOrEqual(968);
  expect(Math.round(at.side.width)).toBe(320);
  expect(stacked(at), 'at 1700px the two cards stack in the column').toBe(true);

  // 1600px: under the studio, which keeps the whole width; there the two cards share a row.
  await page.setViewportSize({ width: 1600, height: 1000 });
  at = await boxes();
  expect(at.side.y, 'at 1600px the column is under the studio').toBeGreaterThanOrEqual(at.studio.y + at.studio.height);
  expect(stacked(at), 'at 1600px the two cards share a row').toBe(false);
  expect(at.quick.x, 'at 1600px Quick Actions sit to the right of the approval card').toBeGreaterThanOrEqual(at.approval.x + at.approval.width);

  // 320px: under the studio, the tab row wraps inside the window, and the page never scrolls sideways.
  await page.setViewportSize({ width: 320, height: 800 });
  at = await boxes();
  expect(at.side.y, 'at 320px the column is under the studio').toBeGreaterThanOrEqual(at.studio.y + at.studio.height);
  expect(stacked(at), 'at 320px the two cards stack').toBe(true);
  await expect(page.getByTestId('sstudio-tab')).toHaveCount(8);
  for (const [name, box] of [['the tab row', at.row], ['the column', at.side]] as const) {
    expect(box.x, `${name} starts inside the window`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${name} ends inside the 320px window`).toBeLessThanOrEqual(320);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow on /scene at 320px').toBeLessThanOrEqual(0);
});
