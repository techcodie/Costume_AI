/**
 * SIR'S 14 DECEMBER CATALOG MANAGEMENT (Our content → Catalog management; 0211).
 *
 * One page over the places the CostumeAI team owns: Shop products, Movie Merchandise, the Design Studio library and
 * Components. Adding and editing an item goes through that place's own routes (cms-commerce.ts, cms-content.ts), so
 * it is written to the table the place's public page reads. What is here is what those routes do not have:
 *
 *   GET    /v1/admin/cms/catalog/costs/:kind        shop | merch | ds → {costs: {"<id>": rupees}}: his Cost price, the
 *                                                   team's own figure. Never in a public read.
 *   PUT    /v1/admin/cms/catalog/costs/:kind/:id    {cost: rupees | null}: null keeps none
 *   POST   /v1/admin/cms/catalog/:kind/place        shop | merch | ds | comp, {ids, to: place | take_down | hold}: his
 *                                                   Place, Take down, and the bulk Place selected / Hold selected
 *   DELETE /v1/admin/cms/catalog/shop/:id           a Shop product; one with orders is kept, with the sentence why
 *   GET    /v1/admin/cms/catalog/market             the Marketplace's listings, read only: they are the studios'
 *
 * The Shop is his Commerce module and the other three Content; each function checks the one its place belongs to.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { cms, cmsJson, isReply } from './cms.js';
import { rupees } from './cms-commerce.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The places with a cost price: Components carry no price. */
const COSTED = new Set(['shop', 'merch', 'ds']);
const PLACES = new Set(['shop', 'merch', 'ds', 'comp']);
const ACTS = new Set(['place', 'take_down', 'hold']);
/** A cost price is at most 1,00,00,000 rupees (the CHECK says the same, in paise). */
const COST_MAX_RUPEES = 10_000_000;

const body = (request: FastifyRequest): Record<string, unknown> => {
  const b = request.body;
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
};

export function registerCmsCatalog(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/catalog/costs/:kind', orgRoute(async ({ tx, request, reply }) => {
    const { kind } = request.params as { kind: string };
    if (!COSTED.has(kind)) return reply.code(404).send({ error: 'Only Shop products, Merchandise and Design Studio items have a cost price.' });
    const v = await cmsJson<Record<string, number>>(tx, request, reply, (sp) => sp`select app.cms_catalog_costs(${kind}) as v`);
    if (isReply(v)) return v;
    // Paise to rupees, as every price on the page is read.
    return { costs: Object.fromEntries(Object.entries(v).map(([id, paise]) => [id, paise / 100])) };
  }));

  app.put('/v1/admin/cms/catalog/costs/:kind/:id', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!COSTED.has(kind)) return reply.code(404).send({ error: 'Only Shop products, Merchandise and Design Studio items have a cost price.' });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such item.' });
    const given = body(request)['cost'];
    const paise = given === null ? null : rupees(given, COST_MAX_RUPEES);
    if (given !== null && paise === null) return reply.code(400).send({ error: 'A cost price is 0 or more rupees, at most 1,00,00,000.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_catalog_cost_set(${kind}, ${id}::uuid, ${paise}::bigint)`);
    return isReply(done) ? done : { cost: paise === null ? null : paise / 100 };
  }));

  app.post('/v1/admin/cms/catalog/:kind/place', orgRoute(async ({ tx, request, reply }) => {
    const { kind } = request.params as { kind: string };
    if (!PLACES.has(kind)) return reply.code(404).send({ error: 'There is no such place in the catalog.' });
    const b = body(request);
    const ids = Array.isArray(b['ids']) ? b['ids'].filter((x): x is string => typeof x === 'string') : [];
    if (ids.length === 0 || ids.length > 500 || ids.some((x) => !UUID.test(x))) return reply.code(400).send({ error: 'Pick at least one item.' });
    const to = typeof b['to'] === 'string' && ACTS.has(b['to']) ? b['to'] : null;
    if (to === null) return reply.code(400).send({ error: 'Place, take down or hold.' });
    const moved = await cms(tx, request, reply, async (sp) =>
      (await sp<{ v: number }[]>`select app.cms_catalog_place(${kind}, ${ids}::uuid[], ${to}) as v`)[0]?.v ?? 0);
    return isReply(moved) ? moved : { moved };
  }));

  app.delete('/v1/admin/cms/catalog/shop/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such product.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_catalog_shop_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));

  app.get('/v1/admin/cms/catalog/market', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<{ listings: unknown[] }>(tx, request, reply, (sp) => sp`select app.cms_market() as v`);
    return isReply(v) ? v : { listings: v.listings };
  }));
}
