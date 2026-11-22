/**
 * THE BODY, REACHED FROM A PERSON (Update 5, Prompt 14).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * PROPOSAL: `apps/api/**` is Ritik's area; these are new routes for new
 * screens, as A.3 allows, and no existing route changes shape.
 *
 * `GET` and `POST /v1/tailor-requests/:id/measurements` — the measurements a
 * workshop was sent (14f). GET lists each character's newest snapshot, what it
 * replaced, the card as it stands now and every field that differs. POST is
 * "Send the update": a new snapshot superseding the newest, and a message in
 * the request's thread saying what moved. Never silently, and never when
 * nothing has.
 *
 * `POST /v1/characters/:id/fitting-specification` — "Open the fitting
 * workspace" from a character's Body view (14d). The fitting workspace lives on
 * a measurement specification, and the one that belongs to a character is the
 * Character Measurements kind: tagged to the character, with one size, named
 * after them (the editor's own `reshapeToCharacter`). So:
 *
 *   - exactly one exists: its id;
 *   - none exists: "<Character> — body" is created and the character's own
 *     numbers are copied into it, one measurement per measured region, each
 *     marked `value_source = 'copied'`;
 *   - several exist: every one, by name and last change — never "the first",
 *     because which of two specifications a fitting belongs to is a person's
 *     call, not a row order's.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { capture, changeLine, namedCharacters, readTeamChains } from '../body/snapshots.js';
import { recalculatePomValues } from '../measurement-grading.js';
import type { OrgTx } from '../org-context.js';
import { MessageTooLong, writeMessage } from '../tailor/requests.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A character's numbers, as the specification's measurements they become.
 *
 * The region is the specification's own vocabulary (0060/0068); the type is
 * what the number is — a girth goes round, a span goes across. Sleeve length
 * wins over arm length, which is copied only when no sleeve length exists, as
 * the figure draws them. Back length is NOT copied: on a specification
 * `length` is a garment's length, and the croquis would stretch a torso by it.
 */
export const COPIED_REGIONS: readonly {
  column: string; region: string; name: string; type: 'circumference' | 'point_to_point'; unless?: string;
}[] = [
  { column: 'height_cm', region: 'height', name: 'Height', type: 'point_to_point' },
  { column: 'neck_cm', region: 'neck', name: 'Neck', type: 'circumference' },
  { column: 'shoulder_width_cm', region: 'shoulder', name: 'Shoulder width', type: 'point_to_point' },
  { column: 'chest_cm', region: 'chest', name: 'Chest', type: 'circumference' },
  { column: 'upper_bust_cm', region: 'upper-bust', name: 'Upper bust', type: 'circumference' },
  { column: 'under_bust_cm', region: 'under-bust', name: 'Under bust', type: 'circumference' },
  { column: 'waist_cm', region: 'waist', name: 'Waist', type: 'circumference' },
  { column: 'hips_cm', region: 'hip', name: 'Hip', type: 'circumference' },
  { column: 'sleeve_length_cm', region: 'sleeve', name: 'Sleeve length', type: 'point_to_point' },
  { column: 'arm_length_cm', region: 'sleeve', name: 'Arm length', type: 'point_to_point', unless: 'sleeve_length_cm' },
  { column: 'thigh_cm', region: 'thigh', name: 'Thigh', type: 'circumference' },
  { column: 'knee_cm', region: 'knee', name: 'Knee', type: 'circumference' },
  { column: 'ankle_cm', region: 'ankle', name: 'Ankle', type: 'circumference' },
  { column: 'inseam_cm', region: 'inseam', name: 'Inseam', type: 'point_to_point' },
];

function slug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

interface SpecRow { id: string; name: string; updated_at: Date | string }

async function characterSpecs(tx: OrgTx, characterId: string, projectId: string): Promise<SpecRow[]> {
  return tx<SpecRow[]>`
    select id, name, updated_at from measurement_specifications
    where character_id = ${characterId}::uuid and project_id = ${projectId}::uuid
      and cardinality(size_labels) = 1
    order by updated_at desc, id`;
}

