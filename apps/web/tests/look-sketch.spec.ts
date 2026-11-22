/**
 * THE LOOK SKETCH (preview36 `lookSVG`; D43) — Update 5, Prompt 13h.
 *
 * What is asserted, in a fresh organisation: wherever a look with no picture
 * is drawn — the look review, the proposal's character card and the cast
 * portal's scene — the sketch carries its label, counted (every sketch drawn
 * has exactly its label) before it is read; the kind is the HTML's rule on
 * the look's name ("Ball gown" is a gown); the label says "from the look's
 * colours" only for a look that chose colours, and the accessible name says
 * what the label says.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { seedOrg, signToken, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const LABEL = 'Sketch from the look’s colours';
const NO_COLOURS = 'Sketch — this look has no colours chosen yet';

/** Every sketch drawn in `scope` has its label: the count first, then each one's words. */
async function everySketchLabelled(page: Page, scope: string, expected: number): Promise<void> {
  const sketches = page.locator(`${scope} [data-testid="look-sketch"]`);
  await expect(sketches).toHaveCount(expected);
  await expect(page.locator(`${scope} [data-testid="look-sketch"] [data-testid="look-sketch-label"]`)).toHaveCount(expected);
}

test('a look with no picture is drawn as the sketch, labelled, wherever it appears', async ({ page, context, browser }) => {
  const org = await seedOrg('look-sketch');
  await useSession(context, org);
  // A parsed scene's fingerprint is 32 hex characters (costumes_scene_key_shape), so the look's scene key is a real one.
  const fp = randomBytes(16).toString('hex');
  const sceneKey = `p:${fp}`;
  const w = await withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id ?? '';
    const script = await one(sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`);
    const vesna = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`);
    const dragutin = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);
    const scene = await one(sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script}::uuid, 0, 1000, ${fp}, 'look-sketch-sfp-0', 0, 'INT. WAR ROOM - NIGHT', ${sql.array(['WAR ROOM'])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`);
    for (const [cue, id] of [['VESNA', vesna], ['DRAGUTIN', dragutin]] as const) {
      await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${org.orgId}::uuid, ${scene}::uuid, ${id}::uuid, ${cue}, true, true, 2)`;
    }
    const gown = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, scene_key, name, config)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, ${sceneKey}, 'Ball gown',
              ${JSON.stringify({ colors: { primary: '#5a2a32', secondary: '#c9a35a', accent: '#efe1c4' }, components: { top: 'Bodice' }, accessories: [] })}::text::jsonb) returning id`);
    const coat = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, scene_key, name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${dragutin}::uuid, ${sceneKey}, 'Greatcoat') returning id`);
    return { vesna, dragutin, gown, coat };
  });

  // The look review: the gown, with colours, is a gown sketch "from the look's colours".
  await page.goto(`/projects/${org.projectId}/looks?character=${w.vesna}&look=${w.gown}`);
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', w.gown);
  await everySketchLabelled(page, '[data-testid="lrv-review"]', 1);
  const gownSketch = page.locator('[data-testid="lrv-review"] [data-testid="look-sketch"]');
  await expect(gownSketch).toHaveAttribute('data-kind', 'gown');
  await expect(gownSketch.getByTestId('look-sketch-label')).toHaveText(LABEL);
  await expect(gownSketch.getByRole('img')).toHaveAccessibleName(`Ball gown: ${LABEL}`);
  // A look that chose no colour is not said to be drawn from its colours.
  await page.goto(`/projects/${org.projectId}/looks?character=${w.dragutin}&look=${w.coat}`);
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', w.coat);
  await everySketchLabelled(page, '[data-testid="lrv-review"]', 1);
  await expect(page.locator('[data-testid="lrv-review"] [data-testid="look-sketch-label"]')).toHaveText(NO_COLOURS);
  await expect(page.locator('[data-testid="lrv-review"] [data-testid="look-sketch"]')).toHaveAttribute('data-kind', 'coat');

  // The proposal: each character's card draws its first look.
  await page.goto(`/projects/${org.projectId}/proposal`);
  await expect(page.getByTestId('proposal-character')).toHaveCount(2);
  await everySketchLabelled(page, '[data-testid="proposal-section-characters"]', 2);
  await expect(page.locator(`[data-testid="proposal-character"][data-character="${w.vesna}"] [data-testid="look-sketch-label"]`)).toHaveText(LABEL);

  // The cast portal's scene: the cast member's own look, and a co-star's.
  const cast = await withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona) values (${`ana-${randomBytes(4).toString('hex')}@sketch.e2e`}, 'Ana', 'cast') returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role, character_id) values (${org.orgId}::uuid, ${org.projectId}::uuid, ${userId}::uuid, 'cast', ${w.vesna}::uuid)`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  });
  const castContext = await browser.newContext();
  try {
    await useSession(castContext, cast);
    const castPage = await castContext.newPage();
    await castPage.goto(`/portal/cast/${org.projectId}/scenes/${encodeURIComponent(sceneKey)}`);
    await expect(castPage.getByTestId('portal-scene-look')).toHaveCount(2);
    await everySketchLabelled(castPage, '[data-testid="portal-cast-scene"]', 2);
    await expect(castPage.locator(`[data-testid="portal-scene-look"][data-look="${w.gown}"] [data-testid="look-sketch-label"]`)).toHaveText(LABEL);
    await expect(castPage.locator(`[data-testid="portal-scene-look"][data-look="${w.coat}"] [data-testid="look-sketch-label"]`)).toHaveText(NO_COLOURS);
  } finally {
    await castContext.close();
  }
});
