/**
 * DATA HEALTH (Update 5, Prompt 15i): what in this studio's records points at
 * something that is no longer there. Prompt 16 shows the results.
 *
 *   GET /v1/org/data-health   → { checks: [{ key, state, count?, items?, why? }] }   owners and admins
 *
 * Each check is one query, run in its own savepoint, so one that fails says
 * so and the rest still answer — a failed check never reads as "healthy".
 *
 *   scene-keys-unresolved        costumes and specifications whose scene key is
 *                                marked `u:` (it named a scene that no longer exists)
 *   request-character-removed    snapshots sent to a workshop whose character was
 *                                removed (kept, with the name as sent — 14f)
 *   costume-character-missing    costumes whose character no longer exists
 *                                (the foreign key cascades, so this reads zero
 *                                unless a row was written around it)
 *   specification-character-removed  reported as not checked: the foreign key
 *                                empties the link (SET NULL), and an emptied link
 *                                reads the same as one never set — nothing records
 *                                that it once named somebody
 *   file-rows-without-files /    a storage walk, not a query — reported as not
 *   files-without-rows           checked here, with why, rather than as zero
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';

export interface HealthItem { kind: string; id: string; label: string; parent: string | null }
export type HealthCheck =
  | { key: string; state: 'ok'; count: number; items: HealthItem[] }
  | { key: string; state: 'failed' }
  | { key: string; state: 'not-checked'; why: string };

const LIMIT = 20;

type Row = HealthItem & { total: number };

const CHECKS: readonly { key: string; run: (tx: OrgTx) => Promise<Row[]> }[] = [
  {
    key: 'scene-keys-unresolved',
    run: (tx) => tx<Row[]>`
      with marked as (
        select 'costume' as kind, co.id::text as id, co.name || ' (' || co.scene_key || ')' as label, co.character_id::text as parent, co.updated_at as at
          from costumes co where co.scene_key like 'u:%'
        union all
        select 'specification', m.id::text, m.name || ' (' || m.scene_key || ')', null::text, m.updated_at
          from measurement_specifications m where m.scene_key like 'u:%')
      select kind, id, label, parent, count(*) over ()::int as total from marked order by at desc, id desc limit ${LIMIT}`,
  },
  {
    key: 'request-character-removed',
    run: (tx) => tx<Row[]>`
      select 'tailor-request' as kind, s.request_id::text as id, s.character_name || ' — removed after it was sent' as label,
        null::text as parent, count(*) over ()::int as total
      from tailor_request_measurements s where s.character_id is null
      order by s.captured_at desc, s.id desc limit ${LIMIT}`,
  },
  {
    key: 'costume-character-missing',
    run: (tx) => tx<Row[]>`
      select 'costume' as kind, co.id::text as id, co.name as label, co.character_id::text as parent, count(*) over ()::int as total
      from costumes co where not exists (select 1 from characters c where c.id = co.character_id)
      order by co.updated_at desc, co.id desc limit ${LIMIT}`,
  },
];

export function registerDataHealth(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/org/data-health', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role !== 'owner' && membership.role !== 'admin') {
      return reply.code(403).send({ error: 'Data health is for the studio’s owners and admins.' });
    }
    const checks: HealthCheck[] = [];
    for (const check of CHECKS) {
      try {
        const rows = await tx.savepoint((sp) => check.run(sp as unknown as OrgTx));
        checks.push({
          key: check.key, state: 'ok', count: rows[0]?.total ?? 0,
          items: rows.map(({ total: _t, ...item }) => item),
        });
      } catch (error) {
        checks.push({ key: check.key, state: 'failed' });
        request.log.warn({ check: check.key, error: error instanceof Error ? error.message : String(error) }, 'data-health check failed');
      }
    }
    checks.push({
      key: 'specification-character-removed', state: 'not-checked',
      why: 'Removing a character empties its specifications’ link, and an emptied link reads the same as one never set.',
    });
    const walk = 'Comparing stored files with their rows needs a walk of object storage, which no single query can make.';
    checks.push({ key: 'file-rows-without-files', state: 'not-checked', why: walk });
    checks.push({ key: 'files-without-rows', state: 'not-checked', why: walk });
    return reply.send({ checks });
  }));
}
