/**
 * HIS DESIGN MAPPING (the teacher's 4 December Scene Research, its second module: "Design thinking, idea maps and
 * psychology"), opened from his menu: the process loop's ticks, the seven questions per scene with his draft of the
 * empty ones, a genre segment rewritten for the production, his psychology, and the match table's test scenes from
 * what is set. Every claim is checked against the rows (0163), not only the screen. The design map has its own spec
 * (design-map.spec.ts).
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { cutOffAtRight } from './cut-off';
import { withSql } from './desk-session';
import { clickSideItem, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

interface Cast { vesna: string; drag: string; keys: [string, string] }

/** Two scenes of a parsed script: both on screen in the first, VESNA alone in the second. */
async function seedScript(org: Seeded): Promise<Cast> {
  const fps = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')] as const;
  return withSql(async (sql) => {
    const [script] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`;
    const ch = async (name: string): Promise<string> => (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${name}) returning id`)[0]?.id ?? '';
    const vesna = await ch('VESNA');
    const drag = await ch('DRAGUTIN MILOSAVLJEVIC');
    const plan: readonly [string, readonly (readonly [string, string, number])[]][] = [
      ['INT. WAR ROOM - NIGHT', [[vesna, 'VESNA', 6], [drag, 'DRAGUTIN MILOSAVLJEVIC', 3]]],
      ['EXT. HARBOUR - DAY', [[vesna, 'VESNA', 2]]],
    ];
    for (const [i, [slug, cast]] of plan.entries()) {
      const fp = fps[i] ?? '';
      const [scene] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${1000 * (i + 1)}, ${fp},
          ${`sfp-${fp}`}, 0, ${slug}, ${sql.array(['PLACE'])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`;
      for (const [id, cue, lines] of cast) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${id}::uuid, ${cue}, ${lines > 0}, true, ${lines})`;
      }
    }
    return { vesna, drag, keys: [`p:${fps[0]}`, `p:${fps[1]}`] };
  });
}

const open = async (page: Page, sub: string, scene?: string): Promise<void> => {
  await page.goto(`/scene-research?mod=design&sub=${sub}${scene === undefined ? '' : `&scene=${encodeURIComponent(scene)}`}`);
  await pageReady(page);
  await expect(page.getByTestId('dm-module')).toHaveAttribute('data-sub', sub);
};
const saved = async (page: Page): Promise<void> => { await expect(page.getByTestId('sr-page')).toHaveAttribute('data-saving', 'false'); };

test('his menu opens Design Mapping: his title, his six sub-tabs, and the design map draws', async ({ page, context }) => {
  const org = await seedOrg('dm-menu');
  await useSession(context, org);
  await seedScript(org);
  await page.goto('/designer');
  await pageReady(page);
  await clickSideItem(page, 'design-mapping');
  await expect(page).toHaveURL(/\/scene-research\?mod=design/);
  await pageReady(page);
  await expect(page.getByTestId('sr-page')).toHaveAttribute('data-mod', 'design');
  await expect(page.getByTestId('sr-module-title')).toHaveText('Design Mapping');
  for (const k of ['map', 'process', 'questions', 'anatomy', 'psych', 'match']) await expect(page.getByTestId(`dm-sub-${k}`)).toBeVisible();
  // The loop opens first; the design map is his first tab.
  await expect(page.getByTestId('dm-module')).toHaveAttribute('data-sub', 'process');
  await page.getByTestId('dm-sub-map').click();
  await expect(page.getByTestId('dm-map-svg')).toBeVisible();
  await expect(page.getByTestId('dm-map')).not.toContainText('Coming soon');
  await expect(page).toHaveURL(/sub=map/);
});

test('the seven questions: an answer is kept per scene, and his draft fills only the empty ones from what is set', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('dm-questions');
  await useSession(context, org);
  const cast = await seedScript(org);
  const [war, harbour] = cast.keys;
  // The scene sheet says who the scene is about and what she feels; nothing else is set.
  const r = await page.request.put(`/api/scene-research/scenes/${encodeURIComponent(war)}`, { data: { emotion: 'grief', focalCharacterId: cast.vesna } });
  expect(r.status(), await r.text()).toBe(200);
  await open(page, 'questions', war);
  const answer = (q: string) => page.locator(`[data-testid="dm-answer"][data-question="${q}"]`);
  // More than one character, so a field that loses focus after one keystroke fails here.
  await answer('purpose').click();
  await answer('purpose').pressSequentially('Show that she is alone in uniform');
  await answer('audience').click();
  await saved(page);
  await expect(page.getByTestId('dm-answered')).toHaveText('1/7 answered');
  await expect.poll(() => withSql((sql) => sql<{ answer: string }[]>`
    select answer from design_answers where project_id = ${org.projectId}::uuid and scene_key = ${war} and question = 'purpose'`))
    .toEqual([{ answer: 'Show that she is alone in uniform' }]);

  await page.getByTestId('dm-draft').click();
  await saved(page);
  // Kept: what was typed. Drafted: what the sheet supports. Left empty: what it does not (no intent, no drama, no light).
  await expect(answer('purpose')).toHaveValue('Show that she is alone in uniform');
  await expect(answer('audience')).toHaveValue('Viewers of this scene; they read the whole frame.');
  await expect(answer('message')).toHaveValue('VESNA feels grief.');
  await expect(answer('success')).toHaveValue('A viewer reads "grief" from the garment within three seconds.');
  for (const q of ['problem', 'context', 'constraints']) await expect(answer(q)).toHaveValue('');
  await expect(page.getByTestId('dm-answered')).toHaveText('4/7 answered');

  // Answers are the scene's own: the other scene has none, and the strip says which scene has how many.
  await expect(page.locator(`[data-testid="dm-question-scene"][data-scene="${war}"]`)).toHaveAttribute('data-answered', '4');
  await page.locator(`[data-testid="dm-question-scene"][data-scene="${harbour}"]`).click();
  await expect(page.getByTestId('sr-page')).toHaveAttribute('data-scene', harbour);
  await expect(answer('purpose')).toHaveValue('');
  // And they stay.
  await open(page, 'questions', war);
  await expect(answer('message')).toHaveValue('VESNA feels grief.');
});

