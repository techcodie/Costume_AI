/**
 * PLAN A COLLECTION FOR A MOVIE (0160) — the teacher's 4 December 2026 page,
 * My Space ▸ "Plan a collection for movie": looks, characters, cost and
 * progress for one film, in one place.
 *
 *   GET    /v1/projects/:id/collection-plan    the plan, its looks in order, the production's characters, the totals
 *   PUT    /v1/projects/:id/collection-plan    {budgetMinor?, shootStarts?, notes?}: any of them; null clears one
 *   POST   /v1/projects/:id/collection-looks   {characterId?, scene?, description?, garments?, costMinor?, status?}: a new look, last
 *   PATCH  /v1/collection-looks/:id            the same fields, any of them
 *   DELETE /v1/collection-looks/:id
 *
 * His page kept all of this in the browser and worked its sums there. Here the
 * looks are rows and the TOTALS ARE WORKED OUT HERE, from the rows, on every
 * read, so the page cannot show a sum the database does not hold.
 *
 *   - money is paise, a whole number; NULL budget is "not set", never ₹0, and
 *     "left" is null until a budget is set;
 *   - a look's character is one of this production's characters (refused
 *     with a sentence otherwise; the composite foreign key refuses it too),
 *     or none, which is the ensemble;
 *   - a look's scene is the team's own words, never a number this app made.
 *
 * The studio team writes; a viewer reads (403). A production that is archived
 * is read-only (0133's trigger; app.ts answers 409).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** NUL cannot be stored at all, and the other control characters are not anything a person typed. */
const RE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const MONEY_MAX = 1_000_000_000_000_000;
export const LOOK_STATUSES = ['idea', 'sketched', 'sourcing', 'in_stitching', 'fitted', 'ready'] as const;
type LookStatus = (typeof LOOK_STATUSES)[number];
const PLAN_FIELDS = ['budgetMinor', 'shootStarts', 'notes'];
const LOOK_FIELDS = ['characterId', 'scene', 'description', 'garments', 'costMinor', 'status'];
const READ_ONLY = 'Only the studio’s team plans a collection.';

const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';

class Refused extends Error {}

export interface CollectionLook {
  id: string; characterId: string | null; characterName: string | null; scene: string | null; description: string | null;
  garments: number; costMinor: number; status: LookStatus; position: number;
}
export interface CollectionTotals {
  looks: number; characters: number; ensemble: number; garments: number; plannedMinor: number;
  budgetMinor: number | null; leftMinor: number | null; ready: number;
}

/** The sums the page shows, from the looks and the plan's budget alone. Pure, so it is tested on its own. */
export function collectionTotals(looks: readonly Pick<CollectionLook, 'characterId' | 'garments' | 'costMinor' | 'status'>[], budgetMinor: number | null): CollectionTotals {
  const plannedMinor = looks.reduce((a, l) => a + l.costMinor, 0);
  return {
    looks: looks.length,
    characters: new Set(looks.map((l) => l.characterId).filter((c): c is string => c !== null)).size,
    ensemble: looks.filter((l) => l.characterId === null).length,
    garments: looks.reduce((a, l) => a + l.garments, 0),
    plannedMinor,
    budgetMinor,
    leftMinor: budgetMinor === null ? null : budgetMinor - plannedMinor,
    ready: looks.filter((l) => l.status === 'ready').length,
  };
}

/* ── reading a field ──────────────────────────────────────────────────── */

function words(v: unknown, field: string, max: number): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') throw new Refused(`${field} must be text`);
  const t = v.trim();
  if (t === '') return null;
  if (RE_CONTROL.test(t)) throw new Refused(`${field} has a character that is not text`);
  if (t.length > max) throw new Refused(`${field} is at most ${max} characters`);
  return t;
}
function whole(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Refused(`${field} must be a whole number`);
  if (v < min || v > max) throw new Refused(`${field} must be between ${min} and ${max}`);
  return v;
}
function unknownField(body: Record<string, unknown>, allowed: readonly string[]): void {
  const extra = Object.keys(body).filter((k) => !allowed.includes(k));
  if (extra.length > 0) throw new Refused(`unknown field${extra.length === 1 ? '' : 's'}: ${extra.join(', ')}; send ${allowed.join(', ')}`);
}
function objectBody(raw: unknown): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Refused('send a JSON object');
  return raw as Record<string, unknown>;
}
function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/* ── rows ─────────────────────────────────────────────────────────────── */

