/**
 * THE TEACHER'S SCENE RESEARCH ("Scene Research · Content Studio", 3 December 2026), on a production's own
 * scenes: the designer's inputs save to the rows (read back from the database, never only the screen), a
 * rule check follows the costume colour, a fresh scene's figures name the inputs they need instead of
 * guessing, the address keeps the tab and the scene, and a production with no script says so.
 *
 * Scene text uses the corpus vocabulary only. Text fields are typed key by key, more than one character.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { withSql } from './desk-session';
import { cutOffAtRight, squeezedText } from './cut-off';
import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

interface Cast { vesna: string; drag: string; keys: [string, string] }

/** A parsed script of two scenes and the team's two costumes, as the parser and the costume page would leave them. */
async function seedScript(org: Seeded): Promise<Cast> {
  const fps = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')] as const;
  return withSql(async (sql) => {
    const [script] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`;
    const ch = async (name: string): Promise<string> => (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${name}) returning id`)[0]?.id ?? '';
    const vesna = await ch('VESNA');
    const drag = await ch('DRAGUTIN MILOSAVLJEVIC');
    const plan: readonly [string, string, readonly (readonly [string, string, number])[]][] = [
      ['INT. WAR ROOM - NIGHT', 'WAR ROOM', [[vesna, 'VESNA', 6], [drag, 'DRAGUTIN MILOSAVLJEVIC', 3]]],
      ['EXT. HARBOUR - DAY', 'HARBOUR', [[vesna, 'VESNA', 0]]],
    ];
    for (const [i, [slug, place, cast]] of plan.entries()) {
      const fp = fps[i] ?? '';
      const [scene] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${1000 * (i + 1)}, ${fp},
          ${`sfp-${fp}`}, 0, ${slug}, ${sql.array([place])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`;
      for (const [id, cue, lines] of cast) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${id}::uuid, ${cue}, ${lines > 0}, true, ${lines})`;
      }
    }
    for (const [id, name] of [[vesna, 'Officer tunic'], [drag, 'Staff tunic']] as const) {
      await sql`insert into costumes (org_id, project_id, character_id, name, scene_key)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, ${name}, ${`p:${fps[0]}`})`;
    }
    return { vesna, drag, keys: [`p:${fps[0]}`, `p:${fps[1]}`] };
  });
}

