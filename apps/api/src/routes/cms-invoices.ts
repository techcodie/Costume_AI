/**
 * SIR'S 14 DECEMBER ORDER PAGE AND TAX INVOICE (Orders and payments; 0207).
 *
 *   GET  /v1/admin/cms/orders/:id/invoice    the order's invoice when it has one, the company's GST details, the GST states
 *   POST /v1/admin/cms/orders/:id/invoice    Generate invoice { gstPercent, place }: once, for a paid order
 *
 * The rate and the place of supply are the admin's: nothing recorded says what
 * GST a shop product carries, and the invoice must not guess it.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { GST_STATES, isGstState } from '../billing/gst.js';
import { cmsJson, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (params: unknown): string | null => {
  const id = (params as { id?: unknown } | null)?.id;
  return typeof id === 'string' && UUID.test(id) ? id : null;
};

export function registerCmsInvoices(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/orders/:id/invoice', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such order.' });
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_order_invoice(${id}::uuid) as v`);
    // The GST states by code, for the place of supply and for printing a state's name.
    return isReply(v) ? v : { ...v, states: GST_STATES };
  }));

  app.post('/v1/admin/cms/orders/:id/invoice', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such order.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const pct = Number(b.gstPercent);
    if (b.gstPercent === undefined || b.gstPercent === null || b.gstPercent === '' || !Number.isInteger(pct) || pct < 0 || pct > 40) {
      return reply.code(400).send({ error: 'The GST rate is a whole percent from 0 to 40.' });
    }
    if (!isGstState(b.place)) return reply.code(400).send({ error: 'Pick the state the goods go to.' });
    const made = await cmsJson(tx, request, reply, (sp) => sp`select app.cms_order_invoice_issue(${id}::uuid, ${pct}::integer, ${b.place as string}) as v`);
    if (isReply(made)) return made;
    return reply.code(201).send(made);
  }));
}
