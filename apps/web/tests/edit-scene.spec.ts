/**
 * ✎ EDIT SCENE, THROUGH THE REAL PAGE: a person types a location, the frame and
 * the panel both show it marked "corrected" with the script's words beside it,
 * and Undo gives the script's heading back.
 *
 * The form's checks, the marks on every screen and the log entry are unit- and
 * API-tested (unit/edit-scene.test.ts, apps/api heading-correction tests). What
 * only a browser can show is the whole loop: a box typed into, a save, a
 * breakdown re-read, and the two places a heading shows agreeing.
 *
 * ── THE SCENE IS ADDRESSED BY ITS ID ──
 *
 * The fixture's two scenes print the SAME heading, so no span of script text
 * identifies either. The id is read from the frame once and everything after
 * matches on it — which is also what checks the OTHER scene was left alone.
 *
 * ── THE LOCATION IS TYPED, NOT FILLED ──
 *
 * One key at a time, and more than one: a box keyed by its own content loses
 * focus after the first character, and a test that sets the value in one go
 * passes against that.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** Two scenes, both headed INT. WAR ROOM - NIGHT. */
const FIXTURE = 'text-short-excerpt.txt';
const SCENES = 2;
const SCRIPT_HEADING = 'INT. WAR ROOM - NIGHT';

test('a location typed in Edit scene shows on the frame and the panel, marked, and Undo gives the script back', async ({
  page, context,
}) => {
  const org = await seedOrg('edit-scene-location');
  await useSession(context, org);
  // The frames and the side panel are the full-script view; Scenes is the page's first view now.
  await page.goto('/scene?view=script');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
  await expectBreakdown(page);

  const cards = page.getByTestId('scene-card');
  await expect(cards, `${FIXTURE} parses to ${SCENES} scenes`).toHaveCount(SCENES);
  const ids = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-scene-id') ?? ''));
  expect(ids, 'the cards read are the cards counted').toHaveLength(SCENES);
  expect(ids.every((id) => id !== ''), 'every card must expose the scene it shows').toBe(true);
  const [target, other] = ids;
  if (target === undefined || other === undefined) throw new Error('two scene ids were counted and not read');

  const frame = page.locator(`[data-testid="scene-card"][data-scene-id="${target}"]`);
  const otherFrame = page.locator(`[data-testid="scene-card"][data-scene-id="${other}"]`);
  const panel = page.getByTestId('scene-panel');

  await frame.click();
  await expect(panel, 'the panel must move to the scene that was clicked').toHaveAttribute('data-scene-id', target);
  // The starting state, asserted: the script's heading, no mark anywhere.
  await expect(frame.getByTestId('scene-slug')).toHaveText(SCRIPT_HEADING);
  await expect(frame).toHaveAttribute('data-corrected', 'false');
  await expect(panel.getByTestId('panel-location-corrected')).toHaveCount(0);

  await panel.getByTestId('edit-scene-open').click();
  const form = panel.getByTestId('edit-scene-form');
  await expect(form).toBeVisible();
  const box = form.getByTestId('edit-scene-location');
  await expect(box, 'the box starts from the heading as shown').toHaveValue('WAR ROOM');
  await box.fill('');
  await box.pressSequentially('Radio room');
  await expect(box, 'every keystroke must land in the box').toHaveValue('Radio room');
  await form.getByTestId('edit-scene-save').click();

  // Saved: the form closes, the panel stays on this scene, and both places say the same thing.
  await expect(form).toHaveCount(0, { timeout: 15_000 });
  await expect(panel, 'a save must not move the panel to another scene').toHaveAttribute('data-scene-id', target);
  await expect(frame.getByTestId('scene-slug')).toHaveText('INT. RADIO ROOM - NIGHT');
  await expect(frame).toHaveAttribute('data-corrected', 'true');
  await expect(frame.getByTestId('scene-slug-corrected')).toContainText('corrected');
  await expect(panel.getByTestId('panel-slug')).toHaveText('INT. RADIO ROOM - NIGHT');
  await expect(panel.getByTestId('panel-slug-corrected')).toContainText(`the script says ${SCRIPT_HEADING}`);
  await expect(panel.getByTestId('panel-location')).toContainText('RADIO ROOM');
  await expect(panel.getByTestId('panel-location-corrected')).toContainText('the script says WAR ROOM');
  // Only the place was corrected: the time is the script's and carries no mark.
  await expect(panel.getByTestId('panel-time-corrected')).toHaveCount(0);
  // The other scene, with the same printed heading, is untouched.
  await expect(otherFrame.getByTestId('scene-slug')).toHaveText(SCRIPT_HEADING);
  await expect(otherFrame).toHaveAttribute('data-corrected', 'false');

  // Undo takes the correction back, by its own entry, and says what it is.
  const undo = page.getByTestId('undo');
  await expect(undo).toHaveAttribute('title', /^Undo the heading correction on scene /);
  await undo.click();
  await expect(frame.getByTestId('scene-slug')).toHaveText(SCRIPT_HEADING);
  await expect(frame).toHaveAttribute('data-corrected', 'false');
  await expect(frame.getByTestId('scene-slug-corrected')).toHaveCount(0);
  await expect(panel.getByTestId('panel-slug')).toHaveText(SCRIPT_HEADING);
  await expect(panel.getByTestId('panel-location')).toHaveText('WAR ROOM');
  await expect(panel.getByTestId('panel-slug-corrected')).toHaveCount(0);
  await expect(panel.getByTestId('panel-location-corrected')).toHaveCount(0);
});

/**
 * THE SAME LOOP IN THE SCENES VIEW, which is where Scene Studio opens. Its
 * player card carries the same ✎ Edit scene control; the card's title names
 * the place, so a corrected place must say it is corrected there too, and
 * Undo must give the script's place back.
 *
 * The scene is the one the workspace says it shows (`data-scene-id`), read
 * after the workspace is visible and matched on from then on.
 */
test('in the Scenes view, Edit scene corrects the scene on screen: its title says corrected, and Undo gives the script back', async ({
  page, context,
}) => {
  const org = await seedOrg('edit-scene-workspace');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
  await expectBreakdown(page);

  const workspace = page.getByTestId('scene-workspace');
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const target = await workspace.getAttribute('data-scene-id');
  if (target === null || target === '') throw new Error('the workspace must say which scene it shows');
  const here = page.locator(`[data-testid="scene-workspace"][data-scene-id="${target}"]`);
  const place = here.getByTestId('ws-place');
  await expect(place).toHaveText('WAR ROOM');
  await expect(here.getByTestId('ws-place-corrected')).toHaveCount(0);

  await here.getByTestId('edit-scene-open').click();
  const form = page.getByTestId('edit-scene-form');
  await expect(form).toBeVisible();
  const box = form.getByTestId('edit-scene-location');
  await expect(box, 'the box starts from the heading as shown').toHaveValue('WAR ROOM');
  await box.fill('');
  await box.pressSequentially('Radio room');
  await expect(box, 'every keystroke must land in the box').toHaveValue('Radio room');
  await form.getByTestId('edit-scene-save').click();

  await expect(form).toHaveCount(0, { timeout: 15_000 });
  await expect(here, 'a save must not move the workspace to another scene').toBeVisible();
  await expect(place).toContainText('RADIO ROOM');
  await expect(here.getByTestId('ws-place-corrected')).toContainText('the script says WAR ROOM');

  await page.getByTestId('undo').click();
  await expect(place).toHaveText('WAR ROOM');
  await expect(here.getByTestId('ws-place-corrected')).toHaveCount(0);
});
