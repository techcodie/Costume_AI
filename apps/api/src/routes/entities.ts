/**
 * ONE READ FOR ANY RECORD, BY KIND AND IDENTITY (Update 5, Prompt 15a).
 *
 *   GET /v1/entities/:kind/:id  → { kind, id, label, parent, projectId }   404 when there is none
 *
 * What a chip reads when it was given no name: a record that answers 404 is
 * shown as "<Noun> removed", unlinked, and never as a link to a page that will
 * say "not found" (D53). It also says which production a record belongs to, so
 * a page opened from another production can offer to switch rather than
 * pretend the record does not exist.
 *
 * The pack's Appendix A names no route for this; one uniform read means a chip
 * never has to know each kind's own route and its production scoping.
 *
 * Another organisation's record, a removed one and one that never existed all
 * answer the same 404 (RLS, apps/api/src/entities.ts).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { isEntityKey, readEntity } from '../entities.js';
import { dependentsOf } from '../dependents.js';

export function registerEntities(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/entities/:kind/:id', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!isEntityKey(kind) || kind === 'scene') {
      return reply.code(400).send({ error: `no kind of record is called ${JSON.stringify(kind)}` });
    }
    const ref = await readEntity(tx, kind, id);
    if (ref === null) return reply.code(404).send({ error: 'not found' });
    return reply.send(ref);
  }));

  /* Update 5, Prompt 15i: what depends on a record — what blocks its delete,
     what goes with it, and what stays — read before the person confirms. */
  app.get('/v1/entities/:kind/:id/dependents', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!isEntityKey(kind) || kind === 'scene') {
      return reply.code(400).send({ error: `no kind of record is called ${JSON.stringify(kind)}` });
    }
    if ((await readEntity(tx, kind, id)) === null) return reply.code(404).send({ error: 'not found' });
    const found = await dependentsOf(tx, kind, id);
    if (found === null) return reply.code(404).send({ error: 'not found' });
    const flat = (list: typeof found.blocking) => list.map((d) => ({ kind: d.kind, noun: d.count === 1 ? d.noun[0] : d.noun[1], count: d.count }));
    return reply.send({ blocking: flat(found.blocking), cascading: flat(found.cascading), kept: flat(found.kept) });
  }));
}
