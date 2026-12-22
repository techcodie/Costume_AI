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

/**
 * The Body view opens on a stand-in PHOTOGRAPH where the build is an adult's
 * (components/body/StandInPhoto.tsx), and remembers Photo or Drawing per
 * browser. These tests read the DRAWING, so they keep that choice before the
 * page loads; the photograph has its own test below.
 */
async function openMeasurements(page: Page, characterId: string, show: 'drawing' | 'photo' = 'drawing'): Promise<void> {
  await page.addInitScript((kept) => { window.localStorage.setItem('costume.body.show', kept); }, show);
  await page.goto(`/characters/${characterId}/measurements`);
  await expect(page.getByTestId('measurements-and-body')).toBeVisible();
}

const chestMarker = (page: Page) => page.getByTestId('body-figure').locator('[data-region="chest"]');

/*
 * 22 Dec: THE BODY IS SHOWN ONCE ON THE TAB. These tests used to read the Body
 * view beside the form lower down; that panel is now the READINGS only
 * (BodyView `figure={false}`), and the figure, the photograph, the switches and
 * the build choice live in the card at the top (CharacterBodyCard.tsx). Each
 * test asserts the same facts where they now live — the typing still happens in
 * the form below, and the card draws what it holds, as typed.
 */
const bodyCard = (page: Page) => page.getByTestId('pc-body');

