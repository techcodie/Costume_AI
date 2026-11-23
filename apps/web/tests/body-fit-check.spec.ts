/**
 * SIZE MATCH AND FIT CHECK, UNDER THE BODY VIEW (Update 5, Prompt 14e).
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * In a fresh org, for a character measured chest 99, waist 80, hips 120:
 *
 *   - the production's size chart (S/M/L graded by 4) says chest "between S
 *     and M", waist "M", hip "outside this chart" — and prints no overall size,
 *     because the chart publishes no rule for choosing one;
 *   - the character's own specification, a fitted top whose chest is 80, reads
 *     "Too small to wear", with the subtraction shown — on the Body view and on
 *     the costume sheet, which also draws the body. The garment figure is the
 *     library's own (`resolveGarments` → `garmentFit`), never a literal.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { garmentFit, resolveGarments } from '../lib/garment';
import { OWNER_URL, seedOrg, useSession } from './fixtures';

async function pom(page: Page, specId: string, y: number, patch: Record<string, unknown>): Promise<string> {
  const made = await page.request.post(`/api/measurement-specs/${specId}/poms`, { data: { startX: 0, startY: y, endX: 9, endY: y } });
  expect(made.ok(), await made.text()).toBe(true);
  const id = (await made.json() as { id: string }).id;
  const r = await page.request.patch(`/api/measurement-specs/${specId}/poms/${id}`, { data: patch });
  expect(r.ok(), await r.text()).toBe(true);
  return id;
}

test('a size chart answers per measurement and never with one size; a garment smaller than the body is too small to wear, subtraction shown', async ({ page, context }) => {
  const org = await seedOrg('body-fit-check');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let vesna = '';
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`;
    vesna = c?.id ?? '';
    await sql`insert into character_profiles (character_id, org_id, gender, updated_by)
              values (${vesna}::uuid, ${org.orgId}::uuid, 'female', ${org.userId}::uuid)`;
    await sql`insert into character_measurements (org_id, project_id, character_id, chest_cm, waist_cm, hips_cm)
              values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 99, 80, 120)`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  /* The production's size chart: tagged to nobody, three sizes graded by 4. */
  const chart = await page.request.post('/api/measurement-specs', {
    data: { name: 'Service uniform', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M' },
  });
  expect(chart.ok(), await chart.text()).toBe(true);
  const chartId = (await chart.json() as { id: string }).id;
  for (const [y, region, base] of [[2, 'chest', 100], [6, 'waist', 80], [10, 'hip', 100]] as const) {
    await pom(page, chartId, y, { bodyRegion: region, measurementType: 'circumference', baseValueCm: base, gradeIncrementCm: 4 });
  }

  /* The character's own specification: a fitted top, chest 80. */
  const own = await page.request.post('/api/measurement-specs', {
    data: { name: 'Vesna — top', sizeLabels: ['Vesna'], baseSizeLabel: 'Vesna', characterId: vesna, garmentType: 'top', fitProfile: 'fitted' },
  });
  expect(own.ok(), await own.text()).toBe(true);
  const ownId = (await own.json() as { id: string }).id;
  const chestPom = await pom(page, ownId, 2, { bodyRegion: 'chest', measurementType: 'circumference', baseValueCm: 80 });

  await page.goto(`/characters/${vesna}/measurements`);
  const match = page.locator(`[data-testid="size-match"][data-specification="${chartId}"]`);
  await expect(match).toBeVisible();
  await expect(match.getByTestId('size-match-chest')).toHaveAttribute('data-answer', 'between');
  await expect(match.getByTestId('size-match-chest')).toContainText('chest between S and M');
  await expect(match.getByTestId('size-match-waist')).toContainText('waist M');
  await expect(match.getByTestId('size-match-hip')).toHaveAttribute('data-answer', 'outside');
  await expect(match.getByTestId('size-match-hip')).toContainText('hip outside this chart');
  await expect(match.getByTestId('size-match-line')).toHaveText('Chest between S and M · Waist M · Hip outside this chart');
  await expect(match.getByTestId('size-match-no-overall')).toHaveText('No overall size: this chart publishes no rule for choosing one.');
  await expect(page.getByTestId('size-match-overall')).toHaveCount(0);

  const [config] = resolveGarments({ garmentType: 'top', fitProfile: 'fitted', easeOverrides: {} });
  if (config === undefined) throw new Error('impossible: resolveGarments returned no garment');
  const ease = garmentFit(config, ['chest']).ease.chest.cm;
  const garment = 80 + ease;
  const left = garment - 99;
  expect(left, 'the case under test is a garment smaller than the body').toBeLessThan(0);
  const fmt = (v: number): string => String(Number(v.toFixed(1)));
  const row = page.locator(`[data-testid="fit-check"][data-specification="${ownId}"] [data-testid="fit-check-row"][data-pom="${chestPom}"]`);
  await expect(row).toHaveAttribute('data-verdict', 'too-small');
  await expect(row.getByTestId('fit-check-verdict')).toHaveText('Too small to wear');
  await expect(row.getByTestId('fit-check-sum')).toHaveText(`garment ${fmt(garment)} − body 99 = ${fmt(left)} cm`);

  /* The costume sheet carries the same fit check, and the body it is about. */
  const made = await page.request.post(`/api/characters/${vesna}/costumes`, { data: { name: 'Court look' } });
  expect(made.ok(), await made.text()).toBe(true);
  const costumeId = (await made.json() as { id: string }).id;
  await page.goto(`/characters/${vesna}/costumes/${costumeId}/sheet`);
  await expect(page.getByTestId('sheet-body')).toHaveAttribute('data-state', 'drawn');
  const sheetRow = page.locator(`[data-testid="sheet-fit-check"] [data-testid="fit-check-row"][data-pom="${chestPom}"]`);
  await expect(sheetRow.getByTestId('fit-check-verdict')).toHaveText('Too small to wear');
  await expect(sheetRow.getByTestId('fit-check-sum')).toHaveText(`garment ${fmt(garment)} − body 99 = ${fmt(left)} cm`);
});
