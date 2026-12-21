/**
 * ACTORS AND FAMILIES — sizes that outlive one production. Migration 0091.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area.
 *
 * A character belongs to one production; the person playing it comes back for
 * the next one. The prototype's Sizes & Measurements page keeps such people in
 * "families" (a real family, a regular ensemble, a background-cast pool) so
 * their sizes are known before the first fitting. "Actors" on screen,
 * `performers` in the database.
 *
 * ── FOUR PROMISES ──
 *
 * 1. NOTHING HERE IS WRITTEN BY A MODEL. Every name and number was typed by a
 *    person, or copied column for column from what a person typed.
 * 2. A COPY SAYS WHERE IT CAME FROM. Sizes copied onto a character carry the
 *    performer and the moment, and an edit made afterwards is reported as one.
 * 3. EVERY COUNT CARRIES ITS DENOMINATOR. Analytics says "7 of 12 characters",
 *    never a bare 7, and refuses to chart fewer than three values.
 * 4. NO S/M/L AND NO GENDER. Neither is recorded, and a letter size worked out
 *    from centimetres is one brand's size chart, not a fact about this person.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import {
  NUMERIC_COLUMN, SHARED_COLUMNS, SHARED_COLUMN_LIST, profileColumns,
  readFacts, readNumbers, readText, recordedSql, sharedFieldsOf, toNumber, type MeasurementNumericField, type SharedRow,
} from '../body/measurement-columns.js';
import { recordActivity } from '../activity.js';
import { leftBehind } from '../cast/in-script.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NAME_MAX = 200;
const NOTES_MAX = 2000;
const GROUP_NAME_MAX = 120;
const GROUP_DESCRIPTION_MAX = 500;

/** Below this, a distribution is a list of people, not a shape. */
export const MINIMUM_TO_CHART = 3;

/** camelCase field → its column, one list for both tables (`body/measurement-columns.ts`). */
const COLUMN: Record<MeasurementNumericField, string> = NUMERIC_COLUMN;

/**
 * Every column a copy moves, in one string, for both directions: every number,
 * body type, shoe size, the display unit and 0131's build, sizes and
 * provenance — not `notes`, which on a character is about the costume and on a
 * performer is about the person. The list is `SHARED_COLUMNS`, so a column
 * added to both tables and to that list is copied without an edit here.
 */
const COPIED_COLUMNS = SHARED_COLUMN_LIST;

const UPDATE_COPIED = SHARED_COLUMNS.map((c) => `${c} = excluded.${c}`).join(', ');

/** The shared columns as a SELECT list, the `date` read as text (see characters.ts). */
const readCopied = (prefix: string): string => SHARED_COLUMNS
  .map((c) => (c === 'measured_on' ? `${prefix}measured_on::text as measured_on` : `${prefix}${c}`)).join(', ');

/** numeric arrives from postgres.js as a string, on purpose; converted once, in `sharedFieldsOf`. */
type SizeRow = SharedRow & {
  body_type: string | null;
  shoe_size: string | null;
  preferred_unit: string;
  notes: string | null;
  updated_at: Date | string;
};

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/** Saved sizes on the wire: the same field names the character form uses. */
function toSizes(row: SizeRow): Record<string, unknown> {
  return { ...sharedFieldsOf(row), notes: row.notes, updatedAt: iso(row.updated_at) };
}

/** Trim to null, or `'bad'` when the caller sent something that is not a string. */
function optionalText(body: Record<string, unknown>, key: string): string | null | 'bad' {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'bad';
  const t = v.trim();
  return t === '' ? null : t;
}

function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

function badProject(reply: DeferredReply): DeferredReply {
  return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
}

// ── reads ────────────────────────────────────────────────────────────────────

