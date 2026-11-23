/**
 * CHARACTERS, AS PREVIEW36 DRAWS THEM — preview36 completion (23 November 2026).
 *
 *   - the hero's looks: a look's picture where its review has one, otherwise the
 *     look sketch the cast portal draws, said to be a sketch — never initials;
 *   - Hair & Makeup's AI hairstyle generator: a picture generated through the
 *     Image workspace's image generation (the FAKE provider here), kept with the
 *     hairstyle references and labelled as generated; an uploaded one is not;
 *     the server's refusal is shown as it is;
 *   - Co-stars' style pairing, with no model: both palettes, the colours they
 *     share, a contrast figure from the two main colours, the scenes they share.
 *
 * Every test seeds its own organisation; rows are matched by id; text fields
 * are typed key by key with more than one character.
 */
import { createHash } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { contrastRatio, mainColour, ratioText, relativeLuminance, sharedColours, type PairPalette } from '../lib/style-pairing';
import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

async function character(org: Seeded, normalized: string): Promise<string> {
  return withOwner((sql) => one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
    values (${org.orgId}, ${org.projectId}::uuid, ${normalized}, ${normalized}, 1, 1) returning id`));
}

test.describe('the hero’s looks', () => {
  test('a look with no picture is drawn as its sketch, a look with one shows it, and neither is initials', async ({ page, context }) => {
    const org = await seedOrg('cp-hero-looks');
    await useSession(context, org);
    const vesna = await character(org, 'VESNA');
    const { sketched, pictured } = await withOwner(async (sql) => {
      const sketched = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, config)
        values (${org.orgId}, ${org.projectId}::uuid, ${vesna}::uuid, 'Ball gown',
                ${sql.json({ colors: { primary: '#7a1f29', secondary: '#c9a35a', accent: null }, components: { top: 'Bodice', bottom: 'Skirt', outerwear: null, footwear: null }, accessories: [] })}) returning id`);
      const pictured = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
        values (${org.orgId}, ${org.projectId}::uuid, ${vesna}::uuid, 'Travel coat') returning id`);
      const sha = createHash('sha256').update(`hero-look-${org.orgId}`).digest('hex');
      const file = await one(sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}, 'picture', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, 10, 'image/png', 'coat.png', ${org.userId}::uuid) returning id`);
      await sql`insert into look_reviews (org_id, costume_id, picture_file_id, created_by) values (${org.orgId}, ${pictured}::uuid, ${file}::uuid, ${org.userId}::uuid)`;
      return { sketched, pictured };
    });

    await page.goto(`/characters/${vesna}/identity`);
    await pageReady(page);
    const looks = page.getByTestId('profile-look');
    await expect(looks).toHaveCount(2);
    const gown = page.locator(`[data-testid="profile-look"][data-look="${sketched}"]`);
    await expect(gown).toHaveAttribute('data-shows', 'sketch');
    await expect(gown.getByTestId('look-sketch')).toHaveCount(1);
    await expect(gown.getByRole('img')).toHaveAccessibleName(/Sketch from the look’s colours/);
    await expect(page.locator(`[data-testid="profile-look"][data-look="${pictured}"]`)).toHaveAttribute('data-shows', 'picture');
    await expect(page.getByTestId('profile-looks').getByTestId('monogram')).toHaveCount(0);
    await expect(page.getByTestId('profile-looks-sketch-note')).toBeVisible();
  });
});

