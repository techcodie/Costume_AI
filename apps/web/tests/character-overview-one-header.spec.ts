/**
 * ══ A CHARACTER HAS ONE HEADER ══
 * (before the deploy — the leftover clutter, 23 November 2026)
 *
 * The Overview tab repeated the profile's hero below the tabs: "← Roster", the
 * name, and Scenes · Speaking · Costumes, under a hero that already names the
 * character and counts its scenes and costumes. The hero, the header
 * preview36 draws above its tabs (`cp-hero`, 10960–10987), is now the only
 * one. What only the repeat said moved rather than vanished: how many scenes
 * the character speaks in, how many they are only heard in, and the other
 * names the script prints for them now head the Appearances list.
 *
 *   - the name is rendered once, in the hero;
 *   - no "Roster" link of its own: the breadcrumb's Characters goes back;
 *   - Appearances: "Speaking in 2 scenes · voice only in 1 · also printed as VES".
 *
 * Seeded as the parser writes it (the shape characters.spec.ts uses): two
 * scenes, one spoken on screen and one heard only (a V.O. cue: speaking, not
 * physically present), and the script's second printing of the name.
 */
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/** A fingerprint a parser could emit: 32 hex (see characters.spec.ts on why that matters). */
const fingerprint = (seed: string): string => createHash('sha256').update(seed).digest('hex').slice(0, 32);

async function seedVesna(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${createHash('sha256').update(org.orgId).digest('hex')}, 'fountain', 'e2e')
      returning id`;
    if (script === undefined) throw new Error('the script was not inserted');
    const scene = async (index: number, slug: string): Promise<string> => {
      const [row] = await sql<{ id: string }[]>`
        insert into scenes (
          org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
        ) values (
          ${org.orgId}::uuid, ${org.projectId}::uuid, ${script.id}::uuid, ${index}, ${(index + 1) * 1000},
          ${fingerprint(`${org.orgId}:${index}`)}, ${`sfp-${org.orgId}-${index}`}, 0, ${slug},
          ${sql.array([slug])}, 'The room is cold.', 'slug.intext.v1'
        ) returning id`;
      if (row === undefined) throw new Error('the scene was not inserted');
      return row.id;
    };
    const onScreen = await scene(0, 'INT. WAR ROOM - NIGHT');
    const heardOnly = await scene(1, 'EXT. ROOFTOP - DUSK');
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'VESNA', 2, 2) returning id`;
    if (character === undefined) throw new Error('the character was not inserted');
    await sql`
      insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count) values
        (${org.orgId}::uuid, ${onScreen}::uuid, ${character.id}::uuid, 'VESNA', true, true, 3),
        (${org.orgId}::uuid, ${heardOnly}::uuid, ${character.id}::uuid, 'VESNA', true, false, 1)`;
    await sql`
      insert into character_aliases (org_id, character_id, alias, source) values
        (${org.orgId}::uuid, ${character.id}::uuid, 'VESNA', 'parser'),
        (${org.orgId}::uuid, ${character.id}::uuid, 'VES', 'parser')`;
    return character.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test('the Overview names the character once, in the hero, and keeps what only it said above the Appearances', async ({ page, context }) => {
  const org = await seedOrg('char-one-header');
  await useSession(context, org);
  const id = await seedVesna(org);
  await page.goto(`/characters/${id}`);

  const hero = page.getByTestId('profile-hero');
  await expect(hero).toBeVisible();
  await expect(page.getByTestId('profile-tab-overview')).toHaveAttribute('aria-current', 'page');
  // One rendering of the name on the page, and it is the hero's.
  await expect(page.getByTestId('character-name')).toHaveCount(1);
  await expect(hero.getByTestId('character-name')).toHaveText('VESNA');

  // No way back of its own: the breadcrumb's Characters link and Back do it.
  await expect(page.getByRole('link', { name: /roster/i })).toHaveCount(0);
  await expect(page.getByTestId('breadcrumbs').locator('a[href="/characters"]')).toHaveText('Characters');

  // What only the repeat said, above the list it summarises.
  const facts = page.locator('section.appearances').getByTestId('appearances-facts');
  await expect(facts.getByTestId('speaking-count')).toHaveText('2');
  await expect(facts.getByTestId('voice-only-count')).toHaveText('1');
  await expect(facts).toHaveText('Speaking in 2 scenes · voice only in 1 · also printed as VES');
});