/** Creates "<Character> — body" with the character's numbers copied in; returns its id and how many it copied. */
async function createCharacterSpec(
  tx: OrgTx, orgId: string, projectId: string, character: { id: string; canonical_name: string },
): Promise<{ id: string; copied: number }> {
  const label = character.canonical_name;
  /* The croquis starts on the character's build: the one chosen for them, else
     the recorded gender's (D48), else none — the croquis's own default then
     applies, as it does for every specification nobody has set a kind on. */
  const [who] = await tx<{ build: string | null; gender: string | null }[]>`
    select m.build, p.gender from characters c
    left join character_measurements m on m.character_id = c.id
    left join character_profiles p on p.character_id = c.id
    where c.id = ${character.id}::uuid`;
  const kind = who?.build === 'child' ? 'kid' : who?.build === 'man' || who?.build === 'woman' ? who.build
    : who?.gender === 'male' ? 'man' : who?.gender === 'female' ? 'woman' : null;
  const [spec] = await tx<{ id: string; size_labels: string[]; base_size_label: string }[]>`
    insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label, simulation_body_kind)
    values (${orgId}::uuid, ${projectId}::uuid, ${character.id}::uuid, ${`${label} — body`},
            ${tx.array([label])}::text[], ${label}, ${kind})
    returning id, size_labels, base_size_label`;
  if (spec === undefined) throw new Error('impossible: the specification insert returned no row');

  const columns = [...new Set(COPIED_REGIONS.map((r) => r.column))];
  const [m] = await tx.unsafe<Record<string, string | null>[]>(
    `select ${columns.join(', ')} from character_measurements where character_id = $1::uuid`, [character.id]);
  let copied = 0;
  let order = 0;
  for (const r of COPIED_REGIONS) {
    const raw = m?.[r.column] ?? null;
    if (raw === null) continue;
    if (r.unless !== undefined && (m?.[r.unless] ?? null) !== null) continue;
    const valueCm = Number(raw);
    if (!Number.isFinite(valueCm) || valueCm <= 0) continue;
    const [definition] = await tx<{ id: string }[]>`
      insert into pom_definitions (org_id, name, code)
      values (${orgId}::uuid, ${r.name}, ${slug(r.name)})
      on conflict (org_id, code) do update set name = pom_definitions.name
      returning id`;
    if (definition === undefined) throw new Error('impossible: the measurement definition upsert returned no row');
    const [pom] = await tx<{ id: string }[]>`
      insert into specification_poms (
        org_id, specification_id, pom_definition_id, base_value_cm, sort_order, view,
        measurement_type, body_region, value_source
      ) values (
        ${orgId}::uuid, ${spec.id}::uuid, ${definition.id}::uuid, ${valueCm}, ${order}, 'front',
        ${r.type}, ${r.region}, 'copied'
      ) returning id`;
    if (pom === undefined) throw new Error('impossible: the measurement insert returned no row');
    await recalculatePomValues(tx, {
      orgId, specificationPomId: pom.id, sizeLabels: spec.size_labels,
      baseSizeLabel: spec.base_size_label, baseValueCm: valueCm, gradeIncrementCm: null,
    });
    copied += 1;
    order += 1;
  }
  return { id: spec.id, copied };
}

const dayOf = (isoTime: string): string => isoTime.slice(0, 10);

export function registerBody(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/tailor-requests/:id/measurements', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const [found] = await tx<{ id: string }[]>`select id from tailor_requests where id = ${id}::uuid`;
    if (found === undefined) return reply.code(404).send({ error: 'request not found' });
    return { characters: await readTeamChains(tx, id) };
  }));

  app.post('/v1/tailor-requests/:id/measurements', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'characterId');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const characterId = body['characterId'];
    if (typeof characterId !== 'string' || !UUID.test(characterId)) {
      return reply.code(400).send({ error: 'characterId must be a uuid' });
    }
    const [found] = await tx<{ id: string }[]>`select id from tailor_requests where id = ${id}::uuid`;
    if (found === undefined) return reply.code(404).send({ error: 'request not found' });

    const chains = await readTeamChains(tx, id);
    const chain = chains.find((c) => c.characterId === characterId);
    if (chain === undefined && !(await namedCharacters(tx, id)).includes(characterId)) {
      return reply.code(404).send({ error: 'that character is not on this request' });
    }
    if (chain !== undefined && chain.changes.length === 0) {
      return reply.code(409).send({ error: `Nothing has changed since these were sent on ${dayOf(chain.newest.capturedAt)}.` });
    }
    await capture(tx, {
      orgId: membership.orgId, requestId: id, characterId, capturedBy: membership.userId,
      supersedesId: chain === undefined ? null : chain.newest.id,
    });
    const name = chain?.current?.characterName ?? chain?.characterName
      ?? (await readTeamChains(tx, id)).find((c) => c.characterId === characterId)?.characterName ?? 'a character';
    try {
      await writeMessage(tx, {
        orgId: membership.orgId, requestId: id, author: { kind: 'member', userId: membership.userId },
        body: chain === undefined
          ? `Measurements sent: ${name}.`
          : `Measurements updated: ${name} — ${changeLine(chain.changes)}.`,
        files: [],
      });
    } catch (error) {
      if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
      throw error;
    }
    return reply.code(201).send({ characters: await readTeamChains(tx, id) });
  }));

  app.post('/v1/characters/:id/fitting-specification', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const projectId = (request.query as { projectId?: string }).projectId;
    if (typeof projectId !== 'string' || !UUID.test(projectId)) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const [character] = await tx<{ id: string; canonical_name: string }[]>`
      select id, canonical_name from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
    if (character === undefined) return reply.code(404).send({ error: 'character not found' });

    const specs = await characterSpecs(tx, characterId, projectId);
    if (specs.length === 1 && specs[0] !== undefined) return { state: 'one', id: specs[0].id };
    if (specs.length > 1) {
      return {
        state: 'several',
        specifications: specs.map((s) => ({
          id: s.id, name: s.name,
          updatedAt: s.updated_at instanceof Date ? s.updated_at.toISOString() : String(s.updated_at),
        })),
      };
    }
    const created = await createCharacterSpec(tx, membership.orgId, projectId, character);
    return reply.code(201).send({ state: 'created', id: created.id, copied: created.copied });
  }));
}
