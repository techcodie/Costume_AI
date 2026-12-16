/**
 * SIR'S LIVE EDITING (Costume CMS, 14 December: VIEWS.live, "Open any page as
 * visitors see it, and edit it in place"). His own prefix, so a role's sections
 * can name it:
 *
 *   GET  /v1/admin/cms/live/pages        his sitemap: every CMS page, and the menu item that opens it
 *   GET  /v1/admin/cms/live/pages/:id    one page, as the editor draws it
 *   PUT  /v1/admin/cms/live/pages/:id    {blocks, status}: the words changed in place, Save draft or Publish
 *   GET  /v1/admin/cms/live/words/:page  a designed page's words: the published ones and the draft (0228)
 *   PUT  /v1/admin/cms/live/words/:page  {words, status}: the texts typed on a designed page, Save draft or Publish
 *
 * A DESIGNED PAGE (0228) is one the app draws in sir's own design: the Home
 * page, About us and Innovations. Live editing opens the page itself, and only
 * its texts are saved, each under the key the page gives it, so no save can put
 * anything in place of the design. Their keys are under the same `cms/live`
 * prefix, so a team member with Live editing reaches them and nobody else does.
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

/** The pages the app draws in sir's design, whose texts Live editing changes (apps/web/lib/site-words.ts DESIGNED_PAGES). */
export const DESIGNED_PAGES: ReadonlySet<string> = new Set([
  'home', 'about-us', 'innovations', 'design-studio', 'merchandise', 'freelance-gigs', 'pricing', 'tailor-network',
  'size-universe', 'measurements', 'components', 'costume-ai-research', 'shop', 'marketplace', 'community', 'consult-us',
  'made-to-measure', 'fashion-law',
]);
const WORD_KEY = /^[a-z0-9][a-z0-9._-]{0,119}$/;

/**
 * A save's texts, as 0228's app.site_words_check takes them, refused here first with the same sentences: texts by
 * key, 2,000 at most, each key the shape a page gives its texts, each text real words of 4,000 characters at most.
 */
export function readWords(raw: unknown): { words: Record<string, string> } | { error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { error: 'Send the page’s words as texts by key.' };
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 2000) return { error: 'A page keeps 2,000 changed texts at most.' };
  const words: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (!WORD_KEY.test(k)) return { error: 'A text on this page has a key the page does not give its texts.' };
    if (typeof v !== 'string') return { error: 'Each text is words.' };
    if (v.trim() === '') return { error: 'A text cannot be empty. Type its words, or Undo to put the design’s words back.' };
    if (v.length > 4000) return { error: 'A text is 4,000 characters at most.' };
    words[k] = v;
  }
  return { words };
}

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

  app.get('/v1/admin/cms/live/words/:page', orgRoute(async ({ tx, request, reply }) => {
    const { page } = request.params as { page: string };
    if (!DESIGNED_PAGES.has(page)) return reply.code(404).send({ error: 'There is no such page.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_words(${page}) as v`);
  }));

  app.put('/v1/admin/cms/live/words/:page', orgRoute(async ({ tx, request, reply }) => {
    const { page } = request.params as { page: string };
    if (!DESIGNED_PAGES.has(page)) return reply.code(404).send({ error: 'There is no such page.' });
    const b = typeof request.body === 'object' && request.body !== null ? request.body as Record<string, unknown> : {};
    const status = b['status'];
    if (status !== 'Published' && status !== 'Draft') return reply.code(400).send({ error: 'Pick Published or Draft.' });
    const read = readWords(b['words']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_words_save(${page}, ${JSON.stringify(read.words)}::text::jsonb, ${status})`);
    if (isReply(done)) return done;
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_words(${page}) as v`);
  }));
}