async function projectExists(tx: OrgTx, id: string): Promise<boolean> {
  const [p] = await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid`;
  return p !== undefined;
}
async function characterOf(tx: OrgTx, projectId: string, characterId: string): Promise<boolean> {
  const [c] = await tx<{ id: string }[]>`select id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
  return c !== undefined;
}
interface LookRow {
  id: string; character_id: string | null; character_name: string | null; scene: string | null; description: string | null;
  garments: number; cost_minor: string | number; status: LookStatus; position: number;
}
const toLook = (r: LookRow): CollectionLook => ({
  id: r.id, characterId: r.character_id, characterName: r.character_name, scene: r.scene, description: r.description,
  garments: r.garments, costMinor: Number(r.cost_minor), status: r.status, position: r.position,
});
async function readLooks(tx: OrgTx, projectId: string): Promise<CollectionLook[]> {
  const rows = await tx<LookRow[]>`
    select l.id, l.character_id, c.canonical_name as character_name, l.scene, l.description, l.garments, l.cost_minor, l.status, l.position
    from collection_looks l left join characters c on c.id = l.character_id
    where l.project_id = ${projectId}::uuid
    order by l.position, l.created_at, l.id`;
  return rows.map(toLook);
}
async function readLook(tx: OrgTx, id: string): Promise<(CollectionLook & { projectId: string }) | null> {
  const [r] = await tx<(LookRow & { project_id: string })[]>`
    select l.id, l.project_id, l.character_id, c.canonical_name as character_name, l.scene, l.description, l.garments, l.cost_minor, l.status, l.position
    from collection_looks l left join characters c on c.id = l.character_id
    where l.id = ${id}::uuid`;
  return r === undefined ? null : { ...toLook(r), projectId: r.project_id };
}

/** One look's fields from a request body; `partial` for a PATCH, where an absent field is left alone. */
async function lookFields(tx: OrgTx, projectId: string, body: Record<string, unknown>): Promise<Partial<{
  character_id: string | null; scene: string | null; description: string | null; garments: number; cost_minor: number; status: LookStatus;
}>> {
  unknownField(body, LOOK_FIELDS);
  const out: Partial<{ character_id: string | null; scene: string | null; description: string | null; garments: number; cost_minor: number; status: LookStatus }> = {};
  if ('characterId' in body) {
    const c = body['characterId'];
    if (c === null) out.character_id = null;
    else if (typeof c !== 'string' || !UUID.test(c)) throw new Refused('characterId must be a character’s id, or null for the ensemble');
    else if (!(await characterOf(tx, projectId, c))) throw new Refused('that character is not in this production');
    else out.character_id = c;
  }
  if ('scene' in body) out.scene = words(body['scene'], 'scene', 60);
  if ('description' in body) out.description = words(body['description'], 'description', 300);
  if ('garments' in body) out.garments = whole(body['garments'], 'garments', 0, 500);
  if ('costMinor' in body) out.cost_minor = whole(body['costMinor'], 'costMinor', 0, MONEY_MAX);
  if ('status' in body) {
    const s = body['status'];
    if (typeof s !== 'string' || !(LOOK_STATUSES as readonly string[]).includes(s)) throw new Refused(`status must be one of ${LOOK_STATUSES.join(', ')}`);
    out.status = s as LookStatus;
  }
  return out;
}

