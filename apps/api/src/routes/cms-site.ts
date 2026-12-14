/**
 * SIR'S MENUS AND PAGES (0169; design/uploads/costume-cms-7dec.html, VIEWS.menus
 * and VIEWS.pageedit), and what the site reads from them.
 *
 * His panel (Content, in his Roles and permissions):
 *
 *   GET    /v1/admin/cms/site              {now, menus, pages, banners, notices}
 *   POST   /v1/admin/cms/menus/sync        {top, utility, side}: the code's menus, as apps/web/lib/studio.ts has them
 *   POST   /v1/admin/cms/menus             {menu: top|utility|side, parentId?, label}   his "+ Add …"
 *   PATCH  /v1/admin/cms/menus/:id         {label} | {shown} | {move: -1|1}             rename, his switch, ↑ ↓
 *   DELETE /v1/admin/cms/menus/:id
 *   POST   /v1/admin/cms/pages             {title, slug, status, content}               his "New page"
 *   POST   /v1/admin/cms/pages/open        {title, itemId?}                             his ensurePage → {id}
 *   GET    /v1/admin/cms/pages/:id         the page with its sections, for his editor
 *   PUT    /v1/admin/cms/pages/:id         {title, slug, seo, blocks, status}           Save and publish / Save as draft
 *   PATCH  /v1/admin/cms/pages/:id         {status} (Publish, Unpublish) | {title, slug, status, content} (Settings)
 *   POST   /v1/admin/cms/banners           {title, text}
 *   PATCH  /v1/admin/cms/banners/:id       {title, text} | {shown} | {move: -1|1}
 *   DELETE /v1/admin/cms/banners/:id
 *   POST   /v1/admin/cms/notices           {title, text, kind}
 *   PATCH  /v1/admin/cms/notices/:id       {shown}
 *   DELETE /v1/admin/cms/notices/:id
 *
 * The site, for anyone (no session — routes/auth.ts isPublicAuthPath):
 *
 *   GET    /v1/site/menus                  the arrangement over the code's menus
 *   GET    /v1/site/pages/:slug            a PUBLISHED page; each read counts one view
 *   GET    /v1/site/banners                the Consult us banners that are switched on
 *
 * Every write is one function of 0169, which checks the admin's role and leaves
 * one admin_audit row; the announcements a member sees are /v1/announcement
 * (routes/admin-console.ts).
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { readBlocks } from '../cms/blocks.js';
import { cms, cmsJson, isReply, str } from './cms.js';
import { DESIGNED_PAGES } from './cms-live.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEY = /^[a-z][a-z0-9-]*$/;
const MENUS = ['top', 'utility', 'side'] as const;
const KINDS = ['Info', 'New', 'Promo', 'Beta'] as const;

const body = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
/** A text field that may be empty; null when it is not text or is too long. */
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : v === undefined || v === null ? '' : null);
const step = (v: unknown): -1 | 1 | null => (v === -1 || v === 1 ? v : null);
const keys = (v: unknown): string[] | null => (Array.isArray(v) && v.length <= 100 && v.every((k) => typeof k === 'string' && KEY.test(k) && k.length <= 60) ? v as string[] : null);

/** The code's menus, as the Menus page sends them: keys only — the code keeps its own labels and addresses. */
function catalogue(raw: unknown): { top: string[]; utility: string[]; side: { key: string; items: string[] }[] } | null {
  const b = body(raw);
  const top = keys(b['top'] ?? []);
  const utility = keys(b['utility'] ?? []);
  const side = Array.isArray(b['side']) && b['side'].length <= 40 ? b['side'] : null;
  if (top === null || utility === null || side === null) return null;
  const groups: { key: string; items: string[] }[] = [];
  for (const g of side) {
    const o = body(g);
    const key = o['key'];
    const items = keys(o['items'] ?? []);
    if (typeof key !== 'string' || !KEY.test(key) || key.length > 60 || items === null) return null;
    groups.push({ key, items });
  }
  return { top, utility, side: groups };
}