test.describe('the body on a character\'s Measurements tab', () => {
  test('typing a chest key by key draws the chest drawBody gives, and an unmeasured knee says what it used', async ({ page, context }) => {
    const org = await seedOrg('body-view-type');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', 'male');
    await openMeasurements(page, id);
    const card = bodyCard(page);

    // Nothing measured: an outline, never a figure.
    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'unmeasured');
    await expect(card).toHaveAttribute('data-drawing', 'unmeasured');
    await expect(card.getByTestId('body-unmeasured')).toContainText('Not measured yet — type the first measurement and the body appears');
    await expect(page.getByTestId('body-figure')).toHaveCount(0);

    // Typed in the form below; drawn in the card above, at once, and tagged Unsaved there.
    await page.getByTestId('field-chestCm').pressSequentially('102');
    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');
    await expect(card).toHaveAttribute('data-drawing', 'drawn');
    await expect(card.getByTestId('body-unsaved')).toBeVisible();

    const expected = drawBody({ numbers: { chestCm: 102 }, build: 'man', view: 'front' })
      .regions.find((r) => r.region === 'chest');
    if (expected === undefined) throw new Error('drawBody drew no chest');
    await expect(card.getByTestId('body-figure')).toHaveCount(1);
    await expect(chestMarker(page)).toHaveAttribute('data-drawn-cm', String(expected.drawnCm));
    await expect(chestMarker(page)).toHaveAttribute('data-source', 'measured');

    // The accessible name is built from the same callouts.
    await expect(card.getByTestId('body-figure')).toHaveAttribute('aria-label', 'Front view of a body drawn at chest 102 cm');

    // The knee nobody measured, with the thigh unmeasured too, is the build's — in the readings, and on the figure.
    await expect(page.getByTestId('body-view').getByTestId('body-value-kneeCm')).toContainText('Not measured — drawn from the build');
    const knee = drawBody({ numbers: { chestCm: 102 }, build: 'man', view: 'front' }).regions.find((r) => r.region === 'knee');
    await expect(card.getByTestId('body-figure').locator('[data-region="knee"]')).toHaveAttribute('data-drawn-cm', String(knee?.drawnCm));
    await expect(card.getByTestId('body-figure').locator('[data-region="knee"]')).toHaveAttribute('data-source', 'build');

    // Saving clears the tag; the figure is now the saved numbers.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurements') && r.request().method() === 'PUT' && r.ok()),
      page.getByTestId('save-measurements').click(),
    ]);
    await expect(page.getByTestId('saved')).toBeVisible();
    await expect(page.getByTestId('body-unsaved')).toHaveCount(0);
    await expect(chestMarker(page)).toHaveAttribute('data-drawn-cm', String(expected.drawnCm));
  });

  test('a male character opens on the man\'s build, from the recorded gender', async ({ page, context }) => {
    const org = await seedOrg('body-view-gender');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Dragutin Milosavljevic', 'male', { chest: 102, waist: 86, hips: 98 });
    await openMeasurements(page, id);
    const line = bodyCard(page).getByTestId('pc-body-build');
    await expect(line).toHaveAttribute('data-build', 'man');
    await expect(line).toHaveAttribute('data-why', 'gender');
    await expect(line).toContainText('Drawn on an adult man’s build (from the character’s gender)');
    await expect(bodyCard(page).getByTestId('body-figure')).toHaveAttribute('data-build', 'man');
  });

  test('with no gender nothing is drawn until a build is chosen, and the choice survives a second browser context', async ({ page, context, browser }) => {
    const org = await seedOrg('body-view-build');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null, { chest: 90, waist: 70, hips: 96 });
    await openMeasurements(page, id);
    const card = bodyCard(page);

    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'no-build');
    await expect(card).toHaveAttribute('data-state', 'choose');
    await expect(page.getByTestId('body-figure')).toHaveCount(0);
    /* Woman, man, or a child — the same three bodies the panel below used to offer. */
    await expect(card.getByTestId('pc-body-kinds').getByRole('button')).toHaveCount(3);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/characters/${id}/build`) && r.request().method() === 'PUT' && r.ok()),
      card.getByTestId('pc-body-show-woman').click(),
    ]);
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-build', 'woman');
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-why', 'chosen');

    const second = await browser.newContext();
    try {
      await useSession(second, org);
      const other = await second.newPage();
      await openMeasurements(other, id);
      await expect(bodyCard(other).getByTestId('pc-body-build')).toHaveAttribute('data-build', 'woman');
      await expect(bodyCard(other).getByTestId('body-figure')).toHaveAttribute('data-build', 'woman');
    } finally {
      await second.close();
    }
  });

  /*
   * The Body view beside the form used to take a choice made with typing
   * unsaved into the form's draft, saved with the numbers. The card stores a
   * choice by itself and refreshes the page, which starts the form again from
   * the saved numbers — so with typing unsaved it must hand the choice to the
   * form instead, or the typing is gone.
   */
  test('a body chosen in the card while the form below holds unsaved numbers keeps them, and Save stores both', async ({ page, context, browser }) => {
    const org = await seedOrg('body-view-build-unsaved');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null);
    await openMeasurements(page, id);
    const card = bodyCard(page);
    await expect(card).toHaveAttribute('data-state', 'choose');

    let buildPuts = 0;
    page.on('request', (r) => { if (r.url().includes(`/api/characters/${id}/build`) && r.method() === 'PUT') buildPuts += 1; });

    await page.getByTestId('field-chestCm').pressSequentially('96');
    await page.getByTestId('field-waistCm').pressSequentially('78');
    await expect(card.getByTestId('body-unsaved')).toBeVisible();

    await card.getByTestId('pc-body-show-woman').click();
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-build', 'woman');
    await expect(card.getByTestId('body-figure')).toHaveAttribute('data-build', 'woman');
    await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');
    await expect(page.getByTestId('field-chestCm')).toHaveValue('96');
    await expect(page.getByTestId('field-waistCm')).toHaveValue('78');
    await expect(card.getByTestId('body-unsaved')).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurements') && r.request().method() === 'PUT' && r.ok()),
      page.getByTestId('save-measurements').click(),
    ]);
    await expect(page.getByTestId('saved')).toBeVisible();
    await expect(card.getByTestId('body-unsaved')).toHaveCount(0);
    // The choice went with the numbers, in the form's own save; nothing stored it separately.
    expect(buildPuts).toBe(0);

    // Both were stored: a second visitor sees the woman's build and the typed numbers.
    const second = await browser.newContext();
    try {
      await useSession(second, org);
      const other = await second.newPage();
      await openMeasurements(other, id);
      await expect(bodyCard(other).getByTestId('pc-body-build')).toHaveAttribute('data-build', 'woman');
      await expect(other.getByTestId('field-chestCm')).toHaveValue('96');
      await expect(other.getByTestId('field-waistCm')).toHaveValue('78');
    } finally {
      await second.close();
    }
  });

  test('the view switch is one tab stop, moved with the arrow keys', async ({ page, context }) => {
    const org = await seedOrg('body-view-keys');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', 'female', { chest: 90, waist: 70, hips: 96 });
    await openMeasurements(page, id);
    const views = page.getByTestId('pc-body-views');
    await expect(views.getByRole('radio')).toHaveCount(3);
    await expect(views.locator('[tabindex="0"]')).toHaveCount(1);
    await page.getByTestId('pc-body-view-front').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('pc-body-view-side')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('data-view', 'side');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('data-view', 'back');
    await expect(page.getByTestId('body-figure')).toHaveAttribute('aria-label', /^Back view of a body drawn at /);
    await expect(views.locator('[tabindex="0"]')).toHaveCount(1);
  });

  test('an adult opens on the closest stand-in photograph, called a stand-in, with each number on its tape', async ({ page, context }) => {
    const org = await seedOrg('body-view-photo');
    await useSession(context, org);
    /* A full bust and hip over a narrow waist: the curvy figure's numbers. */
    const id = await seedCharacter(org, 'Vesna', 'female', { chest: 100, waist: 72, hips: 107 });
    await openMeasurements(page, id, 'photo');
    const card = bodyCard(page);

    const photo = card.getByTestId('body-standin-photo');
    const img = photo.locator('img');
    await expect(photo).toHaveAttribute('data-stand-in', 'woman-curvy');
    await expect(img).toHaveAttribute('src', '/stand-ins/woman-curvy-front.webp');
    /* Decoded, not merely linked: a picture that 404s keeps its src. */
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0))).toBe(900);
    /* Never this person, in the caption and in the accessible name alike. */
    await expect(img).toHaveAttribute('alt', 'Woman · Curvy stand-in, front view — not this person');
    await expect(card.getByTestId('body-standin-caption')).toContainText('Woman · Curvy stand-in — the figure closest to these measurements, not this person');
    await expect(card.getByTestId('body-standin-tape-chest')).toHaveText('Chest 100 cm');
    await expect(card.getByTestId('body-standin-tape-waist')).toHaveText('Waist 72 cm');
    await expect(card.getByTestId('body-standin-tape-hip')).toHaveText('Hip 107 cm');
    /* Shoulder and thigh were never measured, so no tape claims them. */
    await expect(card.getByTestId('body-standin-tape-shoulder')).toHaveCount(0);
    await expect(card.getByTestId('body-standin-tape-thigh')).toHaveCount(0);
    await expect(page.getByTestId('body-figure')).toHaveCount(0);
    /* A photograph is shown, not drawn, and the line under it says so. */
    await expect(card.getByTestId('pc-body-build')).toContainText('Shown on an adult woman’s build');
    /* Every reading stands beside the picture, none over the body (they used to sit on the right arm). */
    const pic = await photo.locator('.bodyv__photo-pic').boundingBox();
    expect(pic, 'the picture has a box').not.toBeNull();
    for (const region of ['chest', 'waist', 'hip']) {
      const label = await card.getByTestId(`body-standin-tape-${region}`).boundingBox();
      expect(label, `the ${region} reading has a box`).not.toBeNull();
      expect(label?.x ?? -1, `the ${region} reading starts right of the picture`)
        .toBeGreaterThanOrEqual((pic?.x ?? Number.POSITIVE_INFINITY) + (pic?.width ?? 0));
    }

    /* The back is the same figure's. */
    await card.getByTestId('pc-body-view-back').click();
    await expect(img).toHaveAttribute('src', '/stand-ins/woman-curvy-back.webp');

    /* The drawing is one press away, and the choice is kept in this browser. */
    await card.getByTestId('pc-body-show-drawing').click();
    await expect(card.getByTestId('body-figure')).toBeVisible();
    await expect(photo).toHaveCount(0);
    await expect(card.getByTestId('pc-body-build')).toContainText('Drawn on an adult woman’s build');
    const again = await context.newPage();
    await again.goto(`/characters/${id}/measurements`);
    await expect(bodyCard(again).getByTestId('body-figure')).toBeVisible();
    await expect(again.getByTestId('pc-body-show-drawing')).toHaveAttribute('aria-checked', 'true');
  });

  test('a child is drawn, never photographed', async ({ page, context }) => {
    const org = await seedOrg('body-view-child');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', null, { chest: 64, waist: 56, hips: 66 });
    await openMeasurements(page, id, 'photo');
    const card = bodyCard(page);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/characters/${id}/build`) && r.request().method() === 'PUT' && r.ok()),
      card.getByTestId('pc-body-show-child').click(),
    ]);
    await expect(card.getByTestId('pc-body-build')).toHaveAttribute('data-build', 'child');
    await expect(card).toHaveAttribute('data-state', 'child');
    await expect(card.getByTestId('body-figure')).toBeVisible();
    await expect(page.getByTestId('pc-body-shows')).toHaveCount(0);
    await expect(page.getByTestId('body-standin-photo')).toHaveCount(0);
  });

  test('the tab shows exactly one body: one photograph, or one figure, and the readings below draw neither', async ({ page, context }) => {
    const org = await seedOrg('body-view-once');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna', 'female', { chest: 100, waist: 72, hips: 107 });
    await openMeasurements(page, id, 'photo');
    const readings = page.getByTestId('body-view');

    // Photo: one stand-in photograph on the whole page, and no drawn figure.
    await expect(bodyCard(page).getByTestId('body-standin-photo')).toHaveAttribute('data-stand-in', 'woman-curvy');
    await expect(page.getByTestId('body-standin-photo')).toHaveCount(1);
    await expect(page.getByTestId('body-figure')).toHaveCount(0);

    // The readings: the list, the provenance and the actions, a heading that says where the body is — and no body.
    await expect(readings).toHaveAttribute('data-figure', 'above');
    await expect(readings.getByRole('heading', { level: 3 })).toHaveText('Readings');
    await expect(readings.getByTestId('body-shown-above')).toHaveText('The body is shown at the top of this tab.');
    await expect(readings.getByTestId('body-numbers')).toBeVisible();
    await expect(readings.getByTestId('body-value-chestCm')).toBeVisible();
    await expect(readings.getByTestId('body-open-fitting')).toBeVisible();
    await expect(readings.getByTestId('body-fit-card')).toBeVisible();
    for (const none of ['body-standin-photo', 'body-figure', 'body-empty-outline', 'body-views', 'body-shows', 'body-builds', 'body-build-line']) {
      await expect(readings.getByTestId(none), `the readings draw no ${none}`).toHaveCount(0);
    }

    // Drawing: one figure on the whole page, and no photograph.
    await bodyCard(page).getByTestId('pc-body-show-drawing').click();
    await expect(bodyCard(page).getByTestId('body-figure')).toBeVisible();
    await expect(page.getByTestId('body-figure')).toHaveCount(1);
    await expect(page.getByTestId('body-standin-photo')).toHaveCount(0);
  });
});