test('the scene sheet and the look editor save to the rows, a rule check follows the colour, and the address keeps the place', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('sr-save');
  await useSession(context, org);
  const cast = await seedScript(org);
  const [war] = cast.keys;

  await page.goto(`/scene-research?tab=scene&scene=${encodeURIComponent(war)}`);
  await pageReady(page);
  const root = page.getByTestId('sr-page');
  await expect(root).toHaveAttribute('data-tab', 'scene');
  await expect(root).toHaveAttribute('data-scene', war);
  // The parser's facts, read only: both characters, with their own line counts.
  await expect(page.getByTestId('sr-cast-member')).toHaveCount(2);
  await expect(page.locator(`[data-testid="sr-cast-member"][data-character="${cast.vesna}"]`)).toContainText('6 lines');

  // The designer's inputs.
  await page.getByTestId('sr-field-tension').selectOption('8');
  await page.getByTestId('sr-field-focal').selectOption(cast.vesna);
  await page.getByTestId('sr-field-setColour').fill('#2a2d33');
  await page.getByTestId('sr-field-light').pressSequentially('Low-key lamp light');
  await page.getByTestId('sr-field-light').press('Tab');
  await expect.poll(async () => withSql((sql) => sql<{ tension: number; set_colour: string; focal: string; light: string }[]>`
    select tension, set_colour, focal_character_id::text as focal, light from scene_research_scenes
    where project_id = ${org.projectId}::uuid and scene_key = ${war}`)).toEqual([{ tension: 8, set_colour: '#2a2d33', focal: cast.vesna, light: 'Low-key lamp light' }]);

  // Garment strategy, by its tab: the address follows.
  await page.getByTestId('sr-tab-garment').click();
  await expect(root).toHaveAttribute('data-tab', 'garment');
  await expect(page).toHaveURL(new RegExp(`tab=garment&scene=${encodeURIComponent(war).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  const editor = page.getByTestId('sr-look-editor');
  await expect(editor).not.toHaveAttribute('data-costume', '');
  const look = await editor.getAttribute('data-costume') ?? '';

  // A colour close to the set's: the focal garment does not separate, and the check says so.
  await page.getByTestId('sr-costume-colour').fill('#30333a');
  const sep = page.locator('[data-testid="sr-check"][data-check="sep"]');
  await expect(sep).toHaveAttribute('data-status', 'warn');
  await expect.poll(async () => withSql((sql) => sql<{ colour: string }[]>`
    select colour from scene_research_looks where project_id = ${org.projectId}::uuid and change_key = ${look}`)).toEqual([{ colour: '#30333a' }]);
  // A light colour on the dark set: it does.
  await page.getByTestId('sr-costume-colour').fill('#d9d4c7');
  await expect(sep).toHaveAttribute('data-status', 'ok');
  await expect.poll(async () => withSql((sql) => sql<{ colour: string }[]>`
    select colour from scene_research_looks where project_id = ${org.projectId}::uuid and change_key = ${look}`)).toEqual([{ colour: '#d9d4c7' }]);

  // The character's skin tone, by his swatches.
  await page.locator('[data-testid="sr-skin-swatch"][data-tone="3"]').click();
  await expect.poll(async () => withSql((sql) => sql<{ skin_tone: number }[]>`
    select skin_tone from scene_research_characters where character_id = ${cast.vesna}::uuid`)).toEqual([{ skin_tone: 3 }]);

  // A reload opens the same place, with what was saved.
  await page.reload();
  await pageReady(page);
  await expect(root).toHaveAttribute('data-tab', 'garment');
  await expect(root).toHaveAttribute('data-scene', war);
  await expect(page.getByTestId('sr-costume-colour')).toHaveValue('#d9d4c7');
  await expect(page.locator('[data-testid="sr-check"][data-check="sep"]')).toHaveAttribute('data-status', 'ok');
});

test('a fresh scene names the inputs its figures need, and guesses none', async ({ page, context }) => {
  const org = await seedOrg('sr-fresh');
  await useSession(context, org);
  const cast = await seedScript(org);
  const [, harbour] = cast.keys;

  await page.goto(`/scene-research?tab=brain&scene=${encodeURIComponent(harbour)}`);
  await pageReady(page);
  await expect(page.getByTestId('sr-page')).toHaveAttribute('data-scene', harbour);
  // His amygdala figure runs on tension; nobody has set it, so it is not a number and says why.
  await page.locator('[data-testid="sr-brain-region"][data-region="amyg"]').click();
  await expect(page.getByTestId('sr-region')).toHaveAttribute('data-region', 'amyg');
  await expect(page.getByTestId('sr-region-load')).toHaveAttribute('data-value', '');
  await expect(page.getByTestId('sr-region-needs')).toContainText('tension');

  // The film's figures: no tension anywhere and no story shape, so no peak and no arc match — said, not zero.
  await page.getByTestId('sr-tab-overview').click();
  await expect(page.getByTestId('sr-kpi-scenes')).toHaveText('2');
  await expect(page.getByTestId('sr-kpi-peak')).toHaveText('—');
  await expect(page.getByTestId('sr-kpi-arc')).toContainText('—');
});

test('a production with no script says so, and points to Scene Studio', async ({ page, context }) => {
  const org = await seedOrg('sr-empty');
  await useSession(context, org);
  await page.goto('/scene-research');
  await pageReady(page);
  await expect(page.getByTestId('sr-empty')).toContainText('No script yet');
  await expect(page.getByTestId('sr-empty-scene-studio')).toHaveAttribute('href', '/scene');
});

test('at a phone’s width the overview fits: the score bars scroll inside their card, not off the page', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('sr-phone');
  await useSession(context, org);
  // The corpus script, parsed for real: a bar a scene, more of them than a phone holds side by side.
  await page.goto('/scene');
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.goto('/scene-research');
  await pageReady(page);
  // Every scene's card reads its label on a line of its own: in his 26px number column a label, which holds the
  // slug, stood a few letters a line, at every width.
  await expect(page.getByTestId('sr-scene')).not.toHaveCount(0);
  await expect.poll(() => squeezedText(page, '.sr-rail')).toEqual([]);
  // The heading names the open scene as its card does, once (it repeated the slug the label already holds).
  const open = page.locator('[data-testid="sr-scene"][aria-current="true"]');
  await expect(open).toHaveCount(1);
  await expect(page.getByTestId('sr-scene-heading')).toHaveText(await open.locator('.sr-n').innerText());
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('sr-score')).not.toHaveCount(0);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  await expect.poll(() => squeezedText(page, 'main#main')).toEqual([]);
});
