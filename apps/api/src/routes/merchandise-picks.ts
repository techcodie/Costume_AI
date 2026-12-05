/**
 * "MY SELECTED MOVIE MERCHANDISE" (0162) — the teacher's 4 December Movie
 * Merchandise tabs: a person's picks from the studio's merchandise designs.
 *
 *   GET    /v1/merchandise/picks               my picks, newest first: { picks: [{ designId, createdAt }] }
 *   POST   /v1/merchandise/picks  {designId}   pick a design (picking one already picked changes nothing)
 *   DELETE /v1/merchandise/picks/:designId     unpick it
 *
 * A pick is the person's own, as his tab keeps them per viewer; the design is
 * named by its id and must be one of this studio's (RLS keeps another studio's
 * out of sight, so it reads as not found). The page draws a pick from the
 * design's own rows, so a pick never carries a copy of a name or a price.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerMerchandisePicks(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/merchandise/picks', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ design_id: string; created_at: Date }[]>`
      select design_id, created_at from merch_picks where user_id = ${membership.userId}::uuid
      order by created_at desc, design_id`;
    return { picks: rows.map((r) => ({ designId: r.design_id, createdAt: r.created_at.toISOString() })) };
  }));

  app.post('/v1/merchandise/picks', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    if (typeof b !== 'object' || Array.isArray(b)) return reply.code(400).send({ error: 'Send {designId}.' });
    const extra = Object.keys(b).filter((k) => k !== 'designId');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field${extra.length === 1 ? '' : 's'}: ${extra.sort().join(', ')}` });
    const designId = b['designId'];
    if (typeof designId !== 'string' || !UUID.test(designId)) return reply.code(400).send({ error: 'designId must be a design’s id.' });
    const [design] = await tx<{ id: string }[]>`select id from merchandise_designs where id = ${designId}::uuid`;
    if (design === undefined) return reply.code(404).send({ error: 'There is no such design in this studio.' });
    const [made] = await tx<{ created_at: Date }[]>`
      insert into merch_picks (org_id, user_id, design_id) values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${designId}::uuid)
      on conflict (user_id, design_id) do nothing
      returning created_at`;
    if (made === undefined) {
      const [kept] = await tx<{ created_at: Date }[]>`select created_at from merch_picks where user_id = ${membership.userId}::uuid and design_id = ${designId}::uuid`;
      return reply.code(200).send({ pick: { designId, createdAt: kept?.created_at.toISOString() ?? null } });
    }
    return reply.code(201).send({ pick: { designId, createdAt: made.created_at.toISOString() } });
  }));

  app.delete('/v1/merchandise/picks/:designId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { designId } = request.params as { designId: string };
    if (!UUID.test(designId)) return reply.code(404).send({ error: 'That design is not picked.' });
    const gone = await tx`delete from merch_picks where user_id = ${membership.userId}::uuid and design_id = ${designId}::uuid returning design_id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'That design is not picked.' });
    return { deleted: designId };
  }));
}