interface PerformerRow {
  id: string;
  name: string;
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface CastRow {
  performer_id: string;
  character_id: string;
  character_name: string;
  project_id: string;
  project_title: string;
}

interface MembershipRow {
  group_id: string;
  performer_id: string;
}

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

/**
 * The whole directory in four reads: performers, their saved sizes, who they
 * play, and the families. Assembled here by id, never by position.
 */
async function readDirectory(tx: OrgTx) {
  const [people, sizes, cast, groups, members] = await Promise.all([
    tx<PerformerRow[]>`
      select id, name, notes, created_at, updated_at from performers
      order by lower(name) asc, id asc`,
    tx<(SizeRow & { performer_id: string })[]>`
      select performer_id, ${tx.unsafe(readCopied(''))}, notes, updated_at
      from performer_measurements`,
    tx<CastRow[]>`
      select cp.performer_id, c.id as character_id, c.canonical_name as character_name,
             p.id as project_id, p.title as project_title
      from character_performers cp
      join characters c on c.id = cp.character_id
      join projects p on p.id = c.project_id
      order by lower(p.title) asc, lower(c.canonical_name) asc`,
    tx<GroupRow[]>`
      select id, name, description, created_at, updated_at from performer_groups
      order by lower(name) asc, id asc`,
    tx<MembershipRow[]>`select group_id, performer_id from performer_group_members`,
  ]);

  const sizesBy = new Map(sizes.map((s) => [s.performer_id, s]));
  const nameBy = new Map(people.map((p) => [p.id, p.name]));
  const groupNameBy = new Map(groups.map((g) => [g.id, g.name]));

  const performers = people.map((p) => {
    const saved = sizesBy.get(p.id);
    return {
      id: p.id,
      name: p.name,
      notes: p.notes,
      savedSizes: saved === undefined ? null : toSizes(saved),
      groups: members
        .filter((m) => m.performer_id === p.id)
        .map((m) => ({ id: m.group_id, name: groupNameBy.get(m.group_id) ?? '' }))
        .filter((g) => g.name !== '')
        .sort((a, b) => a.name.localeCompare(b.name)),
      castAs: cast
        .filter((c) => c.performer_id === p.id)
        .map((c) => ({
          characterId: c.character_id,
          characterName: c.character_name,
          projectId: c.project_id,
          projectTitle: c.project_title,
        })),
      createdAt: iso(p.created_at),
      updatedAt: iso(p.updated_at),
    };
  });

  const families = groups.map((g) => {
    const ids = members.filter((m) => m.group_id === g.id).map((m) => m.performer_id);
    const memberList = ids
      .map((id) => ({ id, name: nameBy.get(id) ?? '' }))
      .filter((m) => m.name !== '')
      .sort((a, b) => a.name.localeCompare(b.name));
    // The productions this family's members have been cast in, each once.
    const productions = new Map<string, string>();
    for (const c of cast) {
      if (ids.includes(c.performer_id)) productions.set(c.project_id, c.project_title);
    }
    return {
      id: g.id,
      name: g.name,
      description: g.description,
      members: memberList,
      /** Rows somebody created. Never a fabricated figure. */
      memberCount: memberList.length,
      productions: [...productions.entries()]
        .map(([projectId, projectTitle]) => ({ projectId, projectTitle }))
        .sort((a, b) => a.projectTitle.localeCompare(b.projectTitle)),
      createdAt: iso(g.created_at),
      updatedAt: iso(g.updated_at),
    };
  });

  return { performers, families };
}

async function performerExists(tx: OrgTx, id: string): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`select id from performers where id = ${id}::uuid`;
  return rows[0] !== undefined;
}

async function groupExists(tx: OrgTx, id: string): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`select id from performer_groups where id = ${id}::uuid`;
  return rows[0] !== undefined;
}

