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
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor } from '../storage.js';
import { toCostumeSummary, type CostumeListRow } from './characters.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NAME = 200;
const MAX_ACCESSORIES = 50;

/** The four component slots. Fixed here because the UI renders one field each. */
const COMPONENT_SLOTS = ['top', 'bottom', 'outerwear', 'footwear'] as const;
const COLOR_ROLES = ['primary', 'secondary', 'accent'] as const;

/**
 * ── EMBROIDERY LIVES IN THE COSTUME'S CONFIG, NOT IN A TABLE OF ITS OWN ──
 *
 * It is the same call the header of this file already makes, for the same
 * reason: it is read and written WHOLE, by one editor, and nothing outside
 * that editor needs to see inside it. A designer's thread choices are a
 * working shape rather than a schema — the day somebody wants two motifs on
 * one costume this becomes an array, and that must not be a migration.
 *
 * The contrast is `specification_poms`, which is five tables precisely because
 * its values ARE individually addressable. Nothing here is: no query will ever
 * ask "which costumes use gold thread" without also wanting the whole design.
 *
 * `sourceKey` is a storage key, never a URL. A URL here would be a presigned
 * one, and a presigned URL stored in a row is a link with an expiry date that
 * nothing marks — the same shelf-life mistake this repo has already paid for
 * with scene-row uuids.
 *
 * AND IT IS NOT THE CLIENT'S TO NAME. The request carries `sourceSha256`; the
 * key is rebuilt from the caller's org and the costume's project. It used to
 * be stored as sent, which made an artwork reference a place a caller could
 * point anywhere — harmless only for as long as nothing read it.
 */
const EMBROIDERY_STYLES = ['flat', 'satin', 'puff'] as const;
const EMBROIDERY_DENSITIES = ['low', 'medium', 'high'] as const;
const EMBROIDERY_LENGTHS = ['short', 'medium', 'long'] as const;
const EMBROIDERY_THICKNESSES = ['fine', 'standard', 'heavy'] as const;
const EMBROIDERY_PLACEMENTS = [
  'left-chest', 'right-chest', 'centre-chest', 'sleeve', 'back', 'custom',
] as const;
const MAX_THREAD_KEYS = 8;

export interface EmbroideryPlacement {
  preset: (typeof EMBROIDERY_PLACEMENTS)[number];
  /** Fractions of the garment frame, so a placement survives being drawn at
   * any size. Clamped rather than dropped — a design nudged off the edge is a
   * mistake to correct, not a reason to lose the rest of the record. */
  x: number;
  y: number;
  scale: number;
  /** Degrees. */
  rotation: number;
}

export interface EmbroideryDesign {
  /**
   * The uploaded artwork, by storage key. Null means settings were saved
   * before any artwork was — a real state, and not the same as no design.
   *
   * WRITTEN FROM A DIGEST, NEVER FROM THE REQUEST. The client sends
   * `sourceSha256`; the key is rebuilt here from the caller's organisation and
   * the costume's own project. See `normalizeEmbroidery`.
   */
  sourceKey: string | null;
  sourceName: string | null;
  style: (typeof EMBROIDERY_STYLES)[number];
  density: (typeof EMBROIDERY_DENSITIES)[number];
  stitchLength: (typeof EMBROIDERY_LENGTHS)[number];
  thickness: (typeof EMBROIDERY_THICKNESSES)[number];
  simplify: number;
  removeBackground: boolean;
  /** One thread key per colour the artwork was reduced to, in that order. */
  threadKeys: string[];
  placement: EmbroideryPlacement;
}