test.describe('the Sizes & Measurements roster draws each person\'s body', () => {
  /*
   * 22 Dec: where a woman's or a man's build is known (chosen, or from the
   * recorded gender) the card shows the stand-in PHOTOGRAPH by default, as the
   * Body view does, measured or not; Drawing (kept per browser) brings the
   * drawn figure back. A body nobody chose is still never shown.
   */
  test('a stand-in per character whose build is known, a drawn figure under Drawing, and an outline otherwise', async ({ page, context }) => {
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
    await expect(card(measured).getByTestId('body-mini')).toHaveAttribute('data-shows', 'stand-in');
    await expect(card(measured).getByTestId('body-mini')).toHaveAttribute('data-stand-in', /^woman-/);
    await expect(card(measured).getByTestId('body-mini-figure')).toHaveCount(0);

    // Unmeasured, with a recorded gender: the regular figure, said to be a stand-in.
    await expect(card(unmeasured).getByTestId('body-mini')).toHaveAttribute('data-state', 'unmeasured');
    await expect(card(unmeasured).getByTestId('body-mini')).toHaveAttribute('data-stand-in', 'man-regular');
    await expect(card(unmeasured).getByTestId('body-mini')).toContainText('Stand-in · not this person');
    await expect(card(unmeasured).getByTestId('body-mini-figure')).toHaveCount(0);

    // Measured, but nobody recorded a gender or chose a build: still no guessed body.
    await expect(card(noBuild).getByTestId('body-mini')).toHaveAttribute('data-state', 'no-build');
    await expect(card(noBuild).getByTestId('body-mini')).toHaveAttribute('data-shows', 'outline');
    await expect(card(noBuild).getByTestId('body-mini-figure')).toHaveCount(0);
    await expect(card(noBuild).locator('[data-stand-in]')).toHaveCount(0);

    // Drawing, kept in this browser: the drawn figure on the measured card, the outline on the unmeasured one.
    await page.evaluate(() => { window.localStorage.setItem('costume.body.show', 'drawing'); });
    await page.reload();
    await expect(cards).toHaveCount(3);
    await expect(card(measured).getByTestId('body-mini')).toHaveAttribute('data-shows', 'figure');
    await expect(card(measured).getByTestId('body-mini-figure')).toHaveAttribute('data-build', 'woman');
    await expect(card(unmeasured).getByTestId('body-mini')).toHaveAttribute('data-shows', 'outline');
    await expect(card(unmeasured).getByTestId('body-mini-empty')).toBeVisible();
    await expect(card(unmeasured).getByTestId('body-mini')).toContainText('Not measured');

    // Every unmeasured card, by identity: never a drawn figure.
    const unmeasuredCards = page.locator('[data-testid="sizes-card"].is-unmeasured');
    await expect(unmeasuredCards).toHaveCount(1);
    for (const one of await unmeasuredCards.all()) {
      await expect(one.getByTestId('body-mini-figure')).toHaveCount(0);
    }
  });
});
