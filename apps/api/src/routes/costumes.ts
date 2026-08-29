/**
 * Costumes — the looks a designer builds for a character.
 *
 * ── WHY `config` IS ONE jsonb COLUMN AND NOT TWELVE ──
 *
 * Colours, fabric and per-slot components are a designer's working shape, not
 * a schema: a period drama wants a different set of component slots from a
 * contemporary thriller, and the vocabulary for "fabric" belongs to the
 * production, not to us. Normalising it would mean a migration every time a
 * costume department words something differently.
 *
 * This is the same call `scenes.user_overrides` and `scripts.parse_profile`
 * already make. What it costs is that the database cannot validate the inside
 * of the object, so the shape is normalised HERE on the way in — a config that
 * arrives malformed is stored normalised rather than stored as sent, so a
 * reader never has to defend against a shape a writer allowed through.
 *
 * ── NO IDEMPOTENCY-KEY, UNLIKE SCRIPT UPLOAD ──
 *
 * That rule exists because a double-clicked upload costs a second parse and a
 * second bill. A double-clicked "new variation" costs one extra draft row that
 * the user can see and delete. Requiring a key here would be ceremony bought
 * with nothing.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { toCostumeSummary, type CostumeListRow } from './characters.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NAME = 200;
const MAX_ACCESSORIES = 50;

/** The four component slots. Fixed here because the UI renders one field each. */
const COMPONENT_SLOTS = ['top', 'bottom', 'outerwear', 'footwear'] as const;
const COLOR_ROLES = ['primary', 'secondary', 'accent'] as const;

export interface CostumeConfig {
  colors: Record<(typeof COLOR_ROLES)[number], string | null>;
  fabric: { material: string | null; custom: string | null };
  components: Record<(typeof COMPONENT_SLOTS)[number], string | null>;
  accessories: string[];
}

/** `#rgb` or `#rrggbb`. Anything else is dropped rather than stored to be rendered. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function readString(raw: unknown, max = MAX_NAME): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed.slice(0, max);
}

/**
 * Normalise whatever arrived into the exact config shape.
 *
 * Every branch has a defined answer, so the stored object always has all four
 * keys and every slot present. A reader can then index it without optional
 * chaining at every level, and an older costume saved before a slot existed
 * reads back as null rather than undefined.
 */
export function normalizeConfig(raw: unknown): CostumeConfig {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;

  const colorsIn = (typeof input['colors'] === 'object' && input['colors'] !== null
    ? input['colors'] : {}) as Record<string, unknown>;
  const colors = {} as CostumeConfig['colors'];
  for (const role of COLOR_ROLES) {
    const value = readString(colorsIn[role], 9);
    colors[role] = value !== null && HEX.test(value) ? value.toLowerCase() : null;
  }

  const fabricIn = (typeof input['fabric'] === 'object' && input['fabric'] !== null
    ? input['fabric'] : {}) as Record<string, unknown>;

  const componentsIn = (typeof input['components'] === 'object' && input['components'] !== null
    ? input['components'] : {}) as Record<string, unknown>;
  const components = {} as CostumeConfig['components'];
  for (const slot of COMPONENT_SLOTS) {
    components[slot] = readString(componentsIn[slot], 300);
  }

  const accessoriesIn = Array.isArray(input['accessories']) ? input['accessories'] : [];
  const accessories = accessoriesIn
    .map((a) => readString(a, 200))
    .filter((a): a is string => a !== null)
    .slice(0, MAX_ACCESSORIES);

  return {
    colors,
    fabric: {
      material: readString(fabricIn['material'], 60),
      custom: readString(fabricIn['custom'], 120),
    },
    components,
    accessories,
  };
}

const SELECT_COLUMNS = 'id, name, variation_label, status, scene_id, config';

