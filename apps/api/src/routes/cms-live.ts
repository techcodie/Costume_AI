/**
 * SIR'S LIVE EDITING (Costume CMS, 14 December: VIEWS.live, "Open any page as
 * visitors see it, and edit it in place"). His own prefix, so a role's sections
 * can name it:
 *
 *   GET  /v1/admin/cms/live/pages        his sitemap: every CMS page, and the menu item that opens it
 *   GET  /v1/admin/cms/live/pages/:id    one page, as the editor draws it
 *   PUT  /v1/admin/cms/live/pages/:id    {blocks, status}: the words changed in place, Save draft or Publish
 *
 * Live editing changes words, not the page's design: a save keeps the page's
 * title, address, search title and description and look as they are stored,
 * and it is refused when the page's sections are no longer the ones the editor
 * opened (somebody changed them in the Page designer meanwhile), so a stale tab
 * cannot put an old design back. The write is 0217's app.cms_page_design_save:
 * the Content module, and one admin_audit row.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { readBlocks } from '../cms/blocks.js';
import { cms, cmsJson, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SiteMenu { menu: string; label: string | null; key: string | null; shown: boolean; pageId: string | null }
interface SitePageRow { id: string; title: string; slug: string; status: string; kind?: string; views: number; upd: string }
interface StoredPage { title: string; slug: string; seo: string | null; description: string | null; theme: unknown; blocks: unknown }

/** A page's shape: its sections' kinds in order, and how many cards, questions or pictures each has. */
const shape = (blocks: readonly unknown[]): string => JSON.stringify(blocks.map((b) => {
  const o = typeof b === 'object' && b !== null ? b as Record<string, unknown> : {};
  return [o['t'], Array.isArray(o['items']) ? o['items'].length : -1];
}));

export function registerCmsLive(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/live/pages', orgRoute(async ({ tx, request, reply }) => {
    const site = await cmsJson<{ menus: SiteMenu[]; pages: SitePageRow[] }>(tx, request, reply, (sp) => sp`select app.cms_site() as v`);
    if (isReply(site)) return site;
    const pages = site.pages.map((p) => {
      const m = site.menus.find((x) => x.pageId === p.id) ?? null;
      return { id: p.id, title: p.title, slug: p.slug, status: p.status, kind: p.kind ?? 'page', views: p.views, upd: p.upd,
        menu: m === null ? null : m.menu, label: m === null ? null : m.label, shown: m === null ? null : m.shown };
    });
    return { pages };
  }));

  app.get('/v1/admin/cms/live/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_page(${id}::uuid) as v`);
  }));

  app.put('/v1/admin/cms/live/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const b = typeof request.body === 'object' && request.body !== null ? request.body as Record<string, unknown> : {};
    const status = b['status'];
    if (status !== 'Published' && status !== 'Draft') return reply.code(400).send({ error: 'Pick Published or Draft.' });
    const read = readBlocks(b['blocks']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const stored = await cmsJson<StoredPage>(tx, request, reply, (sp) => sp`select app.cms_page(${id}::uuid) as v`);
    if (isReply(stored)) return stored;
    const was: readonly unknown[] = Array.isArray(stored.blocks) ? stored.blocks : [];
    if (shape(was) !== shape(read.blocks)) {
      return reply.code(409).send({ error: 'This page’s sections were changed since you opened it. Reload it to edit the newest version.' });
    }
    const done = await cms(tx, request, reply, (sp) => sp`
      select app.cms_page_design_save(${id}::uuid, ${stored.title}, ${stored.slug}, ${stored.seo ?? ''}, ${stored.description ?? ''},
        ${JSON.stringify(stored.theme ?? {})}::text::jsonb, ${JSON.stringify(read.blocks)}::text::jsonb, ${status})`);
    return isReply(done) ? done : { saved: true };
  }));
}
