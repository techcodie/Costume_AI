/**
 * ══ OTHER PAGES LINK INTO SCENE STUDIO BY SCENE KEY (Update 5, Prompt 15a) ══
 *
 * Scene Studio is Ritik's and is not changed. Its `?scene=` takes a row id,
 * which every re-parse replaces, so the registry's scene link is
 * `/scenes/<key>`: resolved against the script's scenes as they are now, then
 * Scene Studio opens on THAT scene. A key that names no scene any more says so
 * rather than opening Scene Studio somewhere else.
 *
 * Matched by identity throughout: the scene is chosen by its fingerprint, and
 * the landing is checked by the row id the resolver must have found for it —
 * never by a slug, which a script repeats (CLAUDE.md, the fourth shape).
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

interface SceneRow { id: string; fingerprint: string }

test('a scene key opens Scene Studio on that scene, and a gone key says so', async ({ page, context }) => {
  const org = await seedOrg('scenes-by-key');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  const drafts = await (await page.request.get('/api/drafts')).json() as { scripts: { id: string }[] };
  expect(drafts.scripts, 'the upload left no script').toHaveLength(1);
  const scriptId = drafts.scripts[0]?.id ?? '';
  const listed = await (await page.request.get(`/api/scripts/${scriptId}/scenes?limit=200`)).json() as { scenes: SceneRow[] };
  expect(listed.scenes.length, 'the fixture parsed to fewer than three scenes').toBeGreaterThan(2);
  // The third scene, chosen by its fingerprint, so the check cannot be satisfied by the first.
  const wanted = listed.scenes[2];
  if (wanted === undefined) throw new Error('no third scene');

  await page.goto(`/scenes/${encodeURIComponent(`p:${wanted.fingerprint}`)}?script=${scriptId}`);
  await expect(page).toHaveURL(new RegExp(`/scene\\?script=${scriptId}&scene=${wanted.id}$`));

  // Without ?script=, the newest script is the one — the rule Scene Studio follows itself.
  await page.goto(`/scenes/${encodeURIComponent(`p:${wanted.fingerprint}`)}`);
  await expect(page).toHaveURL(new RegExp(`scene=${wanted.id}$`));

  await page.goto('/scenes/p:0000000000000000');
  await expect(page.getByTestId('scene-key-gone')).toBeVisible();
  await expect(page.getByTestId('scene-key-gone')).toContainText('no longer in this script');

  await page.goto('/scenes/not-a-key');
  await expect(page.getByTestId('scene-key-invalid')).toBeVisible();
});
