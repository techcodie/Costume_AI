/**
 * preview36 PHASE 8: LOOK REVIEWS — a look reviewed on its picture.
 *
 * What is asserted: the production's characters (rows seeded here), each with
 * how many looks it has; a character's looks (made through the costumes
 * route), each waiting for review; a picture added to a look; markers numbered
 * across the whole review — the second round's marker is 3, never a second 1,
 * and after a reload the next is 4; a marker with no note refused in words;
 * notes typed key by key and kept "for" the roles chosen, the director named
 * beside the role; approving offered only as the designer, director or
 * producer; the status following the latest round, on the review and in the
 * list; everything surviving a reload; and the page saying nobody receives it.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** A 64 × 32 picture, made for the image workspace's test. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAATklEQVR4nO3PUQkAIBTAwBfbTCYxliH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjx2AWt+UOKrtlebAAAAAElFTkSuQmCC';

test('a look is reviewed in rounds numbered across the review, approved as a chosen role, and nothing is sent', async ({ page, context }) => {
  const org = await seedOrg('looks');
  await useSession(context, org);
  const ids = await withOwner(async (sql) => {
    await sql`update projects set director = 'Mira Basu' where id = ${org.projectId}::uuid`;
    const rows = await sql<{ id: string; canonical_name: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 3, 3),
             (${org.orgId}::uuid, ${org.projectId}::uuid, 'RIVAL', 'Rival', 1, 1)
      returning id, canonical_name`;
    return { hero: rows.find((r) => r.canonical_name === 'Hero')?.id ?? '', rival: rows.find((r) => r.canonical_name === 'Rival')?.id ?? '' };
  });
  expect(ids.hero).not.toBe('');
  expect(ids.rival).not.toBe('');

  await page.goto(`/projects/${org.projectId}/looks`);
  const made = await page.evaluate(async (cid) => {
    const make = async (name: string): Promise<string> => {
      const r = await fetch(`/api/characters/${cid}/costumes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
      return ((await r.json()) as { id?: string }).id ?? '';
    };
    return { wedding: await make('Wedding day'), market: await make('Night market') };
  }, ids.hero);
  expect(made.wedding).not.toBe('');
  expect(made.market).not.toBe('');
  await page.reload();

  const character = (id: string) => page.locator(`[data-testid="lrv-character"][data-character="${id}"]`);
  await expect(page.getByTestId('lrv-character')).toHaveCount(2);
  await expect(character(ids.hero)).toContainText('2 looks');
  await expect(character(ids.rival)).toContainText('0 looks');
  await character(ids.hero).click();
  const look = (id: string) => page.locator(`[data-testid="lrv-look"][data-look="${id}"]`);
  await expect(page.getByTestId('lrv-look')).toHaveCount(2);
  await expect(look(made.wedding).getByTestId('lrv-look-status')).toHaveText('Waiting for review');
  await look(made.wedding).click();
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', made.wedding);
  await expect(page.getByTestId('lrv-sent')).toContainText('tells the people on this production in the roles they are for');
  await expect(page.getByTestId('project-tab-looks')).toHaveAttribute('aria-current', 'page');

  await page.getByTestId('lrv-upload').setInputFiles({ name: 'fitting.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  const image = page.getByTestId('lrv-image');
  await expect(image).toBeVisible();

  // Round 1: two markers; one with no note is refused in words.
  const marker = (n: number) => page.locator(`[data-testid="lrv-marker"][data-n="${n}"]`);
  const pin = (n: number) => page.locator(`[data-testid="lrv-pin"][data-n="${n}"]`);
  await image.click({ position: { x: 20, y: 20 } });
  await image.click({ position: { x: 80, y: 40 } });
  await expect(page.getByTestId('lrv-marker')).toHaveCount(2);
  await marker(1).getByTestId('lrv-marker-note').pressSequentially('Shorten the sleeve');
  await page.getByTestId('lrv-keep').click();
  await expect(page.getByTestId('lrv-problem')).toHaveText('Write a note for every marker.');
  await marker(2).getByTestId('lrv-marker-note').pressSequentially('Darker dupatta');
  const role = (r: string) => page.locator(`[data-testid="lrv-to-role"][data-role="${r}"]`);
  await expect(role('Director')).toHaveText('Director · Mira Basu');
  await role('Assistant').click();
  await role('Director').click();
  await page.getByTestId('lrv-as').selectOption('Director');
  await page.getByTestId('lrv-keep').click();
  await expect(page.getByTestId('lrv-round')).toHaveCount(1);
  await expect(page.getByTestId('lrv-round')).toContainText('as Director');
  await expect(page.getByTestId('lrv-round')).toContainText('For Designer, Director');
  await expect(page.getByTestId('lrv-status')).toHaveText('Changes requested');

  // Round 2: its marker is 3, never a second 1.
  await page.getByTestId('lrv-add-marker').click();
  await expect(marker(3)).toHaveCount(1);
  await expect(marker(1)).toHaveCount(0);
  await marker(3).getByTestId('lrv-marker-note').pressSequentially('Pin the hem');
  await page.getByTestId('lrv-keep').click();
  await expect(page.getByTestId('lrv-round')).toHaveCount(2);
  for (const n of [1, 2, 3]) await expect(pin(n)).toHaveCount(1);

  // Approving: only as the designer, the director or the producer.
  await page.getByTestId('lrv-as').selectOption('Cast');
  await expect(page.getByTestId('lrv-approve')).toBeDisabled();
  await page.getByTestId('lrv-as').selectOption('Producer');
  await page.getByTestId('lrv-approve').click();
  await expect(page.getByTestId('lrv-round')).toHaveCount(3);
  await expect(page.locator('[data-testid="lrv-round"][data-kind="approved"]')).toContainText('as Producer');
  await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
  await expect(look(made.wedding).getByTestId('lrv-look-status')).toHaveText('Approved');
  await expect(look(made.market).getByTestId('lrv-look-status')).toHaveText('Waiting for review');

  // Kept: all of it survives a reload, and the count goes on at 4.
  await page.reload();
  await expect(page.getByTestId('lrv-round')).toHaveCount(3);
  await expect(page.getByTestId('lrv-image')).toBeVisible();
  for (const n of [1, 2, 3]) await expect(pin(n)).toHaveCount(1);
  await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
  await page.getByTestId('lrv-add-marker').click();
  await expect(marker(4)).toHaveCount(1);
});