async function characterInProject(
  tx: OrgTx, characterId: string, projectId: string,
): Promise<{ id: string; canonical_name: string } | null> {
  const rows = await tx<{ id: string; canonical_name: string }[]>`
    select id, canonical_name from characters
    where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

/** Who plays this character, and where its sizes came from. */
async function readCasting(tx: OrgTx, characterId: string) {
  const [link] = await tx<{
    performer_id: string; name: string; sizes_updated_at: Date | string | null;
  }[]>`
    select cp.performer_id, p.name, pm.updated_at as sizes_updated_at
    from character_performers cp
    join performers p on p.id = cp.performer_id
    left join performer_measurements pm on pm.performer_id = cp.performer_id
    where cp.character_id = ${characterId}::uuid`;
  const [copy] = await tx<{
    copied_from_performer_id: string | null; name: string | null;
    copied_at: Date | string | null; updated_at: Date | string;
  }[]>`
    select m.copied_from_performer_id, p.name, m.copied_at, m.updated_at
    from character_measurements m
    left join performers p on p.id = m.copied_from_performer_id
    where m.character_id = ${characterId}::uuid`;

  return {
    performer: link === undefined ? null : {
      id: link.performer_id,
      name: link.name,
      savedSizesUpdatedAt: link.sizes_updated_at === null ? null : iso(link.sizes_updated_at),
    },
    /**
     * Null unless the sizes were copied. `performerName` is null when the
     * performer has since been removed — the copy and its date still happened.
     */
    copiedFrom: copy === undefined || copy.copied_at === null ? null : {
      performerId: copy.copied_from_performer_id,
      performerName: copy.name,
      copiedAt: iso(copy.copied_at),
      /** Somebody changed the sizes after the copy, so they are no longer only the copy. */
      editedSince: new Date(iso(copy.updated_at)).getTime() > new Date(iso(copy.copied_at)).getTime(),
    },
  };
}

// ── analytics ────────────────────────────────────────────────────────────────

/** The fields charted, head to toe. Weight is left out on purpose. */
const CHARTED: readonly { key: MeasurementNumericField; label: string }[] = [
  { key: 'heightCm', label: 'Height' },
  { key: 'chestCm', label: 'Chest' },
  { key: 'waistCm', label: 'Waist' },
  { key: 'hipsCm', label: 'Hips' },
  { key: 'inseamCm', label: 'Inseam' },
];

/** Band width in each unit: 5 cm, or 2 inches. */
const BAND: Record<'cm' | 'in', number> = { cm: 5, in: 2 };

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function median(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 1
    ? sorted[mid]
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  if (value === undefined) throw new Error('impossible: median of an empty list');
  return value;
}

/**
 * Contiguous bands from the lowest value's band to the highest's, empty bands
 * included, so the chart's axis is continuous and a gap reads as a gap.
 *
 * A band is half-open, `from <= v < to`, with `v` the centimetres divided by
 * 2.54 for inches. The Characters tab filters by a band with exactly this
 * predicate (`inBand` in apps/web/lib/sizes.ts), so the count on a band and the
 * characters a click on it shows cannot disagree about a value on a boundary.
 */
export function bandsOf(
  valuesCm: readonly number[], unit: 'cm' | 'in',
): { from: number; to: number; count: number }[] {
  if (valuesCm.length === 0) return [];
  const width = BAND[unit];
  const values = valuesCm.map((v) => (unit === 'in' ? v / 2.54 : v));
  const start = Math.floor(Math.min(...values) / width) * width;
  const end = Math.floor(Math.max(...values) / width) * width;
  const bands: { from: number; to: number; count: number }[] = [];
  for (let from = start; from <= end; from += width) {
    bands.push({ from, to: from + width, count: 0 });
  }
  for (const v of values) {
    const band = bands.find((b) => v >= b.from && v < b.to);
    if (band === undefined) throw new Error(`impossible: ${v} fell outside ${start}..${end + width}`);
    band.count += 1;
  }
  // A band set must account for every value it was given, or it is measuring
  // something else.
  const counted = bands.reduce((n, b) => n + b.count, 0);
  if (counted !== values.length) {
    throw new Error(`impossible: ${counted} values banded out of ${values.length}`);
  }
  return bands;
}

/**
 * The band, or bands, holding the most values — all of them when they tie, so
 * a line reading "most are in 165–170 cm" is only written about a band that
 * really does hold the most. Empty when nothing was banded.
 */
export function busiestOf(
  bands: readonly { from: number; to: number; count: number }[],
): { from: number; to: number; count: number }[] {
  const top = Math.max(0, ...bands.map((b) => b.count));
  if (top === 0) return [];
  return bands.filter((b) => b.count === top);
}

interface AnalyticsPerson {
  id: string;
  name: string;
  sceneCount: number | null;
  sizes: SizeRow | null;
}

function analyticsOf(
  people: readonly AnalyticsPerson[], unit: 'cm' | 'in', label: 'characters' | 'actors',
) {
  const measured = people.filter((p) => p.sizes !== null);
  const fields = CHARTED.map(({ key, label: fieldLabel }) => {
    const cm = measured
      .map((p) => toNumber(p.sizes?.[COLUMN[key]] as string | null | undefined))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const inUnit = cm.map((v) => (unit === 'in' ? v / 2.54 : v));
    const bands = cm.length < MINIMUM_TO_CHART ? null : bandsOf(cm, unit);
    return {
      key,
      label: fieldLabel,
      values: cm.length,
      /** Everybody else in the population, measured or not. */
      missing: people.length - cm.length,
      min: inUnit.length === 0 ? null : round1(Math.min(...inUnit)),
      max: inUnit.length === 0 ? null : round1(Math.max(...inUnit)),
      median: inUnit.length === 0 ? null : round1(median(inUnit)),
      bands,
      busiest: bands === null ? [] : busiestOf(bands),
    };
  });

  // Shoe sizes are free text ("9 US", "42 EU"): counted as entered, never converted.
  const shoes = new Map<string, number>();
  for (const p of measured) {
    const raw = p.sizes?.shoe_size;
    if (raw === null || raw === undefined) continue;
    const value = raw.trim().replace(/\s+/g, ' ').toUpperCase();
    if (value === '') continue;
    shoes.set(value, (shoes.get(value) ?? 0) + 1);
  }
  const shoeValues = [...shoes.values()].reduce((n, c) => n + c, 0);

  return {
    unit,
    population: { label, total: people.length, measured: measured.length },
    unmeasured: people
      .filter((p) => p.sizes === null)
      .map((p) => ({ id: p.id, name: p.name, sceneCount: p.sceneCount })),
    minimumToChart: MINIMUM_TO_CHART,
    fields,
    shoeSizes: {
      values: shoeValues,
      missing: people.length - shoeValues,
      frequencies: [...shoes.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    },
  };
}

// ── routes ───────────────────────────────────────────────────────────────────

export function registerPerformers(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/performers — every actor and every family in this org. */
  app.get('/v1/performers', orgRoute(async ({ tx }) => readDirectory(tx)));

  /** POST /v1/performers — add an actor by name. */
  app.post('/v1/performers', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    if ('createdBy' in body) {
      return reply.code(400).send({
        error: 'attribution is not an input',
        detail: 'A row is attributed to the signed-in user, never to a field.',
      });
    }
    const name = optionalText(body, 'name');
    if (name === 'bad' || name === null) return reply.code(400).send({ error: 'name is required' });
    if (name.length > NAME_MAX) {
      return reply.code(400).send({ error: `name must be ${NAME_MAX} characters or fewer` });
    }
    const notes = optionalText(body, 'notes');
    if (notes === 'bad') return reply.code(400).send({ error: 'notes must be a string' });
    if (notes !== null && notes.length > NOTES_MAX) {
      return reply.code(400).send({ error: `notes must be ${NOTES_MAX} characters or fewer` });
    }

    const [row] = await tx<{ id: string }[]>`
      insert into performers (org_id, name, notes, created_by)
      values (${membership.orgId}::uuid, ${name}, ${notes}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the performer insert returned no row');

    const { performers } = await readDirectory(tx);
    const created = performers.find((p) => p.id === row.id);
    if (created === undefined) throw new Error('impossible: the performer was inserted and is not readable');
    return reply.code(201).send({ performer: created });
  }));

  /** PATCH /v1/performers/:id — rename, or change the notes. */
  app.patch('/v1/performers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
    if (!(await performerExists(tx, id))) return reply.code(404).send({ error: 'actor not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    if ('name' in body) {
      const name = optionalText(body, 'name');
      if (name === 'bad' || name === null) return reply.code(400).send({ error: 'name cannot be cleared' });
      if (name.length > NAME_MAX) {
        return reply.code(400).send({ error: `name must be ${NAME_MAX} characters or fewer` });
      }
      await tx`update performers set name = ${name}, updated_at = now() where id = ${id}::uuid`;
    }
    if ('notes' in body) {
      const notes = optionalText(body, 'notes');
      if (notes === 'bad') return reply.code(400).send({ error: 'notes must be a string' });
      if (notes !== null && notes.length > NOTES_MAX) {
        return reply.code(400).send({ error: `notes must be ${NOTES_MAX} characters or fewer` });
      }
      await tx`update performers set notes = ${notes}, updated_at = now() where id = ${id}::uuid`;
    }

    const { performers } = await readDirectory(tx);
    const updated = performers.find((p) => p.id === id);
    if (updated === undefined) throw new Error('impossible: the performer was updated and is not readable');
    return { performer: updated };
  }));

  /**
   * DELETE /v1/performers/:id — the person, their saved sizes, their family
   * memberships and who they play. Sizes already copied onto a character STAY:
   * they belong to that production now, and the copy keeps its date.
   */
  app.delete('/v1/performers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
    if (!(await performerExists(tx, id))) return reply.code(404).send({ error: 'actor not found' });

    const [counts] = await tx<{ links: number; families: number; copies: number }[]>`
      select
        (select count(*)::int from character_performers where performer_id = ${id}::uuid) as links,
        (select count(*)::int from performer_group_members where performer_id = ${id}::uuid) as families,
        (select count(*)::int from character_measurements
          where copied_from_performer_id = ${id}::uuid) as copies`;
    await tx`delete from performers where id = ${id}::uuid`;
    return {
      removed: {
        castLinks: counts?.links ?? 0,
        familyMemberships: counts?.families ?? 0,
      },
      /** Copied sizes are not removed. Said, so nobody goes looking for them. */
      copiedSizesKept: counts?.copies ?? 0,
    };
  }));

  /** PUT /v1/performers/:id/measurements — the whole saved profile, as a person typed it. */
  app.put('/v1/performers/:id/measurements', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
    if (!(await performerExists(tx, id))) return reply.code(404).send({ error: 'actor not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const numbers = readNumbers(body);
    const facts = readFacts(body);
    const errors = [...(numbers.ok ? [] : numbers.errors), ...(facts.ok ? [] : facts.errors)];
    const notes = readText(body['notes']);
    if (notes !== null && notes.length > NOTES_MAX) {
      errors.push(`notes must be ${NOTES_MAX} characters or fewer`);
    }
    if (!numbers.ok || !facts.ok || errors.length > 0) {
      return reply.code(400).send({ error: 'invalid measurements', detail: errors });
    }
    const preferredUnit = body['preferredUnit'] === 'in' ? 'in' : 'cm';

    /* Built from the shared column list, as the character's writer is, so the
       two tables cannot be written with different columns; an absent 0131
       field keeps its stored value, on insert and on update alike. */
    const written: [string, unknown][] = [
      ...profileColumns(numbers, facts, body, preferredUnit),
      ['notes', notes],
      ['updated_by', membership.userId],
    ];
    const columns = ['performer_id', 'org_id', ...written.map(([c]) => c)];
    const values = [id, membership.orgId, ...written.map(([, v]) => v)];
    await tx.unsafe(
      `insert into performer_measurements (${columns.join(', ')})
       values (${values.map((_, i) => `$${i + 1}`).join(', ')})
       on conflict (performer_id) do update set
         ${written.map(([c]) => `${c} = excluded.${c}`).join(', ')}, updated_at = now()`,
      values as never[],
    );

    const { performers } = await readDirectory(tx);
    const updated = performers.find((p) => p.id === id);
    if (updated === undefined) throw new Error('impossible: saved sizes were written and are not readable');
    // Update 5, Prompt 15e: "saved sizes changed", on the actor, in this transaction.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'measured',
      entityKind: 'performer', entityIdentity: id, summary: `Saved ${updated.name}’s sizes`,
    }, request);
    return { performer: updated };
  }));

  /**
   * POST /v1/performers/:id/measurements/from-character?projectId=
   *
   * Saves a character's measurements as this actor's sizes, column for column.
   * Only from a character the actor is linked to: a size saved onto the wrong
   * person is the mistake this would make easy otherwise.
   */
  app.post('/v1/performers/:id/measurements/from-character', orgRoute(
    async ({ tx, membership, request, reply }) => {
      const id = (request.params as { id: string }).id;
      if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
      const projectId = requireProjectId(request);
      if (projectId === null) return badProject(reply);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const characterId = typeof body['characterId'] === 'string' ? body['characterId'] : '';
      if (!UUID.test(characterId)) return reply.code(400).send({ error: 'characterId must be a uuid' });

      if (!(await performerExists(tx, id))) return reply.code(404).send({ error: 'actor not found' });
      const character = await characterInProject(tx, characterId, projectId);
      if (character === null) return reply.code(404).send({ error: 'character not found' });

      const [link] = await tx<{ performer_id: string }[]>`
        select performer_id from character_performers where character_id = ${characterId}::uuid`;
      if (link?.performer_id !== id) {
        return reply.code(409).send({
          error: 'that actor does not play this character',
          detail: 'Link the actor to the character first, so the sizes are saved onto the right person.',
        });
      }

      const saved = await tx<{ performer_id: string }[]>`
        insert into performer_measurements (performer_id, org_id, ${tx.unsafe(COPIED_COLUMNS)}, updated_by)
        select ${id}::uuid, ${membership.orgId}::uuid, ${tx.unsafe(COPIED_COLUMNS)}, ${membership.userId}::uuid
        from character_measurements where character_id = ${characterId}::uuid
        on conflict (performer_id) do update set
          ${tx.unsafe(UPDATE_COPIED)}, updated_by = excluded.updated_by, updated_at = now()
        returning performer_id`;
      if (saved[0] === undefined) {
        return reply.code(409).send({
          error: 'this character has not been measured',
          detail: `${character.canonical_name} has no measurements to save yet.`,
        });
      }

      const { performers } = await readDirectory(tx);
      const updated = performers.find((p) => p.id === id);
      if (updated === undefined) throw new Error('impossible: saved sizes were written and are not readable');
      return { performer: updated };
    },
  ));

  /** POST /v1/performer-groups — a new family. */
  app.post('/v1/performer-groups', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = optionalText(body, 'name');
    if (name === 'bad' || name === null) return reply.code(400).send({ error: 'name is required' });
    if (name.length > GROUP_NAME_MAX) {
      return reply.code(400).send({ error: `name must be ${GROUP_NAME_MAX} characters or fewer` });
    }
    const description = optionalText(body, 'description');
    if (description === 'bad') return reply.code(400).send({ error: 'description must be a string' });
    if (description !== null && description.length > GROUP_DESCRIPTION_MAX) {
      return reply.code(400).send({
        error: `description must be ${GROUP_DESCRIPTION_MAX} characters or fewer`,
      });
    }

    const [clash] = await tx<{ id: string }[]>`
      select id from performer_groups where lower(btrim(name)) = lower(${name})`;
    if (clash !== undefined) {
      return reply.code(409).send({
        error: 'a family with that name exists',
        detail: 'Two families one letter-case apart are one family to the person choosing. Pick another name.',
      });
    }

    const [row] = await tx<{ id: string }[]>`
      insert into performer_groups (org_id, name, description, created_by)
      values (${membership.orgId}::uuid, ${name}, ${description}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the family insert returned no row');
    const { families } = await readDirectory(tx);
    const created = families.find((f) => f.id === row.id);
    if (created === undefined) throw new Error('impossible: the family was inserted and is not readable');
    return reply.code(201).send({ family: created });
  }));

  /** PATCH /v1/performer-groups/:id — rename, or change the description. */
  app.patch('/v1/performer-groups/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'family id must be a uuid' });
    if (!(await groupExists(tx, id))) return reply.code(404).send({ error: 'family not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;

    if ('name' in body) {
      const name = optionalText(body, 'name');
      if (name === 'bad' || name === null) return reply.code(400).send({ error: 'name cannot be cleared' });
      if (name.length > GROUP_NAME_MAX) {
        return reply.code(400).send({ error: `name must be ${GROUP_NAME_MAX} characters or fewer` });
      }
      const [clash] = await tx<{ id: string }[]>`
        select id from performer_groups
        where lower(btrim(name)) = lower(${name}) and id <> ${id}::uuid`;
      if (clash !== undefined) {
        return reply.code(409).send({ error: 'a family with that name exists' });
      }
      await tx`update performer_groups set name = ${name}, updated_at = now() where id = ${id}::uuid`;
    }
    if ('description' in body) {
      const description = optionalText(body, 'description');
      if (description === 'bad') return reply.code(400).send({ error: 'description must be a string' });
      if (description !== null && description.length > GROUP_DESCRIPTION_MAX) {
        return reply.code(400).send({
          error: `description must be ${GROUP_DESCRIPTION_MAX} characters or fewer`,
        });
      }
      await tx`
        update performer_groups set description = ${description}, updated_at = now()
        where id = ${id}::uuid`;
    }

    const { families } = await readDirectory(tx);
    const updated = families.find((f) => f.id === id);
    if (updated === undefined) throw new Error('impossible: the family was updated and is not readable');
    return { family: updated };
  }));

  /** DELETE /v1/performer-groups/:id — the family only. Its actors and their sizes stay. */
  app.delete('/v1/performer-groups/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'family id must be a uuid' });
    if (!(await groupExists(tx, id))) return reply.code(404).send({ error: 'family not found' });
    await tx`delete from performer_groups where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /** PUT /v1/performer-groups/:id/members/:performerId — add an actor. Idempotent. */
  app.put('/v1/performer-groups/:id/members/:performerId', orgRoute(
    async ({ tx, membership, request, reply }) => {
      const { id, performerId } = request.params as { id: string; performerId: string };
      if (!UUID.test(id) || !UUID.test(performerId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      if (!(await groupExists(tx, id))) return reply.code(404).send({ error: 'family not found' });
      if (!(await performerExists(tx, performerId))) return reply.code(404).send({ error: 'actor not found' });
      await tx`
        insert into performer_group_members (group_id, performer_id, org_id, added_by)
        values (${id}::uuid, ${performerId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
        on conflict (group_id, performer_id) do nothing`;
      const { families } = await readDirectory(tx);
      const family = families.find((f) => f.id === id);
      if (family === undefined) throw new Error('impossible: the family vanished mid-request');
      return { family };
    },
  ));

  /** DELETE /v1/performer-groups/:id/members/:performerId — take an actor out. */
  app.delete('/v1/performer-groups/:id/members/:performerId', orgRoute(async ({ tx, request, reply }) => {
    const { id, performerId } = request.params as { id: string; performerId: string };
    if (!UUID.test(id) || !UUID.test(performerId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
    if (!(await groupExists(tx, id))) return reply.code(404).send({ error: 'family not found' });
    await tx`
      delete from performer_group_members
      where group_id = ${id}::uuid and performer_id = ${performerId}::uuid`;
    const { families } = await readDirectory(tx);
    const family = families.find((f) => f.id === id);
    if (family === undefined) throw new Error('impossible: the family vanished mid-request');
    return { family };
  }));

  /** GET /v1/characters/:id/performer?projectId= — who plays this character, and where its sizes came from. */
  app.get('/v1/characters/:id/performer', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return badProject(reply);
    if ((await characterInProject(tx, characterId, projectId)) === null) {
      return reply.code(404).send({ error: 'character not found' });
    }
    return { characterId, ...(await readCasting(tx, characterId)) };
  }));

  /** PUT /v1/characters/:id/performer?projectId= — cast an actor. Replaces any earlier choice. */
  app.put('/v1/characters/:id/performer', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return badProject(reply);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const performerId = typeof body['performerId'] === 'string' ? body['performerId'] : '';
    if (!UUID.test(performerId)) return reply.code(400).send({ error: 'performerId must be a uuid' });

    if ((await characterInProject(tx, characterId, projectId)) === null) {
      return reply.code(404).send({ error: 'character not found' });
    }
    // Under RLS: another org's actor does not exist to this caller.
    if (!(await performerExists(tx, performerId))) return reply.code(404).send({ error: 'actor not found' });

    await tx`
      insert into character_performers (character_id, performer_id, org_id, linked_by)
      values (${characterId}::uuid, ${performerId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
      on conflict (character_id) do update set
        performer_id = excluded.performer_id, linked_by = excluded.linked_by, linked_at = now()`;
    // Update 5, Prompt 15e: "actor linked", on the character, in this transaction.
    const [names] = await tx<{ actor: string; character: string }[]>`
      select (select name from performers where id = ${performerId}::uuid) as actor,
             (select canonical_name from characters where id = ${characterId}::uuid) as character`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'updated',
      entityKind: 'character', entityIdentity: characterId,
      summary: `Cast ${names?.actor ?? 'an actor'} as ${names?.character ?? 'a character'}`,
    }, request);
    return { characterId, ...(await readCasting(tx, characterId)) };
  }));

  /** DELETE /v1/characters/:id/performer?projectId= — nobody is cast. Sizes stay. */
  app.delete('/v1/characters/:id/performer', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return badProject(reply);
    if ((await characterInProject(tx, characterId, projectId)) === null) {
      return reply.code(404).send({ error: 'character not found' });
    }
    await tx`delete from character_performers where character_id = ${characterId}::uuid`;
    return { characterId, ...(await readCasting(tx, characterId)) };
  }));

  /**
   * POST /v1/characters/:id/measurements/copy-from-performer?projectId=
   *
   * Copies the cast actor's saved sizes onto the character, column for column,
   * and records which actor and when. The character's own notes are left alone.
   */
  app.post('/v1/characters/:id/measurements/copy-from-performer', orgRoute(
    async ({ tx, membership, request, reply }) => {
      const characterId = (request.params as { id: string }).id;
      if (!UUID.test(characterId)) return reply.code(400).send({ error: 'character id must be a uuid' });
      const projectId = requireProjectId(request);
      if (projectId === null) return badProject(reply);
      if ((await characterInProject(tx, characterId, projectId)) === null) {
        return reply.code(404).send({ error: 'character not found' });
      }

      const [link] = await tx<{ performer_id: string }[]>`
        select performer_id from character_performers where character_id = ${characterId}::uuid`;
      if (link === undefined) {
        return reply.code(409).send({
          error: 'no actor is cast',
          detail: 'Choose who plays this character first; their saved sizes are what gets copied.',
        });
      }

      const copied = await tx<{ character_id: string }[]>`
        insert into character_measurements (
          org_id, project_id, character_id, ${tx.unsafe(COPIED_COLUMNS)},
          copied_from_performer_id, copied_at, updated_by
        )
        select ${membership.orgId}::uuid, ${projectId}::uuid, ${characterId}::uuid,
               ${tx.unsafe(COPIED_COLUMNS)}, performer_id, now(), ${membership.userId}::uuid
        from performer_measurements where performer_id = ${link.performer_id}::uuid
        on conflict (character_id) do update set
          ${tx.unsafe(UPDATE_COPIED)},
          copied_from_performer_id = excluded.copied_from_performer_id,
          copied_at = excluded.copied_at, updated_by = excluded.updated_by, updated_at = now()
        returning character_id`;
      if (copied[0] === undefined) {
        return reply.code(409).send({
          error: 'this actor has no saved sizes',
          detail: 'Save their sizes on the Families tab, or measure the character directly.',
        });
      }
      return { characterId, ...(await readCasting(tx, characterId)) };
    },
  ));

  /**
   * GET /v1/projects/:id/measurement-analytics?scope=production|saved&unit=cm|in
   *
   * `production`: this production's characters, less a name only an earlier
   * reading printed (LEFT BEHIND, cast/in-script.ts), so this total is the
   * Characters tab's. `saved`: every actor with saved sizes in the org.
   * The counting happens here; a page only draws it.
   */
  app.get('/v1/projects/:id/measurement-analytics', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const query = request.query as { scope?: string; unit?: string };
    const scope = query.scope === 'saved' ? 'saved' : 'production';
    const unit = query.unit === 'in' ? 'in' : 'cm';

    const [project] = await tx<{ id: string; title: string }[]>`
      select id, title from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });

    if (scope === 'production') {
      const rows = await tx<(SizeRow & {
        id: string; canonical_name: string; scene_count: number; measured: boolean;
      })[]>`
        select c.id, c.canonical_name, c.scene_count, (${tx.unsafe(recordedSql('m'))}) as measured,
               ${tx.unsafe(readCopied('m.'))},
               m.notes, m.updated_at
        from characters c
        left join character_measurements m on m.character_id = c.id
        where c.project_id = ${projectId}::uuid and not ${leftBehind(tx)}
        order by c.scene_count desc, c.canonical_name asc`;
      const people: AnalyticsPerson[] = rows.map((r) => ({
        id: r.id, name: r.canonical_name, sceneCount: r.scene_count, sizes: r.measured ? r : null,
      }));
      return { scope, projectTitle: project.title, ...analyticsOf(people, unit, 'characters') };
    }

    const rows = await tx<(SizeRow & { id: string; name: string; measured: boolean })[]>`
      select p.id, p.name, (m.performer_id is not null) as measured,
             ${tx.unsafe(readCopied('m.'))},
             m.notes, m.updated_at
      from performers p
      left join performer_measurements m on m.performer_id = p.id
      order by lower(p.name) asc, p.id asc`;
    const people: AnalyticsPerson[] = rows.map((r) => ({
      id: r.id, name: r.name, sceneCount: null, sizes: r.measured ? r : null,
    }));
    return { scope, projectTitle: project.title, ...analyticsOf(people, unit, 'actors') };
  }));
}
