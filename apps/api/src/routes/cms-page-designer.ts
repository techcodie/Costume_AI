/**
 * SIR'S PAGE DESIGNER AND CONTENT PAGES (Costume CMS, 14 December: VIEWS.pdesign,
 * VIEWS.cpages; 0217). Both work on the pages of 0169 (cms_pages).
 *
 *   GET    /v1/admin/cms/content-pages          his Content pages table: every article, lookbook and guide
 *   POST   /v1/admin/cms/pages/designed         {title, slug, kind, blocks}: his "Add a content page" → {id}, a draft
 *   PUT    /v1/admin/cms/pages/:id/design       {title, slug, seo, description, theme, blocks, status}: Save draft / Publish
 *   POST   /v1/admin/cms/pages/:id/duplicate    his Duplicate → {id}, a draft
 *   DELETE /v1/admin/cms/pages/:id              his Delete, on a content page only
 *
 * Reading one page (GET /v1/admin/cms/pages/:id) and Publish / Unpublish
 * (PATCH /v1/admin/cms/pages/:id {status}) are 0169's routes (routes/cms-site.ts),
 * which now carry a page's kind, look and description. Every write is one 0217
 * function: the Content module, and one admin_audit row.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { readBlocks } from '../cms/blocks.js';
import { cms, cmsJson, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = new Set(['page', 'article', 'lookbook', 'guide']);
const COLOUR = /^#[0-9a-f]{6}$/;
const FONTS = new Set(['Inter', 'Antonio', 'Serif']);

const body = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
/** A text field that may be empty; null when it is not text or is too long. */
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : v === undefined || v === null ? '' : null);

/** His Look and feel: accent and background colours, one of his fonts; anything else is refused by sentence. */
export function readTheme(raw: unknown): { theme: Record<string, string> } | { error: string } {
  if (raw === undefined || raw === null) return { theme: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { error: 'A page’s look is a set of fields.' };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === 'accent' || k === 'bg') {
      if (typeof v !== 'string' || !COLOUR.test(v)) return { error: 'A colour is written #rrggbb.' };
      out[k] = v;
    } else if (k === 'font') {
      if (typeof v !== 'string' || !FONTS.has(v)) return { error: 'Pick one of the page fonts.' };
      out[k] = v;
    } else {
      return { error: 'A page’s look is an accent colour, a background and a font.' };
    }
  }
  return { theme: out };
}

export function registerCmsPageDesigner(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/content-pages', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_content_pages() as v`);
    return isReply(v) ? v : { pages: v };
  }));

  app.post('/v1/admin/cms/pages/designed', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const title = words(b['title'], 120), slug = words(b['slug'], 200), kind = b['kind'];
    if (title === null || title.trim() === '') return reply.code(400).send({ error: 'Add a page title' });
    if (slug === null) return reply.code(400).send({ error: 'An address is letters, numbers and hyphens.' });
    if (typeof kind !== 'string' || !KINDS.has(kind)) return reply.code(400).send({ error: 'Pick an article, a lookbook or a guide.' });
    const read = readBlocks(b['blocks'] ?? []);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const id = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_page_design_create(${title}, ${slug}, ${kind}, ${JSON.stringify(read.blocks)}::text::jsonb) as id`)[0]?.id ?? null);
    return isReply(id) ? id : reply.code(201).send({ id });
  }));

  app.put('/v1/admin/cms/pages/:id/design', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const b = body(request.body);
    const title = words(b['title'], 120), slug = words(b['slug'], 200), seo = words(b['seo'], 160);
    const description = words(b['description'], 300), status = words(b['status'], 20);
    if (title === null || title.trim() === '') return reply.code(400).send({ error: 'Add a page title' });
    if (slug === null || seo === null || description === null || status === null) {
      return reply.code(400).send({ error: 'A page is a title, an address, a search title and description, and a status.' });
    }
    const theme = readTheme(b['theme']);
    if ('error' in theme) return reply.code(400).send({ error: theme.error });
    const read = readBlocks(b['blocks']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const done = await cms(tx, request, reply, (sp) => sp`
      select app.cms_page_design_save(${id}::uuid, ${title}, ${slug}, ${seo}, ${description},
        ${JSON.stringify(theme.theme)}::text::jsonb, ${JSON.stringify(read.blocks)}::text::jsonb, ${status})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.post('/v1/admin/cms/pages/:id/duplicate', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const copy = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_page_duplicate(${id}::uuid) as id`)[0]?.id ?? null);
    return isReply(copy) ? copy : reply.code(201).send({ id: copy });
  }));

  app.delete('/v1/admin/cms/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_page_delete(${id}::uuid)`);
    return isReply(done) ? done : { deleted: true };
  }));
}
