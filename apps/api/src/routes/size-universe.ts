/**
 * SIZE UNIVERSE'S READ — Update 5, Prompt 13f (D21, "Your cast's sizes").
 *
 *   GET /v1/size-universe/cast[?production=<id>]
 *        → {productions: [{id, title}], characters: [{id, name, projectId, measured, sizes…}]}
 *
 * Every character in every production — or in the one asked for — with the
 * sizes recorded on their measurements, so the page can link each to its
 * character. A character with nothing recorded is `measured: false` — no row, or
 * a row holding only the body chosen for them (recordedSql) — which
 * the page says as "Not measured yet"; a recorded size is never filled in from
 * anything else. Unpaged: the page filters by production, and a list that
 * stopped at a page would make a cast look smaller than it is.
 *
 * The filter is `production`, NOT `projectId`: the web's catch-all proxy adds
 * the session's `projectId` to every request it forwards (lib/forward.ts), so
 * a route reading `projectId` as a filter answers only the production the
 * session is on — which is how the first version of this lost every other
 * production's cast on the page while its own tests, calling the API
 * directly, passed.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { recordedSql } from '../body/measurement-columns.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: string | null): number | null => (v === null ? null : Number(v));

export function registerSizeUniverse(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/size-universe/cast', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { production?: unknown };
    const only = typeof q.production === 'string' && q.production !== '' ? q.production : null;
    if (only !== null && !UUID.test(only)) return reply.code(404).send({ error: 'production not found' });
    const productions = await tx<{ id: string; title: string }[]>`select id, title from projects where archived_at is null order by created_at asc, id asc`;
    if (only !== null && !productions.some((p) => p.id === only)) return reply.code(404).send({ error: 'production not found' });
    const rows = await tx<{
      id: string; name: string; project_id: string; measured: boolean;
      height_cm: string | null; chest_cm: string | null; waist_cm: string | null; hips_cm: string | null;
      shoe_size: string | null; body_type: string | null; preferred_unit: string | null; updated_at: Date | null;
    }[]>`
      select c.id, c.canonical_name as name, c.project_id, (${tx.unsafe(recordedSql('m'))}) as measured,
             m.height_cm::text, m.chest_cm::text, m.waist_cm::text, m.hips_cm::text,
             m.shoe_size, m.body_type, m.preferred_unit, m.updated_at
      from characters c
      join projects p on p.id = c.project_id
      left join character_measurements m on m.character_id = c.id
      where (${only}::uuid is null or c.project_id = ${only}::uuid)
      order by p.created_at asc, p.id asc, c.scene_count desc, c.canonical_name asc, c.id asc`;
    return {
      productions,
      characters: rows.map((r) => ({
        id: r.id,
        name: r.name,
        projectId: r.project_id,
        measured: r.measured,
        heightCm: num(r.height_cm),
        chestCm: num(r.chest_cm),
        waistCm: num(r.waist_cm),
        hipsCm: num(r.hips_cm),
        shoeSize: r.shoe_size,
        bodyType: r.body_type,
        preferredUnit: r.preferred_unit,
        measuredAt: r.updated_at === null ? null : new Date(r.updated_at).toISOString(),
      })),
    };
  }));
}
