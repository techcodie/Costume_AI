/**
 * WHAT CHANGED, AND WHO CHANGED IT (Update 5, Prompt 15e; D55).
 *
 *   recordActivity(tx, entry, request?)   — inside the transaction of the change
 *   GET /v1/projects/:id/activity?person=&kind=&before=   — one production's feed
 *   GET /v1/activity-log?person=&kind=&before=            — the organisation's feed
 *
 * The pack names the organisation's feed `GET /v1/activity`; that address is
 * already Designer Home's derived feed (routes/designer-home.ts), with another
 * shape and other readers, so this log is `/v1/activity-log` and the existing
 * route is unchanged.
 *
 * ── IN THE SAME TRANSACTION, OR NOT AT ALL ──
 *
 * `recordActivity` takes the handler's own `tx`, so the change and its record
 * land together or neither does. A log that can disagree with the data is
 * worse than none. It is called from the routes Appendix H lists under
 * "Activity" — not from every write.
 *
 * ── LIVE, AFTER THE COMMIT ──
 *
 * The feed updates over the live events stream (Prompt 2c). The event is sent
 * from `onResponse`, which runs after the reply — and orgRoute replies only
 * after the transaction has committed — so a page that reads on the event can
 * never read before the row exists. A request that recorded nothing, or
 * failed, sends nothing.
 *
 * ── PAGED BY (created_at, id) ──
 *
 * `before` is the cursor `<created_at ISO>|<id>` of the last row read; rows are
 * newest first, by that pair, never by an offset that shifts as rows arrive.
 *
 * ── A REMOVED RECORD KEEPS ITS ROW ──
 *
 * Each row says whether its record still exists (one read per kind on the
 * page, by identity), so the feed shows "<Noun> removed" in place of a link
 * and keeps the summary as it was written.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from './app.js';
import type { EventBus } from './events.js';
import type { OrgTx } from './org-context.js';
import { ENTITY_SOURCES, UUID, isEntityKey, refColumns, type EntityKey } from './entities.js';

export const VERBS = ['created', 'updated', 'deleted', 'approved', 'sent', 'measured', 'uploaded', 'commented'] as const;
export type Verb = (typeof VERBS)[number];

export interface ActivityEntry {
  orgId: string;
  projectId: string | null;
  actorUserId: string;
  verb: Verb;
  entityKind: EntityKey;
  entityIdentity: string;
  /** Written at the time; trimmed to the column's 200 characters. */
  summary: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set when a handler recorded activity: the organisation to tell, once the reply is out. */
    activityOrg?: string;
  }
}

/** Record one change, in the transaction that made it. */
export async function recordActivity(tx: OrgTx, entry: ActivityEntry, request?: FastifyRequest): Promise<void> {
  const summary = entry.summary.replace(/\s+/g, ' ').trim();
  const clipped = summary.length > 200 ? `${summary.slice(0, 199)}…` : summary;
  await tx`
    insert into activity_events (org_id, project_id, actor_user_id, verb, entity_kind, entity_identity, summary)
    values (${entry.orgId}::uuid, ${entry.projectId}, ${entry.actorUserId}::uuid, ${entry.verb}, ${entry.entityKind},
      ${entry.entityIdentity}, ${clipped === '' ? 'A change' : clipped})`;
  if (request !== undefined) request.activityOrg = entry.orgId;
}

export interface Row {
  id: string; project_id: string | null; actor_user_id: string; actor_name: string | null; verb: string;
  entity_kind: string; entity_identity: string; summary: string; created_at: Date;
}

export const PAGE = 50;

function cursorOf(row: Row): string { return `${row.created_at.toISOString()}|${row.id}`; }

function parseCursor(raw: unknown): { at: string; id: string } | null {
  if (typeof raw !== 'string') return null;
  const [at, id] = raw.split('|');
  if (at === undefined || id === undefined || !UUID.test(id) || Number.isNaN(Date.parse(at))) return null;
  return { at, id };
}

