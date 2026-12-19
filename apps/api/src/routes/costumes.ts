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
import { randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import { toCostumeSummary, SELECT_COLUMNS, type CostumeListRow } from './characters.js';
import { recordActivity } from '../activity.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The key shapes `costumes_scene_key_shape` (0075) admits. A parsed scene's key
   is the only one a costume can be linked by; see `resolveSceneKey`. */
const PARSED_SCENE_KEY = /^p:[0-9a-f]{32}$/;
const DERIVED_SCENE_KEY = /^(m:[0-9a-f]{16}|a:[0-9]+|u:.+)$/;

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
/**
 * THE GARMENT A DESIGN WAS PREVIEWED ON — a subset of the product's own
 * `GarmentType` vocabulary, never a new catalogue.
 *
 * Upper-body only, because every placement preset above names a place on a
 * torso: "left chest" on a waistband is not an instruction anybody can act on.
 * Kept in step with `GARMENT_ASSET_KEYS` in the web client, for the reason the
 * curve keys and the body regions are — three spellings of one closed set is
 * two more than this file would like, and the alternative is the API importing
 * from the web app.
 */
const EMBROIDERY_GARMENTS = [
  'tshirt', 'top', 'blouse', 'jacket', 'dress', 'costume_top',
] as const;

const EMBROIDERY_PLACEMENTS = [
  'left-chest', 'right-chest', 'centre-chest', 'sleeve', 'back', 'custom',
] as const;
const MAX_THREAD_KEYS = 8;

/**
 * HOW MANY PLACEMENTS ONE DESIGN MAY HAVE.
 *
 * A chest motif, a back panel, two sleeves and a collar is five, and a costume
 * carrying more embroidered positions than this is not one thing a workshop
 * quotes as a unit. The cap exists because this is a jsonb blob read in full on
 * every costume request, not because twelve is a meaningful limit on tailoring.
 *
 * NOT the prototype's 190 pins. Those are annotations on a reference image,
 * which remain unbuilt and have no table.
 */
const MAX_PLACEMENTS = 12;

/** A placement id as the client mints it: url-safe, short, and opaque here. */
const PLACEMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface EmbroideryPlacement {
  /**
   * A STABLE IDENTITY THAT IS NOT THE ARRAY POSITION.
   *
   * Placements are reordered, inserted and removed while somebody works, and
   * CLAUDE.md records what addressing one by position costs — a test that
   * seeded one costume and clicked another, and a palette row whose React key
   * was the word being typed, which unmounted on every keystroke and kept only
   * the first character.
   *
   * Minted by the client because that is where a placement is created, and
   * stored because a placement is a durable thing: a back panel is still the
   * same back panel after a reload, and a per-placement figure has to be able
   * to name which one it belongs to.
   */
  id: string;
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
  /**
   * THE SURFACE, not a costume relationship.
   *
   * Which garment the design was composed against, so reopening the costume
   * shows the preview that was approved rather than whichever surface the
   * studio happens to default to. It does NOT make the garment own the design,
   * and it does not claim the costume IS this garment — a costume's own
   * components are free text and say nothing about cut.
   */
  garment: (typeof EMBROIDERY_GARMENTS)[number];
  /**
   * EVERY PLACE THIS DESIGN IS WORKED, never empty.
   *
   * Replaces the single `placement`. A chest motif and a back panel are two
   * pieces of work on one costume and a workshop prices them separately, so
   * they cannot be one position with a preset name.
   *
   * Always at least one entry: "a design that is worked nowhere" is not a
   * state the studio can produce, and an empty array would render as a design
   * that silently appears on no part of the garment.
   */
  placements: EmbroideryPlacement[];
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
    /* Defaulting to the t-shirt is what makes every design saved before this
       field existed keep rendering on the surface it was drawn against. */
    garment: oneOf(input['garment'], EMBROIDERY_GARMENTS, 'tshirt'),
    placements: normalizePlacements(input),
  };
}