test.describe('the AI hairstyle generator', () => {
  let org: Seeded;
  let vesna = '';
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('cp-hair-gen');
    await useSession(context, org);
    vesna = await character(org, 'VESNA');
  });

  test('a generated hairstyle is kept with the references and labelled generated; an uploaded one is not', async ({ page }) => {
    const sha = createHash('sha256').update(`uploaded-${org.orgId}`).digest('hex');
    const uploaded = await withOwner((sql) => one(sql<{ id: string }[]>`insert into library_items (org_id, library, character_id, hm_section, title, storage_key, sha256, media_type, byte_size, created_by)
      values (${org.orgId}, 'hair_makeup', ${vesna}::uuid, 'hair', 'Salon photograph', ${`orgs/${org.orgId}/projects/x/${sha}`}, ${sha}, 'image/png', 10, ${org.userId}::uuid) returning id`));

    await page.goto(`/characters/${vesna}/hair-makeup`);
    await pageReady(page);
    const items = page.locator('[data-testid="hm-hair"] [data-testid="hm-item"]');
    await expect(items).toHaveCount(1);
    await expect(page.locator(`[data-testid="hm-item"][data-item="${uploaded}"]`)).toHaveAttribute('data-generated', 'false');

    // A starting point fills the words; typed words replace them.
    const prompt = page.getByTestId('hm-gen-prompt');
    await page.locator('[data-testid="hm-gen-preset"][data-preset="Wet bob"]').click();
    await expect(prompt).toHaveValue('wet-look bob with deep side part');
    await prompt.fill('');
    await prompt.pressSequentially('period military updo');
    await expect(prompt).toHaveValue('period military updo');
    await page.getByTestId('hm-generate').click();

    await expect(items).toHaveCount(2);
    const made = page.locator('[data-testid="hm-hair"] [data-testid="hm-item"][data-generated="true"]');
    await expect(made).toHaveCount(1);
    await expect(made).toContainText('period military updo');
    await expect(made.getByTestId('hm-generated')).toHaveText('Generated');
    await expect(made.getByRole('img')).toHaveAccessibleName('period military updo (generated image)');
    await expect(prompt).toHaveValue('');
    await expect(page.locator(`[data-testid="hm-item"][data-item="${uploaded}"]`)).toHaveAttribute('data-generated', 'false');

    // The same receipt as the Image workspace: this month's generations count it, with no brief.
    const r = await page.request.get('/api/image-generations');
    expect(r.status(), await r.text()).toBe(200);
    const list = await r.json() as { generations: { briefId: string | null; caption: string }[]; generatedThisMonth: number };
    expect(list.generatedThisMonth).toBe(1);
    expect(list.generations).toHaveLength(1);
    expect(list.generations[0]?.briefId).toBeNull();
    expect(list.generations[0]?.caption).toContain('period military updo');

    // At 320px wide the generator pushes nothing sideways.
    await page.setViewportSize({ width: 320, height: 800 });
    await expect(page.getByTestId('hm-generate')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `Hair & Makeup scrolls sideways by ${overflow}px at 320px`).toBeLessThanOrEqual(1);
  });

  test('a refusal is the server’s sentence, shown as it is, and nothing is added', async ({ page }) => {
    const sentence = 'Image generation is not set up for this studio yet, so no hairstyle can be generated.';
    await page.route('**/api/character-profile/*/hairstyles/generate', (route) => route.fulfill({
      status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'image_provider_unavailable', message: sentence }),
    }));
    await page.goto(`/characters/${vesna}/hair-makeup`);
    await pageReady(page);
    await page.getByTestId('hm-gen-prompt').pressSequentially('loose braided crown');
    await page.getByTestId('hm-generate').click();
    await expect(page.getByTestId('hm-gen-problem')).toHaveText(sentence);
    await expect(page.getByTestId('hm-hair').getByTestId('hm-item')).toHaveCount(0);
  });
});

