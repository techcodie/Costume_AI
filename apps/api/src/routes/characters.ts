/**
 * The cast roster, and the measurements attached to it.
 *
 * THE ROSTER IS NOT ENTERED BY HAND. Every row in `characters` was put there by
 * the parser on upload (persist.ts), deterministically, from character cues at
 * the character margin. Nothing here creates a character — there is no POST —
 * because a cast list typed alongside the script is a second source of truth
 * that will disagree with it, and the parser's is the one with a corpus behind
 * it.
 *
 * What a person adds is what the script cannot say: measurements, and costumes.
 *
 * NOT CURSOR-PAGINATED, unlike scenes. The pagination rule in
 * architecture.md §5.3 is about scene lists at 200–1500 rows; a cast is tens.
 * Paginating it would be machinery with nothing to page through, and a client
 * that has to loop to build a roster it renders as one grid.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every linear measurement, stored in CENTIMETRES.
 *
 * One list, used for validation, for the INSERT and for the response, so a
 * field cannot be added to the table and silently skipped by the writer — the
 * failure that would produce is a form that saves nine of ten fields and
 * reports success.
 *
 * `preferred_unit` is a DISPLAY preference and is not in here: the client
 * converts for the cm/in toggle, and storage never forks into two values for
 * one fact.
 */
export const MEASUREMENT_NUMERIC_FIELDS = [
  'heightCm', 'weightKg', 'chestCm', 'waistCm', 'hipsCm', 'shoulderWidthCm',
  'sleeveLengthCm', 'inseamCm', 'neckCm', 'armLengthCm', 'thighCm',
] as const;

export type MeasurementNumericField = (typeof MEASUREMENT_NUMERIC_FIELDS)[number];

interface MeasurementRow {
  character_id: string;
  height_cm: string | null;
  weight_kg: string | null;
  body_type: string | null;
  chest_cm: string | null;
  waist_cm: string | null;
  hips_cm: string | null;
  shoulder_width_cm: string | null;
  sleeve_length_cm: string | null;
  inseam_cm: string | null;
  neck_cm: string | null;
  arm_length_cm: string | null;
  thigh_cm: string | null;
  shoe_size: string | null;
  preferred_unit: string;
  notes: string | null;
  updated_at: Date | string;
}

/**
 * numeric comes back from postgres.js as a STRING, deliberately — it holds
 * values a float cannot represent exactly. Measurements are one decimal place
 * and safely a number, so they are converted once, here, rather than each
 * consumer guessing which it received.
 */
function toNumber(value: string | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toMeasurements(row: MeasurementRow): Record<string, unknown> {
  return {
    characterId: row.character_id,
    heightCm: toNumber(row.height_cm),
    weightKg: toNumber(row.weight_kg),
    bodyType: row.body_type,
    chestCm: toNumber(row.chest_cm),
    waistCm: toNumber(row.waist_cm),
    hipsCm: toNumber(row.hips_cm),
    shoulderWidthCm: toNumber(row.shoulder_width_cm),
    sleeveLengthCm: toNumber(row.sleeve_length_cm),
    inseamCm: toNumber(row.inseam_cm),
    neckCm: toNumber(row.neck_cm),
    armLengthCm: toNumber(row.arm_length_cm),
    thighCm: toNumber(row.thigh_cm),
    shoeSize: row.shoe_size,
    preferredUnit: row.preferred_unit,
    notes: row.notes,
    updatedAt: row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at),
  };
}

/**
 * One numeric field off the request body.
 *
 * Three outcomes, and the middle one is the one that matters: a field the
 * client did not send at all and a field it sent as empty both mean NOT
 * RECORDED, and both store null. Only a value that is present and unusable is
 * an error — sending `""` for a measurement nobody has taken yet is normal use,
 * not a mistake to reject.
 */
