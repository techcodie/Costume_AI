/**
 * ONE OF EACH HUB'S RECORDS, LINKED THE WAY THE APP LINKS THEM (Update 5,
 * Prompt 15b). Shared by the rails walk and the one-way-facts check. Written
 * with the owner's connection, as fixtures.ts seeds an organisation; a costume
 * is NOT made here — the API normalises its config and derives its scene key,
 * so each spec makes it through `/api/characters/:id/costumes`.
 */
import postgres from 'postgres';

import { OWNER_URL } from './fixtures';

export const FP = (n: number): string => `${'b'.repeat(31)}${n}`;

export interface Seed {
  vesna: string; dragutin: string; performer: string; spec: string; board: string;
  vendor: string; request: string; script: string; scenes: string[];
}

export async function seedHubs(orgId: string, userId: string, projectId: string): Promise<Seed> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
  try {
    const script = await one(sql`insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, status)
      values (${orgId}, ${projectId}, 'rails.fountain', ${`sha-${orgId}`}, 'text', '1.0.0', 'ready') returning id`);
    const vesna = await one(sql`insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
      values (${orgId}, ${projectId}, 'VESNA', 'Vesna', 2) returning id`);
    const dragutin = await one(sql`insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
      values (${orgId}, ${projectId}, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic', 1) returning id`);
    const scenes: string[] = [];
    for (const n of [0, 1]) {
      scenes.push(await one(sql`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint,
        slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${orgId}, ${projectId}, ${script}, ${n}, ${String(n + 1)}, ${FP(n)}, ${`s${n}`}, 0, ${`INT. HALL ${n} - NIGHT`},
          ${sql.array(['HALL'])}, 'body', 'slug.intext.v1') returning id`));
    }
    for (const [scene, character, cue] of [[scenes[0], vesna, 'VESNA'], [scenes[1], vesna, 'VESNA'], [scenes[0], dragutin, 'DRAGUTIN MILOSAVLJEVIC']] as const) {
      await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present)
        values (${orgId}, ${scene ?? ''}, ${character}, ${cue}, true, true)`;
    }
    const performer = await one(sql`insert into performers (org_id, name, created_by) values (${orgId}, 'Rail Actor', ${userId}) returning id`);
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${vesna}, ${performer}, ${orgId}, ${userId})`;
    const spec = await one(sql`insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label)
      values (${orgId}, ${projectId}, ${vesna}, 'Vesna blouse', ${sql.array(['M'])}, 'M') returning id`);
    const board = await one(sql`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${orgId}, ${projectId}, 'character', ${vesna}, 'Vesna references', ${userId}) returning id`);
    const vendor = await one(sql`insert into vendors (org_id, name, created_by) values (${orgId}, 'Rail Stitch', ${userId}) returning id`);
    const request = await one(sql`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${orgId}, ${projectId}, ${vendor}, 'manual', 'Wedding blouse', 'new', ${userId}) returning id`);
    await sql`insert into tailor_request_items (org_id, request_id, item_kind, change_key, scene_key, character_id, caption, sort_order)
      values (${orgId}, ${request}, 'costume', ${`c:VESNA:p:${FP(1)}`}, ${`p:${FP(1)}`}, ${vesna}, 'Vesna — wedding', 0)`;
    return { vesna, dragutin, performer, spec, board, vendor, request, script, scenes };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