test.describe('co-stars’ style pairing', () => {
  test('the arithmetic: luminance, contrast, the main colour and the colours shared', () => {
    expect(relativeLuminance('#ffffff')).toBe(1);
    expect(relativeLuminance('#000000')).toBe(0);
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#ffffff', '#000000')).toBe(21);
    expect(contrastRatio('#7a1f29', '#7a1f29')).toBe(1);
    // Rounded down, so a ratio just short of the threshold never reads as passing it.
    expect(ratioText(2.96)).toBe('2.9 : 1');
    const p = (id: string, kind: string, createdAt: string, hexes: string[]): PairPalette =>
      ({ id, name: id, kind, createdAt, swatches: hexes.map((hex, i) => ({ id: `${id}-${i}`, hex })) });
    // The film palette wins even when it was made after a scene palette.
    expect(mainColour([p('scene', 'scene', '2026-01-01', ['#111111']), p('film', 'film', '2026-02-01', ['#AABBCC'])]))
      .toEqual({ hex: '#aabbcc', palette: 'film' });
    expect(mainColour([p('empty', 'film', '2026-01-01', [])])).toBeNull();
    expect(sharedColours([p('a', 'film', '2026-01-01', ['#7A1F29', '#000000'])], [p('b', 'film', '2026-01-01', ['#7a1f29', '#ffffff'])]))
      .toEqual(['#7a1f29']);
  });

  test('two characters who share scenes: both palettes, the colours they share, whether they separate, and the scenes', async ({ page, context }) => {
    const org = await seedOrg('cp-pairing');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    const ids = await withOwner(async (sql) => Object.fromEntries((await sql<{ id: string; normalized: string }[]>`
      select id, normalized from characters where project_id = ${org.projectId}::uuid and normalized in ('ALEXEI', 'MARIA', 'DUBROV')`)
      .map((r) => [r.normalized, r.id]))) as Record<string, string>;
    expect(Object.keys(ids).sort()).toEqual(['ALEXEI', 'DUBROV', 'MARIA']);
    await palette(page, ids['ALEXEI'] ?? '', 'Uniform', ['#000000', '#7a1f29']);
    await palette(page, ids['MARIA'] ?? '', 'Gowns', ['#ffffff', '#7a1f29']);
    await palette(page, ids['DUBROV'] ?? '', 'Greatcoat', ['#0a0a0a']);

    await page.goto(`/characters/${ids['ALEXEI'] ?? ''}/co-stars`);
    await pageReady(page);
    const panel = page.getByTestId('style-pairing');
    // The co-star with the most shared scenes first: MARIA shares four of the fixture's scenes with ALEXEI.
    await expect(panel.getByTestId('pairing-costar')).toHaveValue(ids['MARIA'] ?? '');
    await expect(panel.getByTestId('pairing-title')).toHaveText('ALEXEI × MARIA — 4 shared scenes');
    await expect(panel.getByTestId('pairing-scene')).toHaveCount(4);
    await expect(panel.getByTestId('pairing-mine').getByTestId('pairing-palette')).toHaveCount(1);
    await expect(panel.getByTestId('pairing-theirs').getByTestId('pairing-palette')).toHaveCount(1);
    await expect(panel.getByTestId('pairing-shared-colour')).toHaveCount(1);
    await expect(panel.locator('[data-testid="pairing-shared-colour"][data-hex="#7a1f29"]')).toHaveCount(1);
    const contrast = panel.getByTestId('pairing-contrast');
    await expect(contrast).toHaveAttribute('data-separates', 'true');
    await expect(contrast).toHaveAttribute('data-ratio', '21.00');
    await expect(contrast).toContainText('21.0 : 1 — they separate on screen');

    await panel.getByTestId('pairing-costar').selectOption(ids['DUBROV'] ?? '');
    await expect(panel.getByTestId('pairing-title')).toHaveText('ALEXEI × DUBROV — 3 shared scenes');
    await expect(panel.getByTestId('pairing-scene')).toHaveCount(3);
    await expect(contrast).toHaveAttribute('data-separates', 'false');
    await expect(contrast).toContainText('close in lightness');
    await expect(panel.getByTestId('pairing-shared')).toHaveAttribute('data-count', '0');
    // Arithmetic over saved colours, never presented as a model's recommendation.
    await expect(panel).not.toContainText(/\bAI\b|recommend/i);

    // At 320px wide the pairing pushes nothing sideways.
    await page.setViewportSize({ width: 320, height: 800 });
    await expect(panel.getByTestId('pairing-title')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `Co-stars scrolls sideways by ${overflow}px at 320px`).toBeLessThanOrEqual(1);
  });
});

async function palette(page: Page, characterId: string, name: string, swatches: string[]): Promise<void> {
  const r = await page.request.post(`/api/character-profile/${characterId}/palettes`, { data: { name, kind: 'film', swatches } });
  expect(r.status(), await r.text()).toBe(201);
}
