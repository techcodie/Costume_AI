/**
 * SIR'S PROFILE CARDS (Costume CMS, 14 December: Site → Profile cards, 0216).
 * One card design for each site page whose cards an admin restyles: Shop,
 * Movie merchandise, Design Studio, Marketplace and Freelance gigs.
 *
 *   GET    /v1/admin/cms/page-cards           every saved design, by page
 *   PUT    /v1/admin/cms/page-cards/:page     {design}: his Save design
 *   DELETE /v1/admin/cms/page-cards/:page     his Reset design: the page's own look again
 *
 * And for every visitor, signed in or not (the pages that show the cards):
 *   GET    /v1/site/page-cards                the saved designs, and nothing else
 *
 * The database checks every key and value (app.page_card_design_check),
 * his Sections included (0218: app.page_card_sections_check) and his
 * per-part editing (0219: app.page_card_parts_check); the admin routes need
 * the Content module, as Menus and pages do.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { cms, cmsJson, isReply } from './cms.js';

const PAGES = new Set(['shop', 'merch', 'ds', 'market', 'fl']);
/** The longest a design may be, sections and one card's own words included; 0219 refuses past the same length. */
const MAX_DESIGN = 64000;

export function registerCmsPageCards(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql): void {
  app.get('/v1/admin/cms/page-cards', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_page_card_designs() as v`);
    return isReply(v) ? v : { designs: v };
  }));

  app.put('/v1/admin/cms/page-cards/:page', orgRoute(async ({ tx, request, reply }) => {
    const { page } = request.params as { page: string };
    if (!PAGES.has(page)) return reply.code(404).send({ error: 'There is no such page of cards.' });
    const b = request.body;
    const design = typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>)['design'] : undefined;
    if (typeof design !== 'object' || design === null || Array.isArray(design) || JSON.stringify(design).length > MAX_DESIGN) {
      return reply.code(400).send({ error: 'That design could not be kept.' });
    }
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_page_card_save(${page}, ${JSON.stringify(design)}::text::jsonb)`);
    return isReply(done) ? done : { saved: true };
  }));

  app.delete('/v1/admin/cms/page-cards/:page', orgRoute(async ({ tx, request, reply }) => {
    const { page } = request.params as { page: string };
    if (!PAGES.has(page)) return reply.code(404).send({ error: 'There is no such page of cards.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_page_card_reset(${page})`);
    return isReply(done) ? done : { reset: true };
  }));

  app.get('/v1/site/page-cards', async (_request, reply) => {
    const [row] = await sql<{ v: Record<string, unknown> }[]>`select app.site_page_card_designs() as v`;
    return reply.header('cache-control', 'no-store').send({ designs: row?.v ?? {} });
  });
}
