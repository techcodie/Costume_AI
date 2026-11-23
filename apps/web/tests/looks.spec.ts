/**
 * preview36 PHASE 8: LOOK REVIEWS — a look reviewed on its picture.
 *
 * What is asserted: the production's characters (rows seeded here), each with
 * how many looks it has; a character's looks (made through the costumes
 * route), each waiting for review; a picture added to a look; markers numbered
 * across the whole review — the second round's marker is 3, never a second 1,
 * and after a reload the next is 4; a marker with no note refused in words;
 * notes typed key by key and sent "for" the roles chosen, the director named
 * beside the role; every round written AS your own role on the production
 * (a studio member with none is the designer) — nobody chooses it; the status
 * following the latest round, on the review and in the list; everything on
 * the server, surviving a reload. Who may approve, and who is told, is
 * portals.spec.ts (Update 5, Prompt 8).
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** A 64 × 32 picture, made for the image workspace's test. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAATklEQVR4nO3PUQkAIBTAwBfbTCYxliH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjx2AWt+UOKrtlebAAAAAElFTkSuQmCC';

test('a look is reviewed in rounds numbered across the review, written as your own role, and kept on the server', async ({ page, context }) => {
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
  // The page can answer: a choice is then made by the page itself, not by loading a new one.
  await pageReady(page);

  const character = (id: string) => page.locator(`[data-testid="lrv-character"][data-character="${id}"]`);
  await expect(page.getByTestId('lrv-character')).toHaveCount(2);
  await expect(character(ids.hero)).toContainText('2 looks');
  await expect(character(ids.rival)).toContainText('0 looks');
  await character(ids.hero).click();
  // Each choice lands in the address before the next is made: a reload or a shared link opens it.
  await expect(page).toHaveURL(new RegExp(`/looks\\?character=${ids.hero}$`));
  const look = (id: string) => page.locator(`[data-testid="lrv-look"][data-look="${id}"]`);
  await expect(page.getByTestId('lrv-look')).toHaveCount(2);
  await expect(look(made.wedding).getByTestId('lrv-look-status')).toHaveText('Waiting for review');
  await look(made.wedding).click();
  await expect(page).toHaveURL(new RegExp(`/looks\\?character=${ids.hero}&look=${made.wedding}$`));
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', made.wedding);
  await expect(page.getByTestId('lrv-sent')).toContainText('Notes reach the people on this production in the roles they are for');
  await expect(page.getByTestId('lrv-as')).toHaveText('You write as Designer: your role on this production.');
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
  await page.getByTestId('lrv-keep').click();
  await expect(page.getByTestId('lrv-round')).toHaveCount(1);
  await expect(page.getByTestId('lrv-round')).toContainText('as Designer');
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

  // The designer may approve; the round says so.
  await page.getByTestId('lrv-approve').click();
  await expect(page.getByTestId('lrv-round')).toHaveCount(3);
  await expect(page.locator('[data-testid="lrv-round"][data-kind="approved"]')).toContainText('as Designer');
  await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
  await expect(look(made.wedding).getByTestId('lrv-look-status')).toHaveText('Approved');
  await expect(look(made.market).getByTestId('lrv-look-status')).toHaveText('Waiting for review');

  // On the server: one review, three rounds, three markers.
  const stored = await withOwner((sql) => sql<{ rounds: number; markers: number }[]>`
    select (select count(*)::int from look_review_rounds r join look_reviews v on v.id = r.review_id where v.costume_id = ${made.wedding}::uuid) as rounds,
           (select count(*)::int from look_review_markers m join look_reviews v on v.id = m.review_id where v.costume_id = ${made.wedding}::uuid) as markers`);
  expect(stored[0]).toEqual({ rounds: 3, markers: 3 });

  // Kept: all of it survives a reload — the address reopens the same review — and the count goes on at 4.
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', made.wedding);
  await expect(page.getByTestId('lrv-round')).toHaveCount(3);
  await expect(page.getByTestId('lrv-image')).toBeVisible();
  for (const n of [1, 2, 3]) await expect(pin(n)).toHaveCount(1);
  await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
  await page.getByTestId('lrv-add-marker').click();
  await expect(marker(4)).toHaveCount(1);
});
