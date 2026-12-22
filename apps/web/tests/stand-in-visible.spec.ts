/**
 * THE STAND-IN PHOTOGRAPH WHERE THE CLIENT LOOKS (22 Dec).
 *
 * The photographs used to show only on a measurement specification, after
 * "Show a woman" there. A studio with characters and no specification saw a
 * drawn outline everywhere. In a fresh org, through the real stack:
 *
 *   - a character's Measurements tab offers Show a woman / Show a man, and
 *     shows NO stand-in before a person chooses — nothing guessed;
 *   - choosing shows the regular figure's photograph, says why, calls it a
 *     stand-in and not this person, and is still there in a second browser;
 *   - typing girths into the table moves it to the closest figure;
 *   - a recorded gender gives the body without a choice, and says so;
 *   - the Sizes & Measurements cards show the chosen stand-in, still count
 *     the character as not measured, and offer the choice where there is none.
 *
 * Identities throughout: test ids, `data-stand-in`, `data-character`.
 */
import postgres from 'postgres';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { STAND_IN_WHY } from '../lib/stand-ins';

async function seedCharacter(
  org: Seeded, name: string, gender: 'male' | 'female' | null, build: 'woman' | 'man' | null = null,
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
    if (build !== null) {
      await sql`
        insert into character_measurements (org_id, project_id, character_id, build)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, ${build})`;
    }
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openTab(page: Page, id: string): Promise<Locator> {
  await page.goto(`/characters/${id}/measurements`);
  const card = page.getByTestId('pc-body');
  await expect(card).toBeVisible();
  return card;
}

/** Decoded, not merely linked: a picture that 404s keeps its src. */
async function expectDecoded(img: Locator): Promise<void> {
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0))).toBe(900);
}