export interface CostumeConfig {
  colors: Record<(typeof COLOR_ROLES)[number], string | null>;
  fabric: { material: string | null; custom: string | null };
  components: Record<(typeof COMPONENT_SLOTS)[number], string | null>;
  accessories: string[];
  /** Null on every costume that has never been through the Embroidery Studio,
   * which is all of them until somebody saves one. */
  embroidery: EmbroideryDesign | null;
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
export function normalizeConfig(raw: unknown, scope: KeyScope): CostumeConfig {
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
    embroidery: normalizeEmbroidery(input['embroidery'], scope),
  };
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

/** A finite number inside a range, or the fallback. NaN and Infinity both take
 * the fallback: a stored coordinate that is not a number puts the design
 * nowhere, and "nowhere" renders as a silently absent motif. */
function clamped(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

/** Where an artwork key may be rebuilt to. Both halves are server-side facts. */
export interface KeyScope {
  orgId: string;
  projectId: string;
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** Retired with the change below. Named so a stale caller fails loudly. */
export const RETIRED_EMBROIDERY_FIELD = 'sourceKey';

export function normalizeEmbroidery(
  raw: unknown, scope: KeyScope,
): EmbroideryDesign | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const placeIn = (typeof input['placement'] === 'object' && input['placement'] !== null
    ? input['placement'] : {}) as Record<string, unknown>;

  const threadsIn = Array.isArray(input['threadKeys']) ? input['threadKeys'] : [];

  return {
    /*
     * DERIVED FROM THE DIGEST, NOT TAKEN FROM THE REQUEST.
     *
     * This used to read `sourceKey` straight off the body — "a storage key is
     * opaque here", stored as given. That was true and it was the same defect
     * as `scripts.storage_key` and the measurement-spec image keys, one step
     * behind them: nothing dereferenced it yet, so it was a value a caller in
     * one organisation could point at another's object with no consequence
     * until somebody rendered it.
     *
     * "We will fix it when the read path arrives" is exactly how the other two
     * survived. The studio is live; the read path is arriving.
     */
    sourceKey: (() => {
      const sha = readString(input['sourceSha256'], 64);
      if (sha === null) return null;
      const lower = sha.toLowerCase();
      return SHA256_HEX.test(lower)
        ? storageKeyFor(scope.orgId, scope.projectId, lower)
        : null;
    })(),
    sourceName: readString(input['sourceName'], 200),
    style: oneOf(input['style'], EMBROIDERY_STYLES, 'satin'),
    density: oneOf(input['density'], EMBROIDERY_DENSITIES, 'medium'),
    stitchLength: oneOf(input['stitchLength'], EMBROIDERY_LENGTHS, 'medium'),
    thickness: oneOf(input['thickness'], EMBROIDERY_THICKNESSES, 'standard'),
    simplify: Math.round(clamped(input['simplify'], 0, 3, 1)),
    removeBackground: input['removeBackground'] !== false,
    threadKeys: threadsIn
      .map((k) => readString(k, 40))
      .filter((k): k is string => k !== null)
      .slice(0, MAX_THREAD_KEYS),
    placement: {
      preset: oneOf(placeIn['preset'], EMBROIDERY_PLACEMENTS, 'left-chest'),
      x: clamped(placeIn['x'], 0, 1, 0.375),
      y: clamped(placeIn['y'], 0, 1, 0.335),
      scale: clamped(placeIn['scale'], 0.02, 1, 0.16),
      rotation: clamped(placeIn['rotation'], -180, 180, 0),
    },
  };
}

const SELECT_COLUMNS = 'id, name, variation_label, status, scene_id, config';

/**
 * PROJECT-SCOPED (Phase 20), NOT ONLY ORG-SCOPED. Before this phase, every
 * route below resolved a character or costume by id alone, trusting RLS's
 * ORG boundary only — the identical gap Phase 10/18/19 already found and
 * closed on `design-requests.ts` and `merchandise.ts`'s own sibling
 * routes, unaudited on Scene Studio's own core resource until now. A
 * costume embeds a designer's working config (colours, fabric, embroidery
 * placement); `DELETE /v1/costumes/:id` was real, irreversible data loss
 * across a project boundary, and `POST /v1/characters/:id/costumes` let a
 * caller attach a costume to ANY character in the org, not only one in
 * their own project. `projectId` is a REQUIRED query parameter, the
 * identical shape used on `GET /v1/design-requests/concepts/:id` and the
 * routes Phase 18/19 already closed: this file's URLs carry no project
 * id, and there is no `Membership.projectId` either. Filtered directly
 * into each row fetch, so a project mismatch reads IDENTICALLY to "does
 * not exist."
 */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/** A character, scoped to the project the caller named — never just any
 * character the org's RLS happens to let the transaction see. */
async function resolveCharacterInProject(
  tx: OrgTx, characterId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

/** A costume, scoped to the project the caller named — resolved through
 * its owning character, the same join `PATCH /v1/costumes/:id` already
 * used to find a project id, now also used to CHECK one. */
async function resolveCostumeInProject(
  tx: OrgTx, costumeId: string, projectId: string,
): Promise<{ id: string; character_id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; character_id: string; project_id: string }[]>`
    select c.id, c.character_id, ch.project_id
      from costumes c
      join characters ch on ch.id = c.character_id
     where c.id = ${costumeId}::uuid and ch.project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

export function registerCostumes(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/characters/:id/costumes — every look for one character. */
  app.get('/v1/characters/:id/costumes', orgRoute(async ({ tx, request, reply }) => {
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
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const found = await resolveCharacterInProject(tx, characterId, projectId);
    if (found === null) return reply.code(404).send({ error: 'character not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name']);
    if (name === null) return reply.code(400).send({ error: 'name is required' });


    /*
     * REFUSED BY NAME, not ignored. A stale client would otherwise get a 200
     * with its artwork silently unattached — and the old exploit would read as
     * "no longer works" when it was really "no longer says".
     */
    const design = (body['config'] as Record<string, unknown> | undefined)?.['embroidery'];
    if (typeof design === 'object' && design !== null
        && (design as Record<string, unknown>)[RETIRED_EMBROIDERY_FIELD] !== undefined) {
      return reply.code(400).send({
        error: 'config.embroidery.sourceKey no longer accepted',
        detail:
          'Send config.embroidery.sourceSha256 instead. The storage key is derived from '
          + 'your organisation and this costume\'s project; it is not yours to name.',
      });
    }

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
        ${tx.json(normalizeConfig(body['config'], {
          orgId: membership.orgId, projectId: found.project_id,
        }) as never)}
      ) returning ${tx.unsafe(SELECT_COLUMNS)}`;
    if (row === undefined) throw new Error('costume insert returned no row');

    return reply.code(201).send(toCostumeSummary(row));
  }));

  /** GET /v1/costumes/:id */
  app.get('/v1/costumes/:id', orgRoute(async ({ tx, request, reply }) => {
    const costumeId = (request.params as { id: string }).id;
    if (!UUID.test(costumeId)) return reply.code(400).send({ error: 'costume id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const rows = await tx<(CostumeListRow & { character_id: string })[]>`
      select c.id, c.name, c.variation_label, c.status, c.scene_id, c.config, c.character_id
      from costumes c
      join characters ch on ch.id = c.character_id
      where c.id = ${costumeId}::uuid and ch.project_id = ${projectId}::uuid`;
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
  app.patch('/v1/costumes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const costumeId = (request.params as { id: string }).id;
    if (!UUID.test(costumeId)) return reply.code(400).send({ error: 'costume id must be a uuid' });
    const queryProjectId = requireProjectId(request);
    if (queryProjectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    /*
     * THE PROJECT COMES FROM THE COSTUME, through RLS, same as before — but
     * now also CHECKED against the caller's own `projectId`, not merely
     * read to rebuild an artwork key. A caller cannot nominate the project
     * any more than it can nominate the org, and now cannot act on a
     * costume outside the one it named either.
     */
    const found = await resolveCostumeInProject(tx, costumeId, queryProjectId);
    if (found === null) return reply.code(404).send({ error: 'costume not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    if (body['name'] !== undefined && readString(body['name']) === null) {
      // Present but empty. Distinct from absent, which means "not changing it".
      return reply.code(400).send({ error: 'name cannot be empty' });
    }
    if (body['status'] !== undefined && body['status'] !== 'draft' && body['status'] !== 'approved') {
      return reply.code(400).send({ error: "status must be 'draft' or 'approved'" });
    }

    const design = (body['config'] as Record<string, unknown> | undefined)?.['embroidery'];
    if (typeof design === 'object' && design !== null
        && (design as Record<string, unknown>)[RETIRED_EMBROIDERY_FIELD] !== undefined) {
      return reply.code(400).send({
        error: 'config.embroidery.sourceKey no longer accepted',
        detail:
          'Send config.embroidery.sourceSha256 instead. The storage key is derived from '
          + 'your organisation and this costume\'s project; it is not yours to name.',
      });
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
          : tx.json(normalizeConfig(body['config'], {
            orgId: membership.orgId, projectId: found.project_id,
          }) as never)},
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
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const found = await resolveCostumeInProject(tx, costumeId, projectId);
    if (found === null) return reply.code(404).send({ error: 'costume not found' });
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
