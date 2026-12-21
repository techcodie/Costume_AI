/**
 * THE TEACHER'S CHARACTERS LIST ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026) — every production's characters on one screen.
 *
 *   GET /v1/studio/characters[?projectId=<uuid>]
 *
 * One card per character row. A character is what the parser read off one
 * production's script, so the same name in two productions is two cards: his
 * prototype shows one ALEXEI in two films, and matching rows by name would be
 * deciding that two people are one by their spelling — the alias resolution
 * this product leaves to a person.
 *
 * Each card's figures are counts of rows, never estimates:
 *   - scenes and speaking scenes: the parser's roster columns;
 *   - costumes: rows in `costumes` for the character;
 *   - measured: how many of his twenty-one measurements are filled in — the
 *     same twenty-one the character's Measurements tab lists, out of 21;
 *   - actors: the performers linked to the character, by name;
 *   - the photo: the team's profile photo, presigned, or null;
 *   - phone and WhatsApp: as typed on the character's Identity tab (0149), or
 *     null. The teacher's 4 December card shows them; his file invented a
 *     number for anyone without one, and this never does.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { inScriptsColumns, inScriptsOf } from '../cast/in-script.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** His twenty-one measurements, as `character_measurements` columns (0001, 0131). */
export const MEASURED_COLUMNS = [
  'height_cm', 'weight_kg',
  'head_cm', 'neck_cm', 'shoulder_width_cm', 'chest_cm', 'upper_bust_cm', 'under_bust_cm', 'waist_cm',
  'sleeve_length_cm', 'arm_length_cm', 'bicep_cm', 'wrist_cm', 'back_length_cm',
  'hips_cm', 'thigh_cm', 'knee_cm', 'calf_cm', 'ankle_cm', 'inseam_cm', 'outseam_cm',
] as const;

interface Row {
  id: string; canonical_name: string; normalized: string; project_id: string; project_title: string; content_label: string | null;
  scene_count: number; speaking_scene_count: number; costume_count: number; measured: number | null;
  actors: string[] | null; photo_storage_key: string | null; role_note: string | null; archived: boolean;
  phone: string | null; whatsapp: string | null; in_scripts: unknown; left_behind: unknown;
}

export function registerStudioCharacters(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/studio/characters/:id', orgRoute(async ({ tx, request, reply }) => {
    // One card, by the character's id — which production it is in, for a profile opened from any of them.
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const card = (await readCards(tx, { characterId: id }))[0];
    return card === undefined ? reply.code(404).send({ error: 'character not found' }) : { measureTotal: MEASURED_COLUMNS.length, character: card };
  }));

  app.get('/v1/studio/characters', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.query as { projectId?: string }).projectId;
    if (projectId !== undefined && !UUID.test(projectId)) return reply.code(400).send({ error: 'projectId must be a uuid' });
    return { measureTotal: MEASURED_COLUMNS.length, characters: await readCards(tx, { projectId }) };
  }));

  async function readCards(tx: OrgTx, by: { projectId?: string; characterId?: string }) {
    const { projectId, characterId } = by;
    // The count of filled measurements, column by column: `num_nonnulls` over the twenty-one.
    const measured = tx.unsafe(`num_nonnulls(${MEASURED_COLUMNS.map((c) => `m.${c}`).join(', ')})`);
    const rows = await tx<Row[]>`
      select c.id, c.canonical_name, c.normalized, c.project_id, p.title as project_title, ct.label as content_label,
             c.scene_count, c.speaking_scene_count,
             (select count(*)::int from costumes co where co.character_id = c.id) as costume_count,
             (select ${measured} from character_measurements m where m.character_id = c.id) as measured,
             (select array_agg(pf.name order by pf.name) from character_performers cp join performers pf on pf.id = cp.performer_id
               where cp.character_id = c.id) as actors,
             cp2.photo_storage_key, cp2.role_note, p.archived_at is not null as archived,
             ci.phone, ci.whatsapp,
             ${inScriptsColumns(tx)}
      from characters c
      join projects p on p.id = c.project_id
      left join content_types ct on ct.key = p.content_type
      left join character_profiles cp2 on cp2.character_id = c.id
      left join character_identity ci on ci.character_id = c.id
      where ${characterId === undefined ? tx`p.archived_at is null` : tx`c.id = ${characterId}::uuid`}
        ${projectId === undefined ? tx`` : tx`and c.project_id = ${projectId}::uuid`}
      order by lower(p.title), p.id, c.scene_count desc, c.canonical_name, c.id`;
    return rows.map((r) => ({
        id: r.id, name: r.canonical_name, normalized: r.normalized, projectId: r.project_id, projectTitle: r.project_title, contentLabel: r.content_label,
        sceneCount: r.scene_count, speakingSceneCount: r.speaking_scene_count, costumeCount: r.costume_count,
        measured: r.measured ?? 0, actors: r.actors ?? [], roleNote: r.role_note,
        photoUrl: r.photo_storage_key === null ? null : storage.presignDownload(r.photo_storage_key).url,
        archived: r.archived, phone: r.phone, whatsapp: r.whatsapp,
        /* Where the script, as it reads now, names them, and whether only an earlier reading did (cast/in-script.ts). */
        ...inScriptsOf(r.in_scripts, r.left_behind),
      }));
  }
}