/**
 * ══ ONE PLACEMENT OR MANY, ALWAYS STORED AS MANY ══
 *
 * Three inputs arrive here and all three have to produce a non-empty list:
 *
 *   `placements`  the current shape
 *   `placement`   every design saved before this existed, and the only reason
 *                 this function reads it at all
 *   neither       a design whose placement was dropped or malformed
 *
 * ── WHY THE LEGACY KEY IS READ HERE AND NOT ONLY MIGRATED ──
 *
 * 0076 converts the rows that exist. That is a different job from fixing what
 * WRITES, and CLAUDE.md records the exact trap: migration 0038 cleaned the
 * vocabulary rows while the seed kept re-creating them, so the database looked
 * right on every machine anybody checked. Cleaning data and correcting the
 * write path are two jobs, and doing only the first makes the second
 * invisible. A page still holding the old shape — a tab open across a
 * rebuild, which is the state a long demo session reaches — writes `placement`
 * and is accepted here rather than silently losing where the design goes.
 *
 * The stored shape is `placements` ONLY. `placement` is never written back,
 * because two spellings of one fact agree right up until somebody edits one.
 */
function normalizePlacements(input: Record<string, unknown>): EmbroideryPlacement[] {
  const listed = Array.isArray(input['placements']) ? input['placements'] : null;
  const legacy = typeof input['placement'] === 'object' && input['placement'] !== null
    ? [input['placement']]
    : null;

  /*
   * A DEFAULT, NOT AN EMPTY LIST. An empty array would read as a design worked
   * on no part of the garment, which is not a state the studio can produce and
   * renders as a motif that is silently nowhere. CLAUDE.md's framing: a value
   * we cannot keep is a recorded state, never a skip.
   */
  const source = (listed !== null && listed.length > 0 ? listed : legacy) ?? [{}];

  return source.slice(0, MAX_PLACEMENTS).map((entry, index) => {
    const at = (typeof entry === 'object' && entry !== null
      ? entry : {}) as Record<string, unknown>;
    const sent = readString(at['id'], 64);
    return {
      /*
       * MINTED HERE WHEN ABSENT, which is every placement converted from the
       * legacy single key. `index` is deliberately NOT the fallback: an id
       * derived from a position stops being that placement's identity the
       * moment somebody reorders the list, and would do it silently.
       */
      id: sent !== null && PLACEMENT_ID.test(sent) ? sent : `p${index}-${randomUUID()}`,
      preset: oneOf(at['preset'], EMBROIDERY_PLACEMENTS, 'left-chest'),
      x: clamped(at['x'], 0, 1, 0.375),
      y: clamped(at['y'], 0, 1, 0.335),
      scale: clamped(at['scale'], 0.02, 1, 0.16),
      rotation: clamped(at['rotation'], -180, 180, 0),
    };
  });
}

/*
 * A VERSION IS COMPARED FOR EQUALITY AND NOTHING ELSE, so it is read without
 * the trimming and 200-character truncation `readString` applies to names. A
 * silently truncated token would compare unequal and be reported to the user
 * as somebody else's concurrent write, which is a lie about what happened.
 */
function readVersion(raw: unknown): string | null {
  return typeof raw === 'string' && raw !== '' ? raw : null;
}

/**
 * A PRESIGNED URL FOR THE ARTWORK, COMPUTED AT READ TIME.
 *
 * `sourceKey` is a storage key and the row stores only that, deliberately: a
 * presigned URL has an expiry and a stored one is a reference with a shelf
 * life nothing marks. So the URL is minted on every read instead, from the key
 * the SERVER derived — a caller still cannot name an object, and cannot reach
 * one outside its own organisation, because the row it comes from is behind
 * RLS.
 *
 * This is the same shape `loadSpecDetail` already uses for the specification
 * photographs, and it is deliberately NOT part of the stored config: the read
 * shape carries it, the write shape does not, and `normalizeEmbroidery` keeps
 * it that way by whitelisting.
 */
function artworkUrlFor(config: unknown, storage: Storage): string | null {
  if (typeof config !== 'object' || config === null) return null;
  const design = (config as { embroidery?: { sourceKey?: unknown } | null }).embroidery;
  const key = design?.sourceKey;
  return typeof key === 'string' && key !== '' ? storage.presignDownload(key).url : null;
}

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