export function readNumeric(
  raw: unknown,
  field: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n)) {
    return { ok: false, error: `${field} must be a number` };
  }
  // Negative lengths are the validation the database also refuses, checked here
  // so the client gets a field name rather than a constraint violation.
  if (n < 0) return { ok: false, error: `${field} cannot be negative` };
  if (n > 999) return { ok: false, error: `${field} is out of range` };
  return { ok: true, value: n };
}

export function readText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

/** The roster query, shared by the project list and the single-character read. */
function rosterColumns(tx: OrgTx) {
  return tx`
    c.id, c.canonical_name, c.normalized, c.scene_count, c.speaking_scene_count,
    (select coalesce(json_agg(ca.alias order by ca.alias), '[]'::json)
     from character_aliases ca where ca.character_id = c.id) as aliases,
    (select count(*)::int from costumes co where co.character_id = c.id) as costume_count,
    (select count(*)::int from character_measurements m
     where m.character_id = c.id) as has_measurements`;
}

interface RosterRow {
  id: string;
  canonical_name: string;
  normalized: string;
  scene_count: number;
  speaking_scene_count: number;
  aliases: string[];
  costume_count: number;
  has_measurements: number;
}

function toRosterEntry(row: RosterRow) {
  return {
    id: row.id,
    canonicalName: row.canonical_name,
    normalized: row.normalized,
    sceneCount: row.scene_count,
    speakingSceneCount: row.speaking_scene_count,
    aliases: row.aliases ?? [],
    costumeCount: row.costume_count,
    /**
     * A boolean, not the measurements themselves. The roster grid only needs
     * to say whether anyone has been measured; sending eleven numbers per
     * character to answer a yes/no would be most of the payload.
     */
    hasMeasurements: row.has_measurements > 0,
  };
}

/**
 * PROJECT-SCOPED (Phase 21), NOT ONLY ORG-SCOPED. Before this phase,
 * `GET /v1/characters/:id`, `GET /v1/characters/:id/measurements` and
 * `PUT /v1/characters/:id/measurements` all resolved a character by id
 * alone, trusting RLS's org boundary only — the identical gap Phase
 * 10/18/19/20 already closed on sibling files. The register (Phase 20)
 * described this as read-only exposure; auditing each route individually
 * this phase found `PUT .../measurements` is a genuine cross-project
 * WRITE too — it already reads `found.project_id` off the unscoped
 * character row to populate the insert, but never checks the CALLER is
 * actually in that project, so it can overwrite another project's
 * character's measurement profile outright.
 */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/** A character, scoped to the project the caller named. */
