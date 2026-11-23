/**
 * THE BODY VIEW, BESIDE A CHARACTER'S MEASUREMENTS (Update 5, Prompt 14c).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * In a fresh org, through the real stack:
 *
 *   - typing a chest key by key redraws the figure, and the chest it draws is
 *     what `drawBody` gives for that number — computed here from the library,
 *     never written as a literal;
 *   - an unmeasured knee says what the drawing used instead;
 *   - a male character opens on the man's build and says it came from the
 *     recorded gender;
 *   - with no gender nothing is drawn until a build is chosen, and the choice
 *     survives a second browser context, because it was stored.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { drawBody } from '../lib/body-figure';

async function seedCharacter(
  org: Seeded, name: string, gender: 'male' | 'female' | null,
  measurements: Record<string, number> | null = null,
): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name.toUpperCase()}, ${name}, 1, 1) returning id`;
    const id = c?.id ?? '';
    if (gender !== null) {
      await sql`
        insert into character_profiles (character_id, org_id, gender, updated_by)
        values (${id}::uuid, ${org.orgId}::uuid, ${gender}, ${org.userId}::uuid)`;
    }
    if (measurements !== null) {
      await sql`
        insert into character_measurements (org_id, project_id, character_id, chest_cm, waist_cm, hips_cm)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid,
                ${measurements['chest'] ?? null}, ${measurements['waist'] ?? null}, ${measurements['hips'] ?? null})`;
    }
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openMeasurements(page: Page, characterId: string): Promise<void> {
  await page.goto(`/characters/${characterId}/measurements`);
  await expect(page.getByTestId('measurements-and-body')).toBeVisible();
}

const chestMarker = (page: Page) => page.getByTestId('body-figure').locator('[data-region="chest"]');

test.describe('the Body view beside a character\'s measurements', () => {
  test('typing a chest key by key draws the chest drawBody gives, and an unmeasured knee says what it used', async ({ page, context }) => {
    const org = await seedOrg('body-view-type');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', 'male');
    await openMeasurements(page, id);

    // Nothing measured: an outline, never a figure.
    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'unmeasured');
    await expect(page.getByTestId('body-unmeasured')).toContainText('Not measured yet — type the first measurement and the body appears');
    await expect(page.getByTestId('body-figure')).toHaveCount(0);

    await page.getByTestId('field-chestCm').pressSequentially('102');
    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');
    await expect(page.getByTestId('body-unsaved')).toBeVisible();

    const expected = drawBody({ numbers: { chestCm: 102 }, build: 'man', view: 'front' })
      .regions.find((r) => r.region === 'chest');
    if (expected === undefined) throw new Error('drawBody drew no chest');
    await expect(chestMarker(page)).toHaveAttribute('data-drawn-cm', String(expected.drawnCm));
    await expect(chestMarker(page)).toHaveAttribute('data-source', 'measured');

    // The accessible name is built from the same callouts.
    await expect(page.getByTestId('body-figure')).toHaveAttribute('aria-label', 'Front view of a body drawn at chest 102 cm');

    // The knee nobody measured, with the thigh unmeasured too, is the build's.
    await expect(page.getByTestId('body-value-kneeCm')).toContainText('Not measured — drawn from the build');
    const knee = drawBody({ numbers: { chestCm: 102 }, build: 'man', view: 'front' }).regions.find((r) => r.region === 'knee');
    await expect(page.getByTestId('body-figure').locator('[data-region="knee"]')).toHaveAttribute('data-drawn-cm', String(knee?.drawnCm));
    await expect(page.getByTestId('body-figure').locator('[data-region="knee"]')).toHaveAttribute('data-source', 'build');

    // Saving clears the tag; the figure is now the saved numbers.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurements') && r.request().method() === 'PUT' && r.ok()),
      page.getByTestId('save-measurements').click(),
    ]);
    await expect(page.getByTestId('saved')).toBeVisible();
    await expect(page.getByTestId('body-unsaved')).toHaveCount(0);
  });

  test('a male character opens on the man\'s build, from the recorded gender', async ({ page, context }) => {
    const org = await seedOrg('body-view-gender');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Dragutin Milosavljevic', 'male', { chest: 102, waist: 86, hips: 98 });
    await openMeasurements(page, id);
    const line = page.getByTestId('body-build-line');
    await expect(line).toHaveAttribute('data-build', 'man');
    await expect(line).toHaveAttribute('data-why', 'gender');
    await expect(line).toContainText('Drawn on an adult man’s build (from the character’s gender)');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('data-build', 'man');
  });

  test('with no gender nothing is drawn until a build is chosen, and the choice survives a second browser context', async ({ page, context, browser }) => {
    const org = await seedOrg('body-view-build');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null, { chest: 90, waist: 70, hips: 96 });
    await openMeasurements(page, id);

    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'no-build');
    await expect(page.getByTestId('body-figure')).toHaveCount(0);
    await expect(page.getByTestId('body-builds').getByRole('button')).toHaveCount(3);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurements') && r.request().method() === 'PUT' && r.ok()),
      page.getByTestId('body-build-woman').click(),
    ]);
    await expect(page.getByTestId('body-build-line')).toHaveAttribute('data-build', 'woman');
    await expect(page.getByTestId('body-build-line')).toHaveAttribute('data-why', 'chosen');

    const second = await browser.newContext();
    try {
      await useSession(second, org);
      const other = await second.newPage();
      await openMeasurements(other, id);
      await expect(other.getByTestId('body-build-line')).toHaveAttribute('data-build', 'woman');
      await expect(other.getByTestId('body-figure')).toHaveAttribute('data-build', 'woman');
    } finally {
      await second.close();
    }
  });

  test('the view switch is one tab stop, moved with the arrow keys', async ({ page, context }) => {
    const org = await seedOrg('body-view-keys');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', 'female', { chest: 90, waist: 70, hips: 96 });
    await openMeasurements(page, id);
    const views = page.getByTestId('body-views');
    await expect(views.getByRole('radio')).toHaveCount(3);
    await expect(views.locator('[tabindex="0"]')).toHaveCount(1);
    await page.getByTestId('body-view-front').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('body-view-side')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('data-view', 'side');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('data-view', 'back');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('aria-label', /^Back view of a body drawn at /);
    await expect(views.locator('[tabindex="0"]')).toHaveCount(1);
  });
});

test.describe('the Sizes & Measurements roster draws each person\'s body', () => {
  test('a figure per measured character on their build, and a dashed "Not measured" outline otherwise', async ({ page, context }) => {
    const org = await seedOrg('body-view-roster');
    await useSession(context, org);
    const measured = await seedCharacter(org, 'Vesna', 'female', { chest: 88, waist: 68, hips: 94 });
    const unmeasured = await seedCharacter(org, 'Dragutin Milosavljevic', 'male');
    const noBuild = await seedCharacter(org, 'Harbour Master', null, { chest: 100, waist: 90, hips: 100 });

    await page.goto('/measurements');
    const cards = page.getByTestId('sizes-card');
    // Counted first, against the characters this org has — never asserted over a list that may be empty.
    await expect(cards).toHaveCount(3);
    await expect(page.getByTestId('cast-count')).toHaveText('3');

    const card = (id: string) => page.locator(`[data-testid="sizes-card"][data-character="${id}"]`);
    await expect(card(measured).getByTestId('body-mini')).toHaveAttribute('data-state', 'drawn');
    await expect(card(measured).getByTestId('body-mini-figure')).toHaveAttribute('data-build', 'woman');

    await expect(card(unmeasured).getByTestId('body-mini')).toHaveAttribute('data-state', 'unmeasured');
    await expect(card(unmeasured).getByTestId('body-mini-empty')).toBeVisible();
    await expect(card(unmeasured).getByTestId('body-mini')).toContainText('Not measured');
    await expect(card(unmeasured).getByTestId('body-mini-figure')).toHaveCount(0);

    // Measured, but nobody recorded a gender or chose a build: still no guessed body.
    await expect(card(noBuild).getByTestId('body-mini')).toHaveAttribute('data-state', 'no-build');
    await expect(card(noBuild).getByTestId('body-mini-figure')).toHaveCount(0);

    // Every unmeasured card, by identity: the outline, never a figure.
    const unmeasuredCards = page.locator('[data-testid="sizes-card"].is-unmeasured');
    await expect(unmeasuredCards).toHaveCount(1);
    for (const one of await unmeasuredCards.all()) {
      await expect(one.getByTestId('body-mini-empty')).toBeVisible();
      await expect(one.getByTestId('body-mini-figure')).toHaveCount(0);
    }
  });
});