export function registerCmsSite(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { storage: Storage }): void {
  /* ── his panel ── */
  app.get('/v1/admin/cms/site', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_site() as v`)));

  app.post('/v1/admin/cms/menus/sync', orgRoute(async ({ tx, request, reply }) => {
    const c = catalogue(request.body);
    if (c === null) return reply.code(400).send({ error: 'Send the menus as the code has them.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ n: number }[]>`select app.cms_menu_sync(${JSON.stringify(c)}::text::jsonb) as n`)[0]?.n ?? 0);
    return isReply(done) ? done : { added: done };
  }));

  app.post('/v1/admin/cms/menus', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const menu = b['menu'];
    if (typeof menu !== 'string' || !(MENUS as readonly string[]).includes(menu)) return reply.code(400).send({ error: 'There is no such menu.' });
    const parent = b['parentId'];
    if (parent !== undefined && parent !== null && (typeof parent !== 'string' || !UUID.test(parent))) return reply.code(404).send({ error: 'There is no such group.' });
    const label = str(b['label'], 80);
    if (label === null) return reply.code(400).send({ error: 'Add a name' });
    const done = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_menu_add(${menu}, ${typeof parent === 'string' ? parent : null}::uuid, ${label}) as id`)[0]?.id ?? null);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.patch('/v1/admin/cms/menus/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such menu item.' });
    const b = body(request.body);
    if (b['label'] !== undefined) {
      const label = str(b['label'], 80);
      if (label === null) return reply.code(400).send({ error: 'Add a name' });
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_menu_rename(${id}::uuid, ${label})`);
      return isReply(done) ? done : { saved: true };
    }
    if (typeof b['shown'] === 'boolean') {
      const shown = b['shown'];
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_menu_show(${id}::uuid, ${shown})`);
      return isReply(done) ? done : { saved: true };
    }
    const move = step(b['move']);
    if (move === null) return reply.code(400).send({ error: 'Say a new name, shown or hidden, or a move of -1 or 1.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_menu_move(${id}::uuid, ${move})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.delete('/v1/admin/cms/menus/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such menu item.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_menu_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  app.post('/v1/admin/cms/pages', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const title = words(b['title'], 120), slug = words(b['slug'], 200), status = words(b['status'], 20), content = words(b['content'], 20000);
    if (title === null || title.trim() === '') return reply.code(400).send({ error: 'Add a title' });
    if (slug === null || status === null || content === null) return reply.code(400).send({ error: 'A page is a title, an address, a status and its content.' });
    const done = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_page_create(${title}, ${slug}, ${status}, ${content}) as id`)[0]?.id ?? null);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.post('/v1/admin/cms/pages/open', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const title = str(b['title'], 120);
    const item = b['itemId'];
    if (item !== undefined && item !== null && (typeof item !== 'string' || !UUID.test(item))) return reply.code(404).send({ error: 'There is no such menu item.' });
    if (title === null && (typeof item !== 'string')) return reply.code(400).send({ error: 'Name the page to open.' });
    const done = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_page_open(${title ?? ''}, ${typeof item === 'string' ? item : null}::uuid) as id`)[0]?.id ?? null);
    return isReply(done) ? done : { id: done };
  }));

  app.get('/v1/admin/cms/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_page(${id}::uuid) as v`);
  }));

  app.put('/v1/admin/cms/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const b = body(request.body);
    const title = words(b['title'], 120), slug = words(b['slug'], 200), seo = words(b['seo'], 160), status = words(b['status'], 20);
    if (title === null || title.trim() === '') return reply.code(400).send({ error: 'Add a title' });
    if (slug === null || seo === null || status === null) return reply.code(400).send({ error: 'A page is a title, an address, a search title and a status.' });
    const read = readBlocks(b['blocks']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const done = await cms(tx, request, reply, (sp) =>
      sp`select app.cms_page_save(${id}::uuid, ${title}, ${slug}, ${seo}, ${JSON.stringify(read.blocks)}::text::jsonb, ${status})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.patch('/v1/admin/cms/pages/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such page.' });
    const b = body(request.body);
    const status = words(b['status'], 20);
    if (status === null || status === '') return reply.code(400).send({ error: 'Pick Published or Draft.' });
    if (b['title'] === undefined) {
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_page_set_status(${id}::uuid, ${status})`);
      return isReply(done) ? done : { saved: true };
    }
    const title = words(b['title'], 120), slug = words(b['slug'], 200);
    const content = b['content'] === undefined ? undefined : words(b['content'], 20000);
    if (title === null || title.trim() === '') return reply.code(400).send({ error: 'Add a title' });
    if (slug === null || content === null) return reply.code(400).send({ error: 'A page is a title, an address, a status and its content.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_page_settings(${id}::uuid, ${title}, ${slug}, ${status}, ${content ?? null})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.post('/v1/admin/cms/banners', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const title = str(b['title'], 120), text = words(b['text'], 300);
    if (title === null) return reply.code(400).send({ error: 'Add a headline' });
    if (text === null) return reply.code(400).send({ error: 'The line below is 300 characters at most.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ id: string }[]>`select app.cms_banner_save(null, ${title}, ${text}) as id`)[0]?.id ?? null);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.patch('/v1/admin/cms/banners/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such banner.' });
    const b = body(request.body);
    if (b['title'] !== undefined) {
      const title = str(b['title'], 120), text = words(b['text'], 300);
      if (title === null) return reply.code(400).send({ error: 'Add a headline' });
      if (text === null) return reply.code(400).send({ error: 'The line below is 300 characters at most.' });
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_banner_save(${id}::uuid, ${title}, ${text})`);
      return isReply(done) ? done : { saved: true };
    }
    if (typeof b['shown'] === 'boolean') {
      const shown = b['shown'];
      const done = await cms(tx, request, reply, (sp) => sp`select app.cms_banner_show(${id}::uuid, ${shown})`);
      return isReply(done) ? done : { saved: true };
    }
    const move = step(b['move']);
    if (move === null) return reply.code(400).send({ error: 'Say a headline, shown or hidden, or a move of -1 or 1.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_banner_move(${id}::uuid, ${move})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.delete('/v1/admin/cms/banners/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such banner.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_banner_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  app.post('/v1/admin/cms/notices', orgRoute(async ({ tx, request, reply }) => {
    const b = body(request.body);
    const title = str(b['title'], 200), text = words(b['text'], 300), kind = b['kind'];
    if (title === null) return reply.code(400).send({ error: 'Add a title' });
    if (text === null) return reply.code(400).send({ error: 'The text is 300 characters at most.' });
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return reply.code(400).send({ error: 'Pick Info, New, Promo or Beta.' });
    const done = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_notice_create(${title}, ${text}, ${kind}, null, null, null) as id`)[0]?.id ?? null);
    return isReply(done) ? done : reply.code(201).send({ id: done });
  }));

  app.patch('/v1/admin/cms/notices/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such announcement.' });
    const shown = body(request.body)['shown'];
    if (typeof shown !== 'boolean') return reply.code(400).send({ error: 'Say shown or hidden.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_notice_show(${id}::uuid, ${shown})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.delete('/v1/admin/cms/notices/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such announcement.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_notice_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /* ── the site, for anyone: through 0169's definer functions (the tables themselves raise without a context) ── */
  app.get('/v1/site/menus', async (_request, reply) => {
    const [row] = await sql<{ v: unknown }[]>`select app.site_menus() as v`;
    return reply.header('cache-control', 'no-store').send(row?.v ?? { top: [], utility: [], side: [] });
  });

  app.get('/v1/site/pages/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    if (!SLUG.test(slug) || slug.length > 80) return reply.code(404).send({ error: 'There is no such page.' });
    const [row] = await sql<{ v: unknown }[]>`select app.site_page_view(${slug}) as v`;
    if (row?.v == null) return reply.code(404).send({ error: 'There is no such page.' });
    return reply.header('cache-control', 'no-store').send({ page: row.v });
  });

  /* 0228 · a designed page's published words (the texts typed on it in Live editing), for anyone. */
  app.get('/v1/site/words/:page', async (request, reply) => {
    const { page } = request.params as { page: string };
    if (!DESIGNED_PAGES.has(page)) return reply.code(404).send({ error: 'There is no such page.' });
    const [row] = await sql<{ v: unknown }[]>`select app.site_words(${page}) as v`;
    return reply.header('cache-control', 'no-store').send({ words: row?.v ?? {} });
  });

  /* 0174 · a CMS picture's permanent address: a fresh storage link on every request, for a picture the CMS recorded. */
  app.get('/v1/site/images/:sha', async (request, reply) => {
    const { sha } = request.params as { sha: string };
    if (!/^[0-9a-f]{64}$/.test(sha)) return reply.code(404).send({ error: 'There is no such picture.' });
    const [row] = await sql<{ v: string | null }[]>`select app.site_image(${sha}) as v`;
    if (row?.v == null) return reply.code(404).send({ error: 'There is no such picture.' });
    return reply.header('cache-control', 'no-store').send({ url: options.storage.presignDownload(`cms/${sha}`, 3600).url });
  });

  app.get('/v1/site/banners', async (_request, reply) => {
    const [row] = await sql<{ v: unknown }[]>`select app.site_banners() as v`;
    return reply.header('cache-control', 'no-store').send({ banners: row?.v ?? [] });
  });
}
