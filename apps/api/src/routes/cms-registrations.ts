/**
 * SIR'S 14 DECEMBER REGISTRATIONS (People → Registrations; 0206).
 *
 *   GET  /v1/admin/cms/registrations                 everyone registered, how, and under which authority
 *   GET  /v1/admin/cms/instagram-brands              brands found on Instagram, before they register
 *   POST /v1/admin/cms/instagram-brands              add one { handle, followers, products, category, city }
 *   POST /v1/admin/cms/instagram-brands/:id/:verb    invite | interested | declined | onboard
 *
 * Who registered whom is what the sign-up recorded (`users.registered_via`), never
 * a guess: an account made before 0206 says "not recorded".
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { cms, cmsJson, isReply, str } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGE_OF: Record<string, string> = { invite: 'invited', interested: 'interested', declined: 'declined' };
/** A whole number from 0 to `max`, NULL when not given, false when it is something else. */
const whole = (v: unknown, max: number): number | null | false => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : false;
};

export function registerCmsRegistrations(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/registrations', orgRoute(async ({ tx, request, reply }) => (
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_registrations() as v`)
  )));

  app.get('/v1/admin/cms/instagram-brands', orgRoute(async ({ tx, request, reply }) => (
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_insta_brands() as v`)
  )));

  app.post('/v1/admin/cms/instagram-brands', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const handle = str(b.handle, 40);
    if (handle === null) return reply.code(400).send({ error: 'Add the Instagram handle' });
    const followers = whole(b.followers, 1_000_000_000);
    if (followers === false) return reply.code(400).send({ error: 'Followers is a number from 0 to a billion.' });
    const products = whole(b.products, 100_000);
    if (products === false) return reply.code(400).send({ error: 'Products seen is a number from 0 to 100,000.' });
    const id = await cms(tx, request, reply, (sp) => sp<{ id: string }[]>`
      select app.cms_insta_add(${handle}, ${followers}::integer, ${products}::integer, ${str(b.category, 40)}, ${str(b.city, 80)}) as id`);
    if (isReply(id)) return id;
    return reply.code(201).send({ id: id[0]?.id ?? null });
  }));

  app.post('/v1/admin/cms/instagram-brands/:id/:verb', orgRoute(async ({ tx, request, reply }) => {
    const { id, verb } = request.params as { id: string; verb: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such Instagram brand.' });
    if (verb === 'onboard') {
      const made = await cms(tx, request, reply, (sp) => sp<{ brand: string }[]>`select app.cms_insta_onboard(${id}::uuid) as brand`);
      if (isReply(made)) return made;
      return { status: 'Onboarded', brandId: made[0]?.brand ?? null };
    }
    const stage = STAGE_OF[verb];
    if (stage === undefined) return reply.code(404).send({ error: 'Invite, Interested, Declined or Onboard.' });
    const done = await cms(tx, request, reply, (sp) => sp<{ status: string }[]>`select app.cms_insta_stage(${id}::uuid, ${stage}) as status`);
    if (isReply(done)) return done;
    return { status: done[0]?.status ?? null };
  }));
}