export function registerCostumes(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage,
): void {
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
      select ${tx.unsafe(SELECT_COLUMNS)}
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

    const sceneKey = await resolveSceneKey(tx, body['sceneId'], characterId);
    if (sceneKey === 'invalid') {
      return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
    }
    if (sceneKey === 'not-found') {
      // The scene exists to somebody, but not to this character or this org.
      // Silently storing null would produce a costume attached to nothing and
      // no explanation for it.
      return reply.code(400).send({
        error: 'sceneId does not name a scene this character appears in',
      });
    }

    const [row] = await tx<CostumeListRow[]>`
      insert into costumes (
        org_id, project_id, character_id, scene_key, name, variation_label, status, config
      ) values (
        ${membership.orgId}::uuid, ${found.project_id}::uuid, ${characterId}::uuid,
        ${sceneKey}, ${name}, ${readString(body['variationLabel'], 80)},
        ${body['status'] === 'approved' ? 'approved' : 'draft'},
        ${tx.json(normalizeConfig(body['config'], {
          orgId: membership.orgId, projectId: found.project_id,
        }) as never)}
      ) returning ${tx.unsafe(SELECT_COLUMNS)}`;
    if (row === undefined) throw new Error('costume insert returned no row');

    // Update 5, Prompt 15e: "costume added", in this transaction.
    const created = toCostumeSummary(row);
    const [who] = await tx<{ canonical_name: string }[]>`select canonical_name from characters where id = ${characterId}::uuid`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: found.project_id, actorUserId: membership.userId, verb: 'created',
      entityKind: 'costume', entityIdentity: created.id, summary: `Added the costume ${name} for ${who?.canonical_name ?? 'a character'}`,
    }, request);
    return reply.code(201).send(created);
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
      select ${tx.unsafe(SELECT_COLUMNS)}, character_id
      from costumes
      where id = ${costumeId}::uuid
        and character_id in (select id from characters where project_id = ${projectId}::uuid)`;
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'costume not found' });
    /*
     * `artworkUrl` is a SIBLING of the config, not a field inside it. Putting
     * it in `config.embroidery` would make the shape that comes out differ
     * from the shape that goes in, and this config is written back WHOLESALE —
     * so a client echoing what it read would be sending a URL to be stored.
     */
    return {
      ...toCostumeSummary(row),
      characterId: row.character_id,
      artworkUrl: artworkUrlFor(row.config, storage),
    };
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
    const existing = await tx<{
      id: string; character_id: string; project_id: string;
      config: Record<string, unknown>; version: string; scene_key: string | null;
    }[]>`
      select c.id, c.character_id, ch.project_id, c.config, c.scene_key,
             to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.USZ') as version
        from costumes c
        join characters ch on ch.id = c.character_id
       where c.id = ${costumeId}::uuid and ch.project_id = ${queryProjectId}::uuid`;
    const found = existing[0];
    if (found === undefined) return reply.code(404).send({ error: 'costume not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * ══ A STALE CONFIG WRITE IS REFUSED, NOT WON ══
     *
     * Only for `config`, and the asymmetry is the point. Every other field
     * here is independently keep-or-replace — sending `status` alone cannot
     * blank the name, and a test pins that. `config` is one jsonb value, so a
     * write aimed at ONE key necessarily carries every other key with it, and
     * a stale copy of those keys silently destroys whatever changed under it.
     *
     * The symptom is an ABSENCE: both writes return 200 and the screen shows a
     * costume quietly missing work somebody did. CLAUDE.md's framing decides
     * the shape — throw when continuing produces a confident falsehood, count
     * when it produces a true but partial answer. A dropped config key is the
     * first: the costume on screen asserts, with no hedge, that there is no
     * embroidery design.
     *
     * So the version is REQUIRED when config is sent rather than optional. An
     * optional one is honoured by writers that pass it and ignored by writers
     * that do not, which leaves exactly the hole it was added to close.
     */
    if (body['config'] !== undefined) {
      const sent = readVersion(body['version']);
      if (sent === null) {
        return reply.code(400).send({
          error: 'version is required when config is sent',
          detail: 'Read the costume first and send back the `version` it returned. '
            + 'config is replaced wholesale, so a write made from a stale copy would '
            + 'erase whatever changed in the meantime.',
        });
      }
      if (sent !== found.version) {
        /*
         * THE 409 CARRIES WHAT THE CALLER NEEDS TO RECOVER, which is the house
         * pattern — the cost-ceiling refusals put `spentUsd` and `ceilingUsd`
         * in the body for the same reason. "It failed" without the facts sends
         * somebody to the logs for something the response already had.
         */
        const mine = (body['config'] ?? {}) as Record<string, unknown>;
        const theirs = found.config ?? {};
        const changed = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])]
          .filter((k) => JSON.stringify(theirs[k]) !== JSON.stringify(mine[k]))
          .sort();
        return reply.code(409).send({
          error: 'the costume changed while you were working',
          detail: 'Somebody else saved this costume after you opened it. Reload to see '
            + 'their change, then make yours again.',
          currentVersion: found.version,
          sentVersion: sent,
          changed,
        });
      }
    }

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

    let sceneKey: string | null | 'invalid' | 'not-found' | 'unchanged' = 'unchanged';
    /* SENDING BACK WHAT WAS READ IS NOT A CHANGE. A `u:` link, or a `p:` key
       whose scene text has since changed, cannot be re-validated — and a
       caller echoing the costume it loaded should not be refused for a link
       it did not touch. */
    if (body['sceneId'] !== undefined && body['sceneId'] !== found.scene_key) {
      sceneKey = await resolveSceneKey(tx, body['sceneId'], found.character_id);
      if (sceneKey === 'invalid') {
        return reply.code(400).send({ error: 'sceneId must be a uuid or null' });
      }
      if (sceneKey === 'not-found') {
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
        scene_key = ${sceneKey === 'unchanged' ? tx`scene_key` : sceneKey},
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
async function resolveSceneKey(
  tx: import('../org-context.js').OrgTx,
  raw: unknown,
  characterId: string,
): Promise<string | null | 'invalid' | 'not-found'> {
  if (raw === null || raw === '' || raw === undefined) return null;
  if (typeof raw !== 'string') return 'invalid';

  /*
   * THE KEY THIS ROUTE RETURNS IS ALSO A KEY IT ACCEPTS.
   *
   * A costume reads back with `sceneId` = its stored `p:` key, and the editor
   * sends what it read. When only a uuid was accepted, every save after the
   * first was refused — rename a linked costume and the PATCH came back 400 —
   * and Duplicate failed the same way. The check is the same one the uuid
   * path makes: a CURRENT scene with this fingerprint that this character is
   * in. Two uploads can share a fingerprint, so this asks whether one exists
   * rather than picking a row.
   */
  if (PARSED_SCENE_KEY.test(raw)) {
    const [hit] = await tx<{ found: boolean }[]>`
      select exists (
        select 1 from scene_characters sc
        join scenes s on s.id = sc.scene_id
        where sc.character_id = ${characterId}::uuid and ('p:' || s.fingerprint) = ${raw}
      ) as found`;
    return hit?.found === true ? raw : 'not-found';
  }
  /*
   * Any other key shape names a scene, just not one a costume can be linked to
   * here: `u:` is a link already lost before 0075, and merged or added scenes
   * have no appearance row to check against. Saying "not a scene this
   * character appears in" lets the person choose another; "must be a uuid"
   * would tell them nothing they can act on.
   */
  if (DERIVED_SCENE_KEY.test(raw)) return 'not-found';
  if (!UUID.test(raw)) return 'invalid';

  /*
   * RETURNS THE DERIVED KEY, NEVER THE UUID IT WAS HANDED — 0075.
   *
   * `raw` is a LOOKUP HANDLE here and nothing else. `scenes` rows are deleted
   * and re-inserted whole on every re-parse (reparse.ts), so a stored uuid is
   * a reference with a shelf life and nothing marks its expiry.
   *
   * The shape matters as much as the value. 0070's predecessor converted on
   * the way OUT and wrote the unconverted uuid back into the column beside it,
   * which is how the second sighting survived the first's repair. Returning
   * the key means no raw uuid is in scope at either write site to be used by
   * mistake.
   *
   * The appearance check is unchanged: a costume's scene must be one this
   * character is actually in, which is why the join starts at
   * `scene_characters`.
   */
  const rows = await tx<{ id: string; fingerprint: string }[]>`
    select s.id, s.fingerprint
    from scene_characters sc
    join scenes s on s.id = sc.scene_id
    where sc.scene_id = ${raw}::uuid and sc.character_id = ${characterId}::uuid`;
  const found = rows[0];
  return found === undefined ? 'not-found' : breakdownKeyOf(found);
}
