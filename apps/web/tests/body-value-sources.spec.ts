/**
 * EVERY NUMBER SAYS WHERE IT CAME FROM, ON THE TABLE AND ON THE PAPER
 * (Update 5, Prompt 14g; migration 0131).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * In a fresh org, on one size chart with three measurements:
 *
 *   - a tolerance typed with no reason reads "typed"; choosing "house standard"
 *     beside it is kept, and typing a new number afterwards keeps the choice —
 *     the number and its source travel in one save;
 *   - a row written before 0131 says "source not stated" in the table and on
 *     the sheet, and "source not recorded" for its value — never a guess;
 *   - a row with no tolerance offers no source to choose and prints a dash.
 *
 * Rows are addressed by their own ids and marker labels, never by position.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

interface MadePom { id: string; key: string }

async function makePom(page: Page, specId: string, y: number): Promise<MadePom> {
  const r = await page.request.post(`/api/measurement-specs/${specId}/poms`, {
    data: { startX: 0, startY: y, endX: 9, endY: y },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const pom = await r.json() as { id: string; startLabel: string | null; endLabel: string | null };
  return { id: pom.id, key: `${pom.startLabel ?? ''}${pom.endLabel ?? ''}` };
}

const pomPatch = (r: { url(): string; request(): { method(): string } }): boolean =>
  r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH';

test('a tolerance says where it came from: chosen in the table, printed on the sheet, and unstated where it was never recorded', async ({ page, context }) => {
  const org = await seedOrg('body-value-sources');
  await useSession(context, org);
  const created = await page.request.post('/api/measurement-specs', {
    data: { name: 'Sources', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M' },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const specId = (await created.json() as { id: string }).id;
  const typed = await makePom(page, specId, 2);
  const older = await makePom(page, specId, 6);
  const bare = await makePom(page, specId, 10);

  /* A row as it stood before 0131: a tolerance, and no source for either. */
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`update specification_poms set value_source = null, tolerance_cm = 1, tolerance_source = null
              where id = ${older.id}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto(`/measurements/specs/${specId}`);
  const tolerance = page.getByTestId(`tolerance-${typed.key}`);
  const source = page.getByTestId(`tolerance-source-${typed.key}`);
  /* No tolerance, nothing to choose: the select is not offered at all. */
  await expect(source).toHaveCount(0);
  await Promise.all([page.waitForResponse(pomPatch), tolerance.fill('1')]);
  await expect(source).toHaveValue('typed');
  await Promise.all([page.waitForResponse(pomPatch), source.selectOption('house')]);

  /* A new number, typed key by key over the old one, keeps the source chosen
     beside it. Waited for on the server, not on a response: a debounced field
     may save once or several times while it is typed into. */
  await tolerance.selectText();
  await tolerance.pressSequentially('1.5');
  await expect.poll(async () => {
    const r = await page.request.get(`/api/measurement-specs/${specId}`);
    const p = (await r.json() as { poms: { id: string; toleranceCm: number | null; toleranceSource: string | null }[] })
      .poms.find((x) => x.id === typed.id);
    return `${String(p?.toleranceCm)} ${String(p?.toleranceSource)}`;
  }).toBe('1.5 house');
  await page.reload();
  await expect(page.getByTestId(`tolerance-${typed.key}`)).toHaveValue('1.5');
  await expect(page.getByTestId(`tolerance-source-${typed.key}`)).toHaveValue('house');
  await expect(page.getByTestId(`tolerance-source-${older.key}`)).toHaveValue('');
  await expect(page.getByTestId(`tolerance-source-${bare.key}`)).toHaveCount(0);

  const read = await page.request.get(`/api/measurement-specs/${specId}`);
  const poms = (await read.json() as {
    poms: { id: string; toleranceCm: number | null; toleranceSource: string | null; valueSource: string | null }[];
  }).poms;
  expect(poms.find((p) => p.id === typed.id)).toMatchObject({ toleranceCm: 1.5, toleranceSource: 'house', valueSource: 'sketch' });

  await page.goto(`/measurements/specs/${specId}/print`);
  await expect(page.locator('[data-testid="print-table"] tbody tr[data-pom-id]')).toHaveCount(3);
  const cell = (pomId: string, kind: 'tolerance' | 'value-source') =>
    page.locator(`tr[data-pom-id="${pomId}"] [data-testid^="print-${kind}-"]`);
  await expect(cell(typed.id, 'tolerance')).toHaveText('±1.5cm · house standard');
  await expect(cell(older.id, 'tolerance')).toHaveText('±1cm · source not stated');
  await expect(cell(older.id, 'tolerance')).toHaveAttribute('data-tolerance-source', 'unstated');
  await expect(cell(bare.id, 'tolerance')).toHaveText('—');
  await expect(cell(typed.id, 'value-source')).toHaveText('From points placed on the grid or a photo');
  await expect(cell(older.id, 'value-source')).toHaveText('source not recorded');
  await expect(cell(older.id, 'value-source')).toHaveAttribute('data-source', 'unrecorded');
});