async function resolveCharacterInProject(
  tx: OrgTx, characterId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

export function registerCharacters(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /**
   * GET /v1/projects/:id/characters — the whole cast.
   *
   * Ordered by scene count descending: the leads are what a costume director
   * opens this screen to find, and alphabetical would bury them among walk-ons.
   */
  app.get('/v1/projects/:id/characters', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    // 404 before listing: a project in another org does not exist to this
    // caller, and an empty roster would be the wrong answer to that question.
    const project = await tx<{ id: string; title: string }[]>`
      select id, title from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const rows = await tx<RosterRow[]>`
      select ${rosterColumns(tx)}
      from characters c
      where c.project_id = ${projectId}::uuid
      order by c.scene_count desc, c.canonical_name asc`;

    return {
      projectId,
      projectTitle: project[0].title,
      characters: rows.map(toRosterEntry),
    };
  }));

  /**
   * GET /v1/characters/:id — one character, with everything the editor needs.
   *
   * Measurements, costumes and scene appearances come back in this one
   * response rather than as three round trips: the costume editor needs the
   * scene list to offer a scene picker, and a separate endpoint for it would
   * be a request the client always makes immediately after this one.
   */
  app.get('/v1/characters/:id', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const rows = await tx<(RosterRow & { project_id: string; project_title: string })[]>`
      select ${rosterColumns(tx)}, c.project_id, p.title as project_title
      from characters c
      join projects p on p.id = c.project_id
      where c.id = ${characterId}::uuid and c.project_id = ${projectId}::uuid`;
    const character = rows[0];
    if (character === undefined) return reply.code(404).send({ error: 'character not found' });

    const [measurements, costumes, appearances] = await Promise.all([
      tx<MeasurementRow[]>`
        select character_id, height_cm, weight_kg, body_type, chest_cm, waist_cm,
               hips_cm, shoulder_width_cm, sleeve_length_cm, inseam_cm, neck_cm,
               arm_length_cm, thigh_cm, shoe_size, preferred_unit, notes, updated_at
        from character_measurements where character_id = ${characterId}::uuid`,
      tx<CostumeListRow[]>`
        select ${tx.unsafe(SELECT_COLUMNS)}
        from costumes where character_id = ${characterId}::uuid
        order by created_at asc, id asc`,
      /**
       * Where this character appears, with the presence flag from the join
       * row. A (V.O.) appearance needs no costume, and the editor has to be
       * able to say so when a scene is picked.
       */
      tx<AppearanceRow[]>`
        select s.id, s.display_number, s.slug, s.script_id, s.scene_index,
               sc.speaking, sc.physically_present
        from scene_characters sc
        join scenes s on s.id = sc.scene_id
        where sc.character_id = ${characterId}::uuid
        order by s.order_key asc, s.id asc`,
    ]);

    const measurementRow = measurements[0];
    return {
      ...toRosterEntry(character),
      projectId: character.project_id,
      projectTitle: character.project_title,
      measurements: measurementRow === undefined ? null : toMeasurements(measurementRow),
      costumes: costumes.map(toCostumeSummary),
      appearances: appearances.map((a) => ({
        sceneId: a.id,
        scriptId: a.script_id,
        index: a.scene_index,
        displayNumber: a.display_number,
        slug: a.slug,
        speaking: a.speaking,
        physicallyPresent: a.physically_present,
      })),
    };
  }));

  /** GET /v1/characters/:id/measurements — null when nobody has been measured. */
  app.get('/v1/characters/:id/measurements', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const character = await resolveCharacterInProject(tx, characterId, projectId);
    if (character === null) return reply.code(404).send({ error: 'character not found' });

    const rows = await tx<MeasurementRow[]>`
      select character_id, height_cm, weight_kg, body_type, chest_cm, waist_cm,
             hips_cm, shoulder_width_cm, sleeve_length_cm, inseam_cm, neck_cm,
             arm_length_cm, thigh_cm, shoe_size, preferred_unit, notes, updated_at
      from character_measurements where character_id = ${characterId}::uuid`;
    const row = rows[0];
    /**
     * `null`, not 404 and not an object of nulls. "This character has never
     * been measured" is a normal state with its own UI, and it is a different
     * fact from "this character does not exist" — which is the 404 above.
     */
    return { characterId, measurements: row === undefined ? null : toMeasurements(row) };
  }));

  /**
   * PUT /v1/characters/:id/measurements — upsert the whole profile.
   *
   * PUT rather than PATCH, and the whole object every time: the form holds
   * every field and submits all of them, so a partial merge would be
   * machinery for a request the client never sends. Clearing a field is then
   * simply sending it empty, which a merge semantics could not express at all.
   */
  app.put('/v1/characters/:id/measurements', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const found = await resolveCharacterInProject(tx, characterId, projectId);
    if (found === null) return reply.code(404).send({ error: 'character not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    // EVERY field is validated before ANY is written. Reporting the first
    // error and stopping would make a form with two bad fields take two
    // round trips to fix.
    const values: Record<MeasurementNumericField, number | null> = {} as Record<
      MeasurementNumericField, number | null
    >;
    const errors: string[] = [];
    for (const field of MEASUREMENT_NUMERIC_FIELDS) {
      const parsed = readNumeric(body[field], field);
      if (parsed.ok) values[field] = parsed.value;
      else errors.push(parsed.error);
    }
    if (errors.length > 0) {
      return reply.code(400).send({ error: 'invalid measurements', detail: errors });
    }

    const preferredUnit = body['preferredUnit'] === 'in' ? 'in' : 'cm';

    const [row] = await tx<MeasurementRow[]>`
      insert into character_measurements (
        org_id, project_id, character_id,
        height_cm, weight_kg, body_type, chest_cm, waist_cm, hips_cm,
        shoulder_width_cm, sleeve_length_cm, inseam_cm, neck_cm, arm_length_cm,
        thigh_cm, shoe_size, preferred_unit, notes
      ) values (
        ${membership.orgId}::uuid, ${found.project_id}::uuid, ${characterId}::uuid,
        ${values.heightCm}, ${values.weightKg}, ${readText(body['bodyType'])},
        ${values.chestCm}, ${values.waistCm}, ${values.hipsCm},
        ${values.shoulderWidthCm}, ${values.sleeveLengthCm}, ${values.inseamCm},
        ${values.neckCm}, ${values.armLengthCm}, ${values.thighCm},
        ${readText(body['shoeSize'])}, ${preferredUnit}, ${readText(body['notes'])}
      )
      on conflict (character_id) do update set
        height_cm = excluded.height_cm,
        weight_kg = excluded.weight_kg,
        body_type = excluded.body_type,
        chest_cm = excluded.chest_cm,
        waist_cm = excluded.waist_cm,
        hips_cm = excluded.hips_cm,
        shoulder_width_cm = excluded.shoulder_width_cm,
        sleeve_length_cm = excluded.sleeve_length_cm,
        inseam_cm = excluded.inseam_cm,
        neck_cm = excluded.neck_cm,
        arm_length_cm = excluded.arm_length_cm,
        thigh_cm = excluded.thigh_cm,
        shoe_size = excluded.shoe_size,
        preferred_unit = excluded.preferred_unit,
        notes = excluded.notes,
        updated_at = now()
      returning character_id, height_cm, weight_kg, body_type, chest_cm, waist_cm,
                hips_cm, shoulder_width_cm, sleeve_length_cm, inseam_cm, neck_cm,
                arm_length_cm, thigh_cm, shoe_size, preferred_unit, notes, updated_at`;
    if (row === undefined) throw new Error('measurement upsert returned no row');

    return reply.code(200).send({ characterId, measurements: toMeasurements(row) });
  }));
}

/*
 * `scene_key as scene_id` — 0075. The WIRE SHAPE IS UNTOUCHED: clients still
 * receive `sceneId`, and it now carries a derived key rather than a row uuid
 * that a re-parse empties. Same decision 0070 made for measurement
 * specifications, aliased the same way so the two cannot drift.
 *
 * AND `updated_at` RIDES ALONG AS `version`, which is the whole concurrency
 * mechanism.
 *
 * `config` is replaced wholesale on PATCH — deliberately, because clearing a
 * key has to be expressible and a merging write cannot express a deletion by
 * omission. The cost is a read-modify-write over a shared blob, and two
 * surfaces already do it: the embroidery studio reads the costume back before
 * writing, and the costume editor rebuilds its payload from the copy it
 * loaded. Both transmit every key.
 *
 * So a writer has to be able to say WHAT IT READ. The row already carries
 * `updated_at`; naming it `version` on the wire says what it is for, because a
 * timestamp invites arithmetic and this is an opaque token to be handed back.
 */
export const SELECT_COLUMNS = "id, name, variation_label, status, scene_key as scene_id, config, "
  + "to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.USZ') as version";

export interface CostumeListRow {
  id: string;
  name: string;
  variation_label: string | null;
  status: string;
  scene_id: string | null;
  config: unknown;
  version: string;
}

interface AppearanceRow {
  id: string;
  script_id: string;
  scene_index: number;
  display_number: string | null;
  slug: string;
  speaking: boolean;
  physically_present: boolean;
}

export function toCostumeSummary(row: CostumeListRow) {
  return {
    id: row.id,
    name: row.name,
    variationLabel: row.variation_label,
    status: row.status,
    sceneId: row.scene_id,
    config: row.config ?? {},
    version: row.version,
  };
}
