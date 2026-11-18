/**
 * UPDATE 5 · PROMPT 5 — what a browser kept of briefs and people moves to the
 * team.
 *
 * What is asserted: an image brief moves before its markers, its picture is
 * uploaded on the way, and its marker numbers arrive as they were (never
 * renumbered); a person's charges and notes move under that person; a second
 * move changes nothing and the banner is gone.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';
import { keep, keepFile } from './preview-helpers';

test('kept briefs and a person’s notes and charges move to the team, parents first; a second move changes nothing', async ({ page, context }) => {
  const org = await seedOrg('kept-move');
  await useSession(context, org);
  const talent = await withOwner(async (sql) => {
    const [t] = await sql<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by)
      values (${org.orgId}, 'Wren Hollis', 'surface_design', ${org.userId}::uuid) returning id`;
    return t?.id ?? '';
  });

  await page.goto('/image-workspace');
  await keepFile(page, 'kept-ref', png(12, 8, [120, 80, 40]).toString('base64'), 'image/png');
  await keep(page, `org:${org.orgId}:image-briefs`, [{
    id: 'kept-brief', referenceFileId: 'kept-ref', referenceName: 'collar.png', prompt: 'An ivory bandhgala', size: '2048', highestMarker: 3,
    savedAt: '2026-11-01T10:00:00.000Z',
    markers: [{ id: 'km-2', n: 2, x: 20, y: 30, note: 'collar' }, { id: 'km-3', n: 3, x: 60, y: 40, note: '' }],
  }]);
  await keep(page, `org:${org.orgId}:talent:${talent}`, {
    messages: [], notes: 'Prefers briefs by email.', docs: [],
    charges: [{ id: 'kc-1', service: 'Repeat print', unit: 'per design', charge: '₹4,000' }],
  });
  await page.reload();

  const briefs = page.locator('[data-testid="import-banner"][data-collection="image-briefs"]');
  await expect(briefs).toContainText('This browser holds 3 items');
  await briefs.getByTestId('import-move').click();
  await expect(briefs).toContainText('3 moved, 0 already there, 0 could not be moved');
  const saved = await (await page.request.get('/api/kept/image-briefs')).json() as {
    briefs: { id: string; referenceFileId: string; highestMarker: number }[]; markers: { n: number; briefId: string }[];
  };
  expect(saved.briefs.map((b) => [b.id, b.highestMarker])).toEqual([['kept-brief', 3]]);
  expect(saved.briefs[0]?.referenceFileId).toMatch(/^[0-9a-f-]{36}$/);
  expect(saved.markers.map((m) => [m.briefId, m.n])).toEqual([['kept-brief', 2], ['kept-brief', 3]]);

  await page.goto(`/graphic-designers/${talent}`);
  const person = page.locator('[data-testid="import-banner"][data-collection="talent-documents"]');
  await expect(person).toContainText('This browser holds 2 items');
  await person.getByTestId('import-move').click();
  await expect(person).toContainText('2 moved, 0 already there, 0 could not be moved');
  await page.reload();
  await expect(page.getByTestId('talent-notes')).toHaveValue('Prefers briefs by email.');
  await expect(page.getByTestId('talent-charge-amount')).toHaveValue('₹4,000');
  await expect(page.getByTestId('import-banner')).toHaveCount(0);

  await page.goto('/image-workspace');
  await expect(page.getByTestId('iws-brief')).toHaveCount(1);
  await expect(page.getByTestId('import-banner')).toHaveCount(0);
});
