/**
 * ══ J.1 SCRIPT TO SCREEN — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation. After the first page, the walk moves ONLY by clicking:
 * the palette's action, next-step bars, the sidebar, rail chips. It never
 * types a URL, so a missing link fails here, at the step that needed it.
 *
 * Walked so far: steps 1–4's start — a production from the palette's action,
 * the script uploaded from the next step and parsed, the rail's Scenes and
 * Characters counted, a character opened from the rail, "Measure <character>"
 * typed key by key with the build chosen and the body drawn, and the next step
 * turning to "Plan <character>’s costumes". Steps 4 (garments) to 9 — the
 * workshop's desk, the director's approval and the invoice — are not walked
 * yet; Prompt 15's build log lists them.
 *
 * Characters are addressed by their `data-identity`, read from the rail after
 * its count is asserted — never by a name, which a script repeats.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from '../fixtures';

test('J.1 script to screen: production, script, measure, and the next step, by clicking', async ({ page, context }) => {
  const org = await seedOrg('j1-script-to-screen');
  await useSession(context, org);
  await page.goto('/projects');

  // 1 · New production, from the palette's action. Its profile opens.
  // ⌘K is answered once React has hydrated; the sidebar's menu button is enabled at that moment.
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('cmdk-input')).toBeFocused();
  await page.locator('[data-result="action:new-production"]').click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await expect(page.getByTestId('setup-save')).toBeEnabled();
  await page.getByTestId('setup-title').pressSequentially('Harbour Lights');
  await page.getByTestId('setup-save').click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const production = new URL(page.url()).pathname.split('/').pop() ?? '';

  // 2 · Upload a script, from the next step; the parser parses it.
  const upload = page.locator('[data-testid="next-step"][data-step="upload-script"]');
  await expect(upload).toHaveText(/Upload a script/);
  await upload.click();
  await expect(page).toHaveURL(/\/scene$/);
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  // Back to the production by the sidebar and its list — clicks, not a URL.
  await page.getByTestId('nav-projects').click();
  await page.locator(`a[href="/projects/${production}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${production}$`));
  const rail = page.getByTestId('connected');
  const characters = rail.locator('[data-section="characters"]');
  await expect(characters).toHaveAttribute('data-state', 'ok');
  await expect(rail.locator('[data-section="scenes"]')).not.toHaveAttribute('data-count', '0');
  await expect(characters).not.toHaveAttribute('data-count', '0');

  // 3 · Open a character from the rail, then the next step "Measure <character>".
  const chip = characters.getByTestId('conn-characters-chip').first();
  await expect(chip).toBeVisible();
  const character = await chip.getAttribute('data-identity') ?? '';
  expect(character).toMatch(/^[0-9a-f-]{36}$/);
  await characters.locator(`[data-identity="${character}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));
  const measure = page.locator('[data-testid="next-step"][data-step="measure"]');
  await expect(measure).toHaveText(/Measure /);
  await measure.click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/measurements$`));
  await page.getByTestId('field-chestCm').pressSequentially('96');
  await page.getByTestId('field-waistCm').pressSequentially('78');
  await page.getByTestId('field-hipsCm').pressSequentially('100');
  // A parsed character has no recorded gender, so nothing is drawn until a build is chosen (D48).
  await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'no-build');
  await page.getByTestId('body-build-woman').click();
  await page.getByTestId('save-measurements').click();
  await expect(page.getByTestId('saved')).toBeVisible();
  await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');

  // 4 · The next step turns to "Plan <character>'s costumes", and opens the character's costumes.
  await page.getByTestId('profile-tab-overview').click();
  const plan = page.locator('[data-testid="next-step"][data-step="plan-costumes"]');
  await expect(plan).toHaveText(/Plan .*’s costumes/);
  await plan.click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));
});
