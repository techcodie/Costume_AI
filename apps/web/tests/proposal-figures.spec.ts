/**
 * THE PROPOSAL, COMPLETED (Update 5, Prompt 13e) — the figures Update 4 left
 * out, on a script the parser really read, in a fresh organisation.
 *
 * What is asserted: a character's cost is the budget plan's lines tagged to
 * them, each currency its own amount — ₹ and $ side by side, never added; a
 * character with no lines says so by name; the scenes section counts the looks
 * and garments and lists the looks made for each scene; "To review" lists
 * every look not yet approved. Every expectation is read from the database or
 * the API, by identity, never from the screen.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function upload(page: Page): Promise<void> {
  await page.goto('/scene');
  await pageReady(page);
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

test('cost per character never adds two currencies; scenes carry their looks; to review lists what is not approved', async ({ page, context }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('proposal-figures');
  await useSession(context, org);
  await upload(page);
  const [script] = await withOwner((sql) => sql<{ id: string }[]>`select id from scripts where project_id = ${org.projectId}::uuid`);
  const scriptId = script?.id ?? '';
  expect(scriptId).not.toBe('');

  // The plan's costume changes, from the API; the lead is the first change's cue.
  const plan = await page.request.get(`/api/scripts/${scriptId}/budget-plan`);
  expect(plan.status(), await plan.text()).toBe(200);
  const costumes = ((await plan.json()) as { costumes: { changeKey: string; character: string }[] }).costumes;
  const cues = [...new Set(costumes.map((c) => c.character))];
  expect(cues.length, 'the fixture needs two characters with costumes').toBeGreaterThanOrEqual(2);
  const leadKey = costumes.find((c) => c.character === cues[0])?.changeKey ?? '';
  const roster = await withOwner((sql) => sql<{ id: string; normalized: string; canonical_name: string }[]>`
    select id, normalized, canonical_name from characters where project_id = ${org.projectId}::uuid`);
  const lead = roster.find((c) => c.normalized.toUpperCase() === (cues[0] ?? '').toUpperCase());
  const quiet = roster.find((c) => !cues.slice(0, 1).map((x) => x.toUpperCase()).includes(c.normalized.toUpperCase()));
  expect(lead, 'the lead is on the roster').toBeDefined();
  expect(quiet, 'another character is on the roster').toBeDefined();

  // ₹1,000 through the plan, and $25 on the same costume, written as data.
  expect((await page.request.put(`/api/scripts/${scriptId}/budget-plan`, { data: { currency: 'INR' } })).status()).toBe(200);
  const line = await page.request.post(`/api/scripts/${scriptId}/budget-lines`, {
    data: { changeKey: leadKey, category: 'material', description: 'Cotton', quantity: 2, unit: 'm', unitRateMinor: 50000 },
  });
  expect(line.status(), await line.text()).toBe(201);
  const [scene] = await withOwner(async (sql) => {
    await sql`insert into budget_lines (org_id, script_id, change_key, category, description, quantity, unit, unit_rate_minor, currency, created_by)
      values (${org.orgId}::uuid, ${scriptId}::uuid, ${leadKey}, 'tailoring', 'Stitching, billed abroad', 1, 'pc', 2500, 'USD', ${org.userId}::uuid)`;
    return sql<{ fingerprint: string }[]>`select fingerprint from scenes where script_id = ${scriptId}::uuid order by scene_index limit 1`;
  });
  const sceneKey = `p:${scene?.fingerprint ?? ''}`;
  const [made, plain] = await withOwner(async (sql) => {
    const a = await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, scene_key, name, config)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${lead?.id ?? ''}::uuid, ${sceneKey}, 'Ivory greatcoat',
              ${JSON.stringify({ components: { top: 'Shirt', outerwear: 'Greatcoat' }, accessories: ['Scarf'] })}::text::jsonb) returning id`;
    const b = await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${lead?.id ?? ''}::uuid, 'Undress uniform') returning id`;
    return [a[0]?.id ?? '', b[0]?.id ?? ''];
  });

  await page.goto(`/projects/${org.projectId}/proposal`);
  await expect(page.getByTestId('proposal-document')).toBeVisible();
  const leadCard = page.locator(`[data-testid="proposal-character"][data-character="${lead?.id ?? ''}"]`);
  // Two currencies, two amounts: never one total.
  await expect(leadCard.getByTestId('proposal-character-cost')).toHaveText('Budget plan: ₹1,000 · $25');
  await expect(leadCard.getByTestId('proposal-character-counts')).toContainText('2 looks · 3 garments');
  const quietCard = page.locator(`[data-testid="proposal-character"][data-character="${quiet?.id ?? ''}"]`);
  await expect(quietCard.getByTestId('proposal-character-cost')).toHaveText(`No budget lines tagged to ${quiet?.canonical_name ?? ''}`);

  // The scenes: the counts, and the look made for the first scene, by its key.
  await expect(page.getByTestId('proposal-kpi-looks')).toHaveText('2');
  await expect(page.getByTestId('proposal-kpi-garments')).toHaveText('3');
  const first = page.locator(`[data-testid="proposal-scene"][data-scene="${sceneKey}"]`);
  await expect(first.getByTestId('proposal-scene-looks')).toHaveAttribute('data-looks', '1');
  await expect(first.getByTestId('proposal-scene-looks')).toContainText('Ivory greatcoat');
  await expect(first.getByTestId('proposal-scene-looks')).toContainText('3 garments');

  // To review: both looks, neither approved, by their ids.
  await expect(page.getByTestId('proposal-kpi-review')).toHaveText('2');
  const review = page.getByTestId('proposal-to-review');
  await expect(review.getByTestId('proposal-review-look')).toHaveCount(2);
  await expect(review.locator(`[data-testid="proposal-review-look"][data-costume="${made}"]`)).toContainText('Waiting for notes');
  await expect(review.locator(`[data-testid="proposal-review-look"][data-costume="${plain}"]`)).toContainText('Undress uniform');
});
