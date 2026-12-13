/**
 * THE IMAGE WORKSPACE IN THE COSTUME WORKFLOW (sir's 14 Dec call): opened from a character, from a look in Look
 * review, or from a picture in My Library. A picture generated for a look is attached to it, and Look review then
 * reviews the look on that picture. The image service is the FAKE provider (IMAGE_PROVIDER=fake).
 *
 * Every look and file is found by identity (data-look, data-entry, ids read from the database), and every write is
 * read back from the database.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** A 64 × 32 picture, the image workspace spec's own. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAATklEQVR4nO3PUQkAIBTAwBfbTCYxliH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjx2AWt+UOKrtlebAAAAAElFTkSuQmCC';

async function seedHero(org: Seeded): Promise<string> {
  return withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 3, 3) returning id`;
    return c?.id ?? '';
  });
}

/** Looks are made through the app, as a designer makes them, from a page of this origin. */
async function makeLooks(page: Page, characterId: string, names: string[]): Promise<Record<string, string>> {
  await page.goto(`/characters/${characterId}`);
  await pageReady(page);
  return page.evaluate(async ({ cid, wanted }) => {
    const out: Record<string, string> = {};
    for (const name of wanted) {
      const r = await fetch(`/api/characters/${cid}/costumes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
      out[name] = ((await r.json()) as { id?: string }).id ?? '';
    }
    return out;
  }, { cid: characterId, wanted: names });
}

async function pictureOf(costumeId: string): Promise<string | null> {
  const [r] = await withOwner((sql) => sql<{ picture_file_id: string | null }[]>`select picture_file_id from look_reviews where costume_id = ${costumeId}::uuid`);
  return r?.picture_file_id ?? null;
}

test('from a character with two looks: nothing to attach to until a look is chosen, then the picture goes to Look review', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('iws-look-character');
  const hero = await seedHero(org);
  expect(hero).not.toBe('');
  await useSession(context, org);
  const looks = await makeLooks(page, hero, ['Wedding day', 'Night market']);
  const market = looks['Night market'] ?? '';
  const wedding = looks['Wedding day'] ?? '';
  expect(market).not.toBe('');
  expect(wedding).not.toBe('');

  // The character's page opens the workspace for them.
  await page.reload();
  await pageReady(page);
  await page.getByTestId('pc-costumes-image-workspace').click();
  await expect(page).toHaveURL(new RegExp(`/image-workspace\\?character=${hero}$`));
  const panel = page.getByTestId('iws-for');
  await expect(panel).toHaveAttribute('data-state', 'read');
  await expect(panel.getByTestId('iws-for-character')).toHaveText('Vesna');
  // Two looks: neither is chosen for the person.
  await expect(panel.getByTestId('iws-for-look')).toHaveValue('');

  // Generate before choosing: the picture is made, and there is nothing to attach it to yet.
  await page.getByTestId('iws-upload').setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByTestId('iws-image')).toBeVisible();
  await page.getByTestId('iws-prompt').pressSequentially('A long wool coat');
  await page.getByTestId('iws-generate').click();
  const made = page.getByTestId('iws-generation');
  await expect(made).toHaveCount(1);
  await expect(made.getByTestId('iws-generation-attach')).toHaveCount(0);

  // Choose the look: the picture can be attached to it, by its name.
  await panel.getByTestId('iws-for-look').selectOption(market);
  const attach = made.getByTestId('iws-generation-attach');
  await expect(attach).toHaveText('Attach to Night market');
  await attach.click();
  await expect(made.getByTestId('iws-generation-attached')).toContainText('Attached to Night market');

  // Written: the look is reviewed on the generated picture; the other look is untouched.
  const [gen] = await withOwner((sql) => sql<{ file_id: string }[]>`select file_id from image_generations where org_id = ${org.orgId}::uuid`);
  expect(gen?.file_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(await pictureOf(market)).toBe(gen?.file_id);
  expect(await pictureOf(wedding)).toBeNull();

  // And Look review opens on that look, showing the picture.
  await made.getByTestId('iws-generation-attached').getByRole('link', { name: 'Open in Look review' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/looks\\?character=${hero}&look=${market}$`));
  await expect(page.getByTestId('lrv-image')).toBeVisible();
});

test('from a look in Look review the look is already chosen; from My Library a picture opens as the reference', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('iws-look-review');
  const hero = await seedHero(org);
  await useSession(context, org);
  const looks = await makeLooks(page, hero, ['Harbour coat']);
  const coat = looks['Harbour coat'] ?? '';
  expect(coat).not.toBe('');

  // Look review, a look with no picture: the way to make one.
  await page.goto(`/projects/${org.projectId}/looks?character=${hero}&look=${coat}`);
  await pageReady(page);
  await page.getByTestId('lrv-make-picture').click();
  await expect(page).toHaveURL(new RegExp(`/image-workspace\\?costume=${coat}$`));
  const panel = page.getByTestId('iws-for');
  await expect(panel).toHaveAttribute('data-state', 'read');
  await expect(panel.getByTestId('iws-for-look')).toHaveValue(coat);
  await expect(panel.getByTestId('iws-for-review')).toHaveAttribute('href', `/projects/${org.projectId}/looks?character=${hero}&look=${coat}`);

  // My Library: an uploaded picture opens in the workspace as the reference.
  await page.goto('/library');
  await pageReady(page);
  await page.getByTestId('library-upload').locator('input[type="file"]').setInputFiles({ name: 'fitting.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect.poll(async () => (await withOwner((sql) => sql<{ id: string }[]>`
    select id from org_files where org_id = ${org.orgId}::uuid and original_name = 'fitting.png'`)).length, { timeout: 20_000 }).toBe(1);
  const [file] = await withOwner((sql) => sql<{ id: string }[]>`select id from org_files where org_id = ${org.orgId}::uuid and original_name = 'fitting.png'`);
  const fileId = file?.id ?? '';
  await page.locator('[data-testid="library-folder"][data-folder="uploads"]').click();
  const row = page.locator(`[data-testid="library-folder-view"] [data-entry="${fileId}"]`);
  await expect(row).toHaveCount(1);
  await row.getByTestId('library-open-workspace').click();
  await expect(page).toHaveURL(new RegExp(`/image-workspace\\?picture=${fileId}$`));
  await expect(page.getByTestId('iws-image')).toBeVisible();
  // Opened from the Library, not for a look: no look panel.
  await expect(page.getByTestId('iws-for')).toHaveCount(0);
});