/** Which of these records still exist, with their names today and the parent their links need: one read per kind. */
export async function existing(tx: OrgTx, rows: Row[]): Promise<Map<string, { label: string; parent: string | null }>> {
  const out = new Map<string, { label: string; parent: string | null }>();
  const byKind = new Map<string, string[]>();
  for (const r of rows) {
    if (!isEntityKey(r.entity_kind) || r.entity_kind === 'scene' || !UUID.test(r.entity_identity)) continue;
    byKind.set(r.entity_kind, [...(byKind.get(r.entity_kind) ?? []), r.entity_identity]);
  }
  for (const [kind, ids] of byKind) {
    const source = ENTITY_SOURCES[kind as Exclude<EntityKey, 'scene'>];
    const found = await tx.unsafe<{ id: string; label: string; parent: string | null }[]>(
      `select ${refColumns(source)} from ${source.from} where t.id = any($1::uuid[])`, [ids]);
    for (const f of found) out.set(`${kind}:${f.id}`, { label: f.label, parent: f.parent });
  }
  return out;
}

async function readFeed(tx: OrgTx, query: Record<string, unknown>, projectId: string | null) {
  const person = typeof query['person'] === 'string' && UUID.test(query['person']) ? query['person'] : null;
  const kind = typeof query['kind'] === 'string' && isEntityKey(query['kind']) ? query['kind'] : null;
  const before = parseCursor(query['before']);
  const rows = await tx<Row[]>`
    select a.id, a.project_id, a.actor_user_id, coalesce(u.display_name, u.email) as actor_name, a.verb,
      a.entity_kind, a.entity_identity, a.summary, a.created_at
    from activity_events a left join users u on u.id = a.actor_user_id
    where (${projectId}::uuid is null or a.project_id = ${projectId}::uuid)
      and (${person}::uuid is null or a.actor_user_id = ${person}::uuid)
      and (${kind}::text is null or a.entity_kind = ${kind})
      and (${before?.at ?? null}::timestamptz is null
        or (a.created_at, a.id) < (${before?.at ?? null}::timestamptz, ${before?.id ?? null}::uuid))
    order by a.created_at desc, a.id desc
    limit ${PAGE + 1}`;
  const page = rows.slice(0, PAGE);
  const alive = await existing(tx, page);
  // The people who appear in this scope, for the person filter — read, never typed.
  const people = await tx<{ id: string; name: string }[]>`
    select distinct a.actor_user_id::text as id, coalesce(u.display_name, u.email) as name
    from activity_events a left join users u on u.id = a.actor_user_id
    where (${projectId}::uuid is null or a.project_id = ${projectId}::uuid)
    order by name`;
  return {
    events: page.map((r) => {
      const now = alive.get(`${r.entity_kind}:${r.entity_identity}`);
      return {
        id: r.id, projectId: r.project_id, actor: { id: r.actor_user_id, name: r.actor_name }, verb: r.verb,
        kind: r.entity_kind, identity: r.entity_identity, summary: r.summary, at: r.created_at.toISOString(),
        removed: r.entity_kind !== 'scene' && now === undefined,
        label: now?.label ?? null, parent: now?.parent ?? null,
      };
    }),
    next: rows.length > PAGE && page.length > 0 ? cursorOf(page[page.length - 1] as Row) : null,
    people,
  };
}

export function registerActivity(app: FastifyInstance, orgRoute: OrgRouteWrapper, events: EventBus | null): void {
  app.get('/v1/projects/:id/activity', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'not found' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'not found' });
    return reply.send(await readFeed(tx, request.query as Record<string, unknown>, id));
  }));

  app.get('/v1/activity-log', orgRoute(async ({ tx, request, reply }) => {
    return reply.send(await readFeed(tx, request.query as Record<string, unknown>, null));
  }));

  // After the reply, which orgRoute sends only once the transaction committed.
  app.addHook('onResponse', async (request, reply) => {
    const org = request.activityOrg;
    if (org === undefined || events === null || reply.statusCode >= 400) return;
    await events.publish({ org }, 'activity', {}).catch(() => { /* live is a convenience; the feed polls */ });
  });
}