test.describe('the stand-in on a character\'s Measurements tab', () => {
  test('nothing is guessed before a choice; Show a woman shows her, and the choice is kept for a teammate', async ({ page, context, browser }) => {
    const org = await seedOrg('standin-tab-choose');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null);
    const card = await openTab(page, id);

    // Before a choice: the question, and no stand-in anywhere on the page.
    await expect(card).toHaveAttribute('data-state', 'choose');
    await expect(card.getByTestId('pc-body-choose')).toContainText('Nobody has recorded Vesna’s gender, so no body is guessed');
    await expect(card.getByTestId('pc-body-show-woman')).toBeVisible();
    await expect(card.getByTestId('pc-body-show-man')).toBeVisible();
    await expect(page.locator('[data-stand-in]')).toHaveCount(0);
    await expect(page.getByTestId('body-standin-photo')).toHaveCount(0);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/characters/${id}/build`) && r.request().method() === 'PUT' && r.ok()),
      card.getByTestId('pc-body-show-woman').click(),
    ]);
    await expect(card).toHaveAttribute('data-state', 'photo');
    await expect(card).toHaveAttribute('data-build', 'woman');
    const photo = card.getByTestId('body-standin-photo');
    await expect(photo).toHaveAttribute('data-stand-in', 'woman-regular');
    const img = photo.locator('img');
    await expect(img).toHaveAttribute('src', '/stand-ins/woman-regular-front.webp');
    await expectDecoded(img);
    await expect(img).toHaveAttribute('alt', 'Woman · Regular stand-in, front view — not this person');
    await expect(card.getByTestId('body-standin-caption')).toContainText(`Woman · Regular stand-in — ${STAND_IN_WHY.unmeasured}, not this person.`);
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-why', 'chosen');
    // No tape claims a measurement nobody took.
    await expect(photo.locator('[data-testid^="body-standin-tape-"]')).toHaveCount(0);

    // Side, then the drawing: the same switches as the Body view.
    await card.getByTestId('pc-body-view-side').click();
    await expect(img).toHaveAttribute('src', '/stand-ins/woman-regular-side.webp');
    await card.getByTestId('pc-body-show-drawing').click();
    await expect(card).toHaveAttribute('data-state', 'drawing');
    await expect(card.getByTestId('body-standin-photo')).toHaveCount(0);
    await card.getByTestId('pc-body-show-photo').click();
    await expect(card).toHaveAttribute('data-state', 'photo');

    // Stored on the character: a second browser, nobody's local choice, sees her too.
    const second = await browser.newContext();
    try {
      await useSession(second, org);
      const other = await second.newPage();
      const again = await openTab(other, id);
      await expect(again).toHaveAttribute('data-state', 'photo');
      await expect(again.getByTestId('body-standin-photo')).toHaveAttribute('data-stand-in', 'woman-regular');
      // Once on the page: the readings lower down draw no second body, and say where the body is.
      await expect(other.getByTestId('body-standin-photo')).toHaveCount(1);
      await expect(other.getByTestId('body-view')).toHaveAttribute('data-figure', 'above');
      await expect(other.getByTestId('body-shown-above')).toHaveText('The body is shown at the top of this tab.');
    } finally {
      await second.close();
    }
  });

  test('girths typed into the table move her to the closest figure, each on its tape', async ({ page, context }) => {
    const org = await seedOrg('standin-tab-girths');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null, 'woman');
    const card = await openTab(page, id);
    await expect(card.getByTestId('body-standin-photo')).toHaveAttribute('data-stand-in', 'woman-regular');

    await page.locator('[data-testid="pc-measure-group"][data-group="Upper body"]').click();
    for (const [field, value] of [['chestCm', '100'], ['waistCm', '72']] as const) {
      const cell = page.getByTestId(`pc-m-${field}`);
      await cell.pressSequentially(value);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/api/characters/${id}/measurements`) && r.request().method() === 'PUT' && r.ok()),
        cell.press('Enter'),
      ]);
    }
    await page.locator('[data-testid="pc-measure-group"][data-group="Lower body"]').click();
    const hips = page.getByTestId('pc-m-hipsCm');
    await hips.pressSequentially('107');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/characters/${id}/measurements`) && r.request().method() === 'PUT' && r.ok()),
      hips.press('Enter'),
    ]);

    const photo = card.getByTestId('body-standin-photo');
    await expect(photo).toHaveAttribute('data-stand-in', 'woman-curvy');
    await expect(card.getByTestId('body-standin-caption')).toContainText(STAND_IN_WHY.closest);
    await expect(photo.getByTestId('body-standin-tape-chest')).toHaveText('Chest 100 cm');
    await expect(photo.getByTestId('body-standin-tape-waist')).toHaveText('Waist 72 cm');
    await expect(photo.getByTestId('body-standin-tape-hip')).toHaveText('Hip 107 cm');
    // The choice survived three whole-profile saves from the table.
    await expect(card).toHaveAttribute('data-build', 'woman');
  });

  test('a recorded gender gives the body without a choice, and says where it came from', async ({ page, context }) => {
    const org = await seedOrg('standin-tab-gender');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Dragutin Milosavljevic', 'male');
    const card = await openTab(page, id);
    await expect(card).toHaveAttribute('data-state', 'photo');
    await expect(card.getByTestId('pc-body-choose')).toHaveCount(0);
    await expect(card.getByTestId('body-standin-photo')).toHaveAttribute('data-stand-in', 'man-regular');
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-why', 'gender');
    await expect(card.getByTestId('pc-body-build')).toContainText('Shown on an adult man’s build (from the character’s gender)');
  });
});

test.describe('the stand-in on the Sizes & Measurements cards', () => {
  test('a chosen body shows its stand-in and is still not measured; no body offers the choice', async ({ page, context }) => {
    const org = await seedOrg('standin-sizes');
    await useSession(context, org);
    const chosen = await seedCharacter(org, 'Vesna', null, 'woman');
    const none = await seedCharacter(org, 'Harbour Master', null);

    await page.goto('/measurements');
    const cards = page.getByTestId('sizes-card');
    await expect(cards).toHaveCount(2);
    // Choosing a body is not measuring: nobody is measured.
    await expect(page.getByTestId('measured-count')).toHaveText('0 of 2');

    const card = (id: string) => page.locator(`[data-testid="sizes-card"][data-character="${id}"]`);
    const mini = card(chosen).getByTestId('body-mini');
    await expect(mini).toHaveAttribute('data-shows', 'stand-in');
    await expect(mini).toHaveAttribute('data-stand-in', 'woman-regular');
    await expect(mini).toContainText('Stand-in · not this person');
    const img = card(chosen).getByTestId('body-mini-standin');
    await expect(img).toHaveAttribute('alt', 'Woman · Regular stand-in, front view — not this person');
    await expectDecoded(img);

    await expect(card(none).getByTestId('body-mini')).toHaveAttribute('data-shows', 'outline');
    await expect(card(none).locator('[data-stand-in]')).toHaveCount(0);
    const choose = card(none).getByTestId('body-mini-choose');
    await expect(choose).toHaveAttribute('href', `/characters/${none}/measurements`);
    await choose.click();
    await expect(page.getByTestId('pc-body')).toHaveAttribute('data-state', 'choose');
  });
});

test.describe('the stand-in on the fitting page before any photograph', () => {
  test('the empty Photo tab asks for a body, then stands the fitting on her, and the choice is the specification\'s', async ({ page, context }) => {
    const org = await seedOrg('standin-fitting-empty');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    await page.getByTestId('new-spec').click();
    await page.getByTestId('spec-name-input').fill('Vesna — first fitting');
    await Promise.all([
      page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
      page.getByTestId('create-spec').click(),
    ]);
    const workspace = page.getByTestId('actor-workspace');
    await expect(workspace).toHaveAttribute('data-mode', 'photo');
    const empty = page.getByTestId('actor-empty');

    // No body chosen: the choice and the upload, and no stand-in anywhere.
    await expect(empty).toHaveAttribute('data-body', 'none');
    await expect(page.getByTestId('actor-empty-kinds').getByRole('button')).toHaveCount(2);
    await expect(page.getByTestId('actor-empty-upload')).toBeEnabled();
    await expect(page.getByTestId('body-standin-photo')).toHaveCount(0);

    await Promise.all([
      page.waitForResponse((r) => /\/measurement-specs\/[0-9a-f-]+$/.test(r.url()) && r.request().method() === 'PATCH' && r.ok()),
      page.getByTestId('actor-empty-kind-woman').click(),
    ]);
    await expect(empty).toHaveAttribute('data-body', 'stand-in');
    const hero = page.getByTestId('actor-empty-body').getByTestId('body-standin-photo');
    await expect(hero).toHaveAttribute('data-stand-in', 'woman-regular');
    await expectDecoded(hero.locator('img'));
    await expect(page.getByTestId('actor-empty-kinds')).toHaveCount(0);

    // The side tab shows her side, and a reload keeps her: the body is the specification's.
    await page.getByTestId('actor-view-side').click();
    await expect(hero.locator('img')).toHaveAttribute('src', '/stand-ins/woman-regular-side.webp');
    await page.reload();
    await expect(page.getByTestId('actor-empty')).toHaveAttribute('data-body', 'stand-in');
    await expect(page.getByTestId('actor-empty-body').getByTestId('body-standin-photo')).toHaveAttribute('data-stand-in', 'woman-regular');
  });
});