test('the process loop: an activity ticked shows on its stage and stays; one unticked goes', async ({ page, context }) => {
  const org = await seedOrg('dm-process');
  await useSession(context, org);
  await seedScript(org);
  await open(page, 'process');
  await page.locator('[data-testid="dm-stage"][data-stage="def"]').click();
  await expect(page.getByTestId('dm-stage-card')).toHaveAttribute('data-stage', 'def');
  const act = page.locator('[data-testid="dm-activity"][data-activity="def1"]');
  await act.click();
  await saved(page);
  await expect(act).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="dm-stage"][data-stage="def"]')).toHaveAttribute('data-done', '1');
  await open(page, 'process');
  await expect(page.locator('[data-testid="dm-stage"][data-stage="def"]')).toHaveAttribute('data-done', '1');
  expect(await withSql((sql) => sql`select activity from design_process where project_id = ${org.projectId}::uuid`)).toEqual([{ activity: 'def1' }]);
  await page.locator('[data-testid="dm-stage"][data-stage="def"]').click();
  await page.locator('[data-testid="dm-activity"][data-activity="def1"]').click();
  await saved(page);
  await expect(page.locator('[data-testid="dm-stage"][data-stage="def"]')).toHaveAttribute('data-done', '0');
});

test('film anatomy: a segment\'s note rewritten for the production stays, and clearing it gives his back', async ({ page, context }) => {
  const org = await seedOrg('dm-anatomy');
  await useSession(context, org);
  await seedScript(org);
  await open(page, 'anatomy');
  await page.locator('[data-testid="dm-genre"][data-genre="Horror"]').click();
  await page.locator('[data-testid="dm-segment"][data-segment="2"]').click();
  await expect(page.getByTestId('dm-segment-card')).toHaveAttribute('data-segment', '2');
  const note = page.getByTestId('dm-segment-note');
  const his = await note.inputValue();
  expect(his.length).toBeGreaterThan(0);
  await note.fill('');
  await note.pressSequentially('The missing girl is in blue');
  await page.getByTestId('dm-segment-name').click();
  await saved(page);
  await expect.poll(() => withSql((sql) => sql<{ genre: string; segment: number; note: string }[]>`
    select genre, segment, note from design_anatomy where project_id = ${org.projectId}::uuid`))
    .toEqual([{ genre: 'Horror', segment: 2, note: 'The missing girl is in blue' }]);
  await open(page, 'anatomy');
  await page.locator('[data-testid="dm-genre"][data-genre="Horror"]').click();
  await page.locator('[data-testid="dm-segment"][data-segment="2"]').click();
  await expect(note).toHaveValue('The missing girl is in blue');
  await note.fill('');
  await page.getByTestId('dm-segment-name').click();
  await saved(page);
  await expect(note).toHaveValue(his);
  expect(await withSql((sql) => sql`select 1 from design_anatomy where project_id = ${org.projectId}::uuid`)).toHaveLength(0);
});

test('the match table: test scenes from what is set, a said need where nothing is, and a principle opens its reading', async ({ page, context }) => {
  const org = await seedOrg('dm-match');
  await useSession(context, org);
  const cast = await seedScript(org);
  await open(page, 'match');
  await expect(page.getByTestId('dm-match-row')).toHaveCount(12);
  const best = (id: string) => page.locator(`[data-testid="dm-match-row"][data-principle="${id}"] [data-testid="dm-best"]`);
  // Grouping reads who is on screen: the war room has two people, the harbour one.
  await expect(best('gestalt')).toHaveAttribute('data-scene', cast.keys[0]);
  // Nobody has set tension: no scene is named, and the row says what it needs.
  await expect(best('emotional')).toHaveAttribute('data-scene', '');
  await expect(best('emotional')).toContainText('needs tension set on a scene');
  await page.locator('[data-testid="dm-match-row"][data-principle="miller"] [data-testid="dm-match-principle"]').click();
  await expect(page.getByTestId('dm-module')).toHaveAttribute('data-sub', 'psych');
  await expect(page.getByTestId('dm-reading')).toHaveAttribute('data-principle', 'miller');
  // Opening its brain region leaves for Scene Research's brain map.
  await page.getByTestId('dm-open-region').click();
  await expect(page.getByTestId('sr-page')).toHaveAttribute('data-mod', 'scene');
  await expect(page.getByTestId('sr-page')).toHaveAttribute('data-tab', 'brain');
});

test('at a phone\'s width every sub-tab fits: nothing is cut off at the right edge', async ({ page, context }) => {
  const org = await seedOrg('dm-phone');
  await useSession(context, org);
  await seedScript(org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const sub of ['map', 'process', 'questions', 'anatomy', 'psych', 'match']) {
    await open(page, sub);
    await expect.poll(() => cutOffAtRight(page, 'main#main'), sub).toEqual([]);
  }
});