export function registerCollectionPlans(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  async function answer(tx: OrgTx, projectId: string) {
    const [plan] = await tx<{ budget_minor: string | number | null; shoot_starts: string | null; notes: string | null; updated_at: Date }[]>`
      select budget_minor, to_char(shoot_starts, 'YYYY-MM-DD') as shoot_starts, notes, updated_at from collection_plans where project_id = ${projectId}::uuid`;
    const budgetMinor = plan?.budget_minor === null || plan?.budget_minor === undefined ? null : Number(plan.budget_minor);
    const looks = await readLooks(tx, projectId);
    const characters = await tx<{ id: string; name: string }[]>`
      select id, canonical_name as name from characters where project_id = ${projectId}::uuid
      order by scene_count desc, canonical_name, id`;
    return {
      plan: { budgetMinor, shootStarts: plan?.shoot_starts ?? null, notes: plan?.notes ?? null, updatedAt: plan?.updated_at.toISOString() ?? null },
      looks, characters, totals: collectionTotals(looks, budgetMinor), statuses: LOOK_STATUSES,
    };
  }

  app.get('/v1/projects/:id/collection-plan', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'production id must be a uuid' });
    if (!(await projectExists(tx, id))) return reply.code(404).send({ error: 'production not found' });
    return answer(tx, id);
  }));

  app.put('/v1/projects/:id/collection-plan', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'production id must be a uuid' });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    if (!(await projectExists(tx, id))) return reply.code(404).send({ error: 'production not found' });
    try {
      const b = objectBody(request.body);
      unknownField(b, PLAN_FIELDS);
      if (Object.keys(b).length === 0) throw new Refused(`send at least one of ${PLAN_FIELDS.join(', ')}`);
      const set: { budget_minor?: number | null; shoot_starts?: string | null; notes?: string | null } = {};
      if ('budgetMinor' in b) set.budget_minor = b['budgetMinor'] === null ? null : whole(b['budgetMinor'], 'budgetMinor', 0, MONEY_MAX);
      if ('shootStarts' in b) {
        const s = b['shootStarts'];
        if (s === null || s === '') set.shoot_starts = null;
        else if (typeof s !== 'string' || !DATE.test(s) || !isRealDate(s)) throw new Refused('shootStarts must be a date, YYYY-MM-DD');
        else set.shoot_starts = s;
      }
      if ('notes' in b) set.notes = words(b['notes'], 'notes', 4000);
      await tx`
        insert into collection_plans (project_id, org_id, budget_minor, shoot_starts, notes, updated_by)
        values (${id}::uuid, ${membership.orgId}::uuid, ${set.budget_minor ?? null}, ${set.shoot_starts ?? null}, ${set.notes ?? null}, ${membership.userId}::uuid)
        on conflict (project_id) do update set
          budget_minor = ${'budget_minor' in set ? tx`excluded.budget_minor` : tx`collection_plans.budget_minor`},
          shoot_starts = ${'shoot_starts' in set ? tx`excluded.shoot_starts` : tx`collection_plans.shoot_starts`},
          notes = ${'notes' in set ? tx`excluded.notes` : tx`collection_plans.notes`},
          updated_by = excluded.updated_by, updated_at = now()`;
      return answer(tx, id);
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
  }));

  app.post('/v1/projects/:id/collection-looks', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'production id must be a uuid' });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    if (!(await projectExists(tx, id))) return reply.code(404).send({ error: 'production not found' });
    try {
      const f = await lookFields(tx, id, objectBody(request.body ?? {}));
      const [row] = await tx<{ id: string }[]>`
        insert into collection_looks (org_id, project_id, character_id, scene, description, garments, cost_minor, status, position, created_by)
        values (${membership.orgId}::uuid, ${id}::uuid, ${f.character_id ?? null}, ${f.scene ?? null}, ${f.description ?? null},
                ${f.garments ?? 1}, ${f.cost_minor ?? 0}, ${f.status ?? 'idea'},
                (select coalesce(max(position) + 1, 0) from collection_looks where project_id = ${id}::uuid), ${membership.userId}::uuid)
        returning id`;
      const look = row === undefined ? null : await readLook(tx, row.id);
      return reply.code(201).send({ look, totals: (await answer(tx, id)).totals });
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
  }));

  app.patch('/v1/collection-looks/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'look id must be a uuid' });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const before = await readLook(tx, id);
    if (before === null) return reply.code(404).send({ error: 'look not found' });
    try {
      const b = objectBody(request.body);
      if (Object.keys(b).length === 0) throw new Refused(`send at least one of ${LOOK_FIELDS.join(', ')}`);
      const f = await lookFields(tx, before.projectId, b);
      /*
       * ONLY THE COLUMNS SENT. The page saves each field as it is left, so two saves of one look can be in
       * flight at once; writing every column from a copy read first would let the second put back what the
       * first had just changed. Setting only what was sent leaves the other save's field alone.
       */
      const columns = Object.keys(f) as (keyof typeof f)[];
      await tx`update collection_looks set ${tx(f, ...columns)}, updated_at = now() where id = ${id}::uuid`;
      return { look: await readLook(tx, id), totals: (await answer(tx, before.projectId)).totals };
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
  }));

  app.delete('/v1/collection-looks/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'look id must be a uuid' });
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const before = await readLook(tx, id);
    if (before === null) return reply.code(404).send({ error: 'look not found' });
    await tx`delete from collection_looks where id = ${id}::uuid`;
    return { deleted: id, totals: (await answer(tx, before.projectId)).totals };
  }));
}
