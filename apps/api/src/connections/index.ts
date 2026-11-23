/**
 * THE EIGHT HUBS AND THEIR SECTIONS (Update 5, Prompt 15b; Appendix H).
 *
 *   GET /v1/connections/:kind/:id
 *     → { sections: [{ key, count, items: [...], more, of?, totals? }], failed: [key] }
 *
 * One module per hub, each a list of sections in Appendix H's order. The hub
 * record itself is read first: a record this organisation does not have is a
 * 404 like every other read, never a rail of zeros.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { readEntity, type EntityKey } from '../entities.js';
import { CHARACTER_SECTIONS } from './character.js';
import { COSTUME_SECTIONS } from './costume.js';
import { MOODBOARD_SECTIONS } from './moodboard.js';
import { PERFORMER_SECTIONS } from './performer.js';
import { PRODUCTION_SECTIONS } from './production.js';
import { runSections, type SectionSpec } from './section.js';
import { SPECIFICATION_SECTIONS } from './specification.js';
import { TAILOR_REQUEST_SECTIONS } from './tailor-request.js';
import { VENDOR_SECTIONS } from './vendor.js';

export const HUBS: Readonly<Partial<Record<EntityKey, readonly SectionSpec[]>>> = {
  production: PRODUCTION_SECTIONS,
  character: CHARACTER_SECTIONS,
  performer: PERFORMER_SECTIONS,
  costume: COSTUME_SECTIONS,
  vendor: VENDOR_SECTIONS,
  'tailor-request': TAILOR_REQUEST_SECTIONS,
  moodboard: MOODBOARD_SECTIONS,
  specification: SPECIFICATION_SECTIONS,
};

export function registerConnections(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/connections/:kind/:id', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    const sections = HUBS[kind as EntityKey];
    if (sections === undefined) {
      return reply.code(400).send({ error: `no hub page is called ${JSON.stringify(kind)}` });
    }
    const hub = await readEntity(tx, kind as Exclude<EntityKey, 'scene'>, id);
    if (hub === null) return reply.code(404).send({ error: 'not found' });
    const out = await runSections(tx, id, sections, (key, error) => {
      request.log.warn({ section: key, error: error instanceof Error ? error.message : String(error) }, 'connections section failed');
    });
    return reply.send(out);
  }));
}