export function registerCostumes(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/characters/:id/costumes — every look for one character. */
  app.get('/v1/characters/:id/costumes', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }

    const character = await tx<{ id: string }[]>`
      select id from characters where id = ${characterId}::uuid`;
    if (character[0] === undefined) return reply.code(404).send({ error: 'character not found' });

    const rows = await tx<CostumeListRow[]>`
      select id, name, variation_label, status, scene_id, config
      from costumes where character_id = ${characterId}::uuid
      order by created_at asc, id asc`;
    return { characterId, costumes: rows.map(toCostumeSummary) };
  }));

  /**
   * POST /v1/characters/:id/costumes — a new look, or a variation of one.
   *
   * "Duplicate as variation" is this same route with the source's config in
   * the body; the client already holds it. A dedicated /duplicate endpoint
   * would be a second way to do one thing, and the two would drift.
   */
  app.post('/v1/characters/:id/costumes', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }

    const character = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from characters where id = ${characterId}::uuid`;
    const found = character[0];
    if (found === undefined) return reply.code(404).send({ error: 'character not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name']);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const sceneId = await resolveSceneId(tx, body['sceneId'], characterId);
    if (sceneId === 'invalid') {
      return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
    }
    if (sceneId === 'not-found') {
      // The scene exists to somebody, but not to this character or this org.
      // Silently storing null would produce a costume attached to nothing and
      // no explanation for it.
      return reply.code(400).send({
        error: 'sceneId does not name a scene this character appears in',
      });
    }

    const [row] = await tx<CostumeListRow[]>`
      insert into costumes (
        org_id, project_id, character_id, scene_id, name, variation_label, status, config
      ) values (
        ${membership.orgId}::uuid, ${found.project_id}::uuid, ${characterId}::uuid,
        ${sceneId}, ${name}, ${readString(body['variationLabel'], 80)},
        ${body['status'] === 'approved' ? 'approved' : 'draft'},
        ${tx.json(normalizeConfig(body['config']) as never)}
      ) returning ${tx.unsafe(SELECT_COLUMNS)}`;
    if (row === undefined) throw new Error('costume insert returned no row');

    return reply.code(201).send(toCostumeSummary(row));
  }));

  /** GET /v1/costumes/:id */
  app.get('/v1/costumes/:id', orgRoute(async ({ tx, request, reply }) => {
    const costumeId = (request.params as { id: string }).id;
    if (!UUID.test(costumeId)) return reply.code(400).send({ error: 'costume id must be a uuid' });

    const rows = await tx<(CostumeListRow & { character_id: string })[]>`
      select id, name, variation_label, status, scene_id, config, character_id
      from costumes where id = ${costumeId}::uuid`;
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'costume not found' });
    return { ...toCostumeSummary(row), characterId: row.character_id };
  }));

  /**
   * PATCH /v1/costumes/:id — save the editor.
   *
   * `config` is replaced WHOLESALE when present, not merged. The editor holds
   * the entire config in state and sends all of it, so a deep merge would only
   * differ from a replace when the client sent a partial object — which would
   * mean clearing a colour was impossible to express.
   *
   * The other fields are genuinely partial: sending only `status` to approve a
   * costume must not blank its name.
   */
  app.patch('/v1/costumes/:id', orgRoute(async ({ tx, request, reply }) => {
    const costumeId = (request.params as { id: string }).id;
    if (!UUID.test(costumeId)) return reply.code(400).send({ error: 'costume id must be a uuid' });

    const existing = await tx<{ id: string; character_id: string }[]>`
      select id, character_id from costumes where id = ${costumeId}::uuid`;
    const found = existing[0];
    if (found === undefined) return reply.code(404).send({ error: 'costume not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    if (body['name'] !== undefined && readString(body['name']) === null) {
      // Present but empty. Distinct from absent, which means "not changing it".
      return reply.code(400).send({ error: 'name cannot be empty' });
    }
    if (body['status'] !== undefined && body['status'] !== 'draft' && body['status'] !== 'approved') {
      return reply.code(400).send({ error: "status must be 'draft' or 'approved'" });
    }

    let sceneId: string | null | 'invalid' | 'not-found' | 'unchanged' = 'unchanged';
    if (body['sceneId'] !== undefined) {
      sceneId = await resolveSceneId(tx, body['sceneId'], found.character_id);
      if (sceneId === 'invalid') {
        return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
      }
      if (sceneId === 'not-found') {
        return reply.code(400).send({
          error: 'sceneId does not name a scene this character appears in',
        });
      }
    }

    const [row] = await tx<CostumeListRow[]>`
      update costumes set
        name = ${body['name'] === undefined ? tx`name` : readString(body['name'])},
        variation_label = ${body['variationLabel'] === undefined
          ? tx`variation_label`
          : readString(body['variationLabel'], 80)},
        status = ${body['status'] === undefined ? tx`status` : String(body['status'])},
        scene_id = ${sceneId === 'unchanged' ? tx`scene_id` : sceneId},
        config = ${body['config'] === undefined
          ? tx`config`
          : tx.json(normalizeConfig(body['config']) as never)},
        updated_at = now()
      where id = ${costumeId}::uuid
      returning ${tx.unsafe(SELECT_COLUMNS)}`;
    if (row === undefined) throw new Error('costume update returned no row');

    return toCostumeSummary(row);
  }));

  /** DELETE /v1/costumes/:id */
  app.delete('/v1/costumes/:id', orgRoute(async ({ tx, request, reply }) => {
    const costumeId = (request.params as { id: string }).id;
    if (!UUID.test(costumeId)) return reply.code(400).send({ error: 'costume id must be a uuid' });

    const rows = await tx<{ id: string }[]>`
      delete from costumes where id = ${costumeId}::uuid returning id`;
    // A delete that matched nothing is a 404 rather than a cheerful 204: the
    // caller asked to remove something specific and it was not there, which
    // they may well want to know.
    if (rows[0] === undefined) return reply.code(404).send({ error: 'costume not found' });
    return reply.code(204).send(undefined);
  }));
}

/**
 * Resolve the optional scene link.
 *
 * A costume may hang off no scene at all — a character's general look. When one
 * IS named it must be a scene this character actually appears in, checked
 * through `scene_characters` so the link cannot point at a scene from another
 * film, or one this person is not in. RLS scopes the lookup to the org for
 * free, so a scene id from another tenant resolves to nothing.
 */
async function resolveSceneId(
  tx: import('../org-context.js').OrgTx,
  raw: unknown,
  characterId: string,
): Promise<string | null | 'invalid' | 'not-found'> {
  if (raw === null || raw === '' || raw === undefined) return null;
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';

  const rows = await tx<{ scene_id: string }[]>`
    select scene_id from scene_characters
    where scene_id = ${raw}::uuid and character_id = ${characterId}::uuid`;
  return rows[0] === undefined ? 'not-found' : raw;
}
