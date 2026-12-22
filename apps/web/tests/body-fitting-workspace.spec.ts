/**
 * THE FITTING WORKSPACE, ONE CLICK FROM THE BODY VIEW (Update 5, Prompt 14d).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * In a fresh org:
 *
 *   - "Open the fitting workspace" makes the character's own specification
 *     with their numbers copied in, and the next click opens that same one;
 *   - with two, it lists both by name and last change and opens neither;
 *   - the workspace still opens on Photo, whose empty box now says what to do
 *     and shows the body these numbers describe, with a way to Fitting;
 *   - every tab says what it is for, in one line;
 *   - with no photograph, Body stands on the stand-in photograph closest to
 *     her measurements (lib/stand-ins.ts), named as a stand-in and not this
 *     person. A specification with no body kind keeps the neutral mannequin:
 *     stand-in-photos.spec.ts.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

async function seedCharacter(org: Seeded, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name.toUpperCase()}, ${name}, 1, 1) returning id`;
    const id = c?.id ?? '';
    await sql`
      insert into character_profiles (character_id, org_id, gender, updated_by)
      values (${id}::uuid, ${org.orgId}::uuid, 'female', ${org.userId}::uuid)`;
    await sql`
      insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, hips_cm)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, 168, 88, 68, 94)`;
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openFittingFromBody(page: Page, characterId: string): Promise<void> {
  await page.goto(`/characters/${characterId}/measurements`);
  await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');
  await page.getByTestId('body-open-fitting').click();
}

const specId = (url: string): string => new URL(url).pathname.split('/').pop() ?? '';

test.describe('the fitting workspace, from the Body view', () => {
  test('makes the character\'s own specification with their numbers in it, then opens that same one', async ({ page, context }) => {
    const org = await seedOrg('body-fitting-open');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna');

    await openFittingFromBody(page, id);
    await page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/);
    const first = specId(page.url());
    await expect(page.getByTestId('actor-workspace')).toBeVisible();

    const read = await page.request.get(`/api/measurement-specs/${first}`);
    expect(read.ok()).toBe(true);
    const spec = await read.json() as {
      name: string; simulationBodyKind: string | null; poms: { bodyRegion: string | null; baseValueCm: number }[];
    };
    expect(spec.name).toBe('Vesna — body');
    // Her recorded gender starts the croquis on the woman's build.
    expect(spec.simulationBodyKind).toBe('woman');
    expect(spec.poms.map((p) => p.bodyRegion).sort()).toEqual(['chest', 'height', 'hip', 'waist']);
    expect(spec.poms.find((p) => p.bodyRegion === 'chest')?.baseValueCm).toBe(88);

    await openFittingFromBody(page, id);
    await page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/);
    expect(specId(page.url())).toBe(first);
  });

  test('with two, lists both by name and last change, and opens neither', async ({ page, context }) => {
    const org = await seedOrg('body-fitting-several');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna');
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    const made: string[] = [];
    try {
      for (const name of ['Vesna — first fitting', 'Vesna — second fitting']) {
        const [s] = await sql<{ id: string }[]>`
          insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label)
          values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, ${name}, array['Vesna'], 'Vesna') returning id`;
        made.push(s?.id ?? '');
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
    await openFittingFromBody(page, id);
    const choices = page.getByTestId('body-fitting-choices');
    await expect(choices.locator('li')).toHaveCount(2);
    for (const spec of made) {
      await expect(choices.locator(`li[data-specification="${spec}"]`)).toContainText('changed');
    }
    await expect(choices).toContainText('Vesna — first fitting');
    await expect(choices).toContainText('Vesna — second fitting');
    expect(page.url()).toContain(`/characters/${id}/measurements`);
  });

  test('opens on Photo, whose empty box says what to do and shows the body these numbers describe; every tab says what it is for', async ({ page, context }) => {
    const org = await seedOrg('body-fitting-photo');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna');
    await openFittingFromBody(page, id);
    await page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/);

    await expect(page.getByTestId('actor-workspace')).toHaveAttribute('data-mode', 'photo');
    await expect(page.getByTestId('actor-empty')).toContainText('No front photo yet — upload one to mark measurements on it.');
    await expect(page.getByTestId('actor-empty-upload')).toBeEnabled();
    /* A woman's build, so until a photograph is uploaded the empty box holds her stand-in photograph, large,
       labelled as one, with a tape at each measured girth (22 Dec) — it used to be a 60px drawn figure. */
    await expect(page.getByTestId('actor-empty')).toHaveAttribute('data-body', 'stand-in');
    const hero = page.getByTestId('actor-empty-body').getByTestId('body-standin-photo');
    await expect(hero).toHaveAttribute('data-stand-in', /^woman-/);
    await expect(hero.locator('img')).toHaveAttribute('alt', /stand-in, front view — not this person$/);
    await expect(page.getByTestId('actor-empty')).toContainText('Until then these measurements stand on a stand-in, who is not the actor.');
    /* Nothing to select, measure or calibrate on, and nothing to zoom: not shown until there is a photograph. */
    await expect(page.getByTestId('actor-tool-measure')).toHaveCount(0);
    await expect(page.getByTestId('actor-zoom-in')).toHaveCount(0);
    /* The way to Fitting now sits beside the picture, under the upload, not inside the picture's column. */
    await expect(page.getByTestId('actor-empty')).toContainText('The body these measurements describe — open Fitting to work on it.');

    const line = page.getByTestId('actor-tab-line');
    await expect(line).toHaveText('Mark measurements on the actor’s photograph.');
    const lines: [string, string][] = [
      ['points', 'Place the body’s landmarks.'],
      ['body', 'Preview other numbers; nothing is saved until you save.'],
      ['reference', 'Read proportions from any picture.'],
      ['simulation', 'The croquis, garments and ease.'],
    ];
    for (const [mode, text] of lines) {
      await page.getByTestId(`actor-mode-${mode}`).click();
      await expect(line).toHaveAttribute('data-mode', mode);
      await expect(line).toHaveText(text);
    }

    // The empty box's way to Fitting goes there.
    await page.getByTestId('actor-mode-photo').click();
    await page.getByTestId('actor-empty-open-fitting').click();
    await expect(page.getByTestId('actor-workspace')).toHaveAttribute('data-mode', 'simulation');
  });

  test('with no photograph, Body stands on the closest stand-in photograph and says whose body it is not', async ({ page, context }) => {
    const org = await seedOrg('body-fitting-standin');
    await useSession(context, org);
    const id = await seedCharacter(org, 'Vesna');
    await openFittingFromBody(page, id);
    await page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/);
    await page.getByTestId('actor-mode-points').click();
    /* Her 88 / 68 / 94 are nearest the regular woman's figure (closestStandIn). */
    await expect(page.getByTestId('body-point-frame').locator('img'))
      .toHaveAttribute('src', '/stand-ins/woman-regular-front.webp');
    await expect(page.getByTestId('body-standin-label'))
      .toHaveText('Woman · Regular stand-in — the figure closest to these measurements, not this person.');
  });
});
