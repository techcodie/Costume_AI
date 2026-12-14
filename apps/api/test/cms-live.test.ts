/**
 * SIR'S LIVE EDITING (14 December; routes/cms-live.ts).
 *
 * Pinned:
 *   - the sitemap lists every CMS page with the menu item that opens it, and a
 *     page no menu opens with none;
 *   - words changed in place are saved and the site reads them with no
 *     session; the page's title, address, search title and description and
 *     look are kept as stored; Save draft takes it off the site; each save is
 *     one audit row;
 *   - a save whose sections are not the ones stored (added, removed, or a card
 *     more) is refused, and changes nothing;
 *   - bad sections and statuses are refused by sentence; an admin whose role
 *     lacks Content, and a member who is not an admin, are refused.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const NOWHERE = '00000000-0000-4000-8000-000000000000';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'boss' | 'analyst' | 'member';
const ids: Record<Who, string> = { boss: '', analyst: '', member: '' };
const as = (k: Who, method: 'GET' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME }, ...(payload === undefined ? {} : { payload }),
});
const anyone = (url: string) => app.inject({ method: 'GET', url });
const audit = async (id: string): Promise<string[]> =>
  (await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'page' and target_id = ${id} order by created_at, id`).map((a) => a.action);

const BLOCKS = [
  { t: 'hero', title: 'Fitting notes', sub: 'What to bring.', img: '', btn: 'Read more', link: '/consult' },
  { t: 'text', h: 'Shoes', body: 'Bring the shoes.' },
  { t: 'cards', h: 'Looks', items: [{ img: '', tag: 'Day', title: 'Look one', text: 'Linen.' }] },
];
const THEME = { accent: '#aa0000' };

let page = '';
let alone = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['member', false]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values (${`${k}@lv.test`}, ${`Person ${k}`}, ${admin}) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids[k]}::uuid, ${k === 'boss' ? 'owner' : 'admin'})`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${ids.analyst}`;
  page = (await owner<{ id: string }[]>`
    insert into cms_pages (title, slug, seo, description, status, published_at, kind, theme, blocks)
    values ('Fitting notes', 'fitting-notes', 'Fitting notes | CostumeAI Studio', 'What to bring to a fitting.', 'published', now(), 'guide',
      ${JSON.stringify(THEME)}::text::jsonb, ${JSON.stringify(BLOCKS)}::text::jsonb) returning id`)[0]?.id ?? '';
  alone = (await owner<{ id: string }[]>`
    insert into cms_pages (title, slug, status, blocks) values ('Not in a menu', 'not-in-a-menu', 'draft', '[]'::jsonb) returning id`)[0]?.id ?? '';
  await owner`insert into cms_menu_items (menu, label, position, page_id) values ('top', 'Fittings', 99, ${page}::uuid)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('his sitemap', () => {
  it('lists every page, with the menu item that opens it, and none for a page no menu opens', async () => {
    const r = await as('boss', 'GET', '/v1/admin/cms/live/pages');
    expect(r.statusCode).toBe(200);
    const pages = (r.json() as { pages: { id: string; title: string; slug: string; status: string; kind: string; menu: string | null; label: string | null }[] }).pages;
    expect(pages.find((p) => p.id === page)).toMatchObject({ title: 'Fitting notes', slug: '/fitting-notes', status: 'Published', kind: 'guide', menu: 'top', label: 'Fittings' });
    expect(pages.find((p) => p.id === alone)).toMatchObject({ title: 'Not in a menu', status: 'Draft', kind: 'page', menu: null, label: null });
    expect(pages.length).toBe(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_pages`)[0]?.n ?? '-1'));
  });
});

describe('words changed in place', () => {
  it('reads the page as the editor draws it', async () => {
    const r = await as('boss', 'GET', `/v1/admin/cms/live/pages/${page}`);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ id: page, title: 'Fitting notes', blocks: BLOCKS });
    expect((await as('boss', 'GET', `/v1/admin/cms/live/pages/${NOWHERE}`)).statusCode).toBe(404);
    expect((await as('boss', 'GET', '/v1/admin/cms/live/pages/not-a-page')).statusCode).toBe(404);
  });

  it('are saved, keep everything else about the page, and are what the site reads with no session', async () => {
    const edited = [
      { ...BLOCKS[0], title: 'Fitting notes for VESNA', btn: 'Book a fitting' },
      { ...BLOCKS[1], body: 'Bring the shoes worn on set.\nAnd the belt.' },
      { ...BLOCKS[2], items: [{ img: '', tag: 'Night', title: 'Look two', text: 'Wool.' }] },
    ];
    const r = await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: edited, status: 'Published' });
    expect(r.statusCode, r.body).toBe(200);
    const [row] = await owner<{ title: string; slug: string; seo: string; description: string; theme: unknown; status: string; blocks: unknown }[]>`
      select title, slug, seo, description, theme, status, blocks from cms_pages where id = ${page}`;
    expect(row).toEqual({ title: 'Fitting notes', slug: 'fitting-notes', seo: 'Fitting notes | CostumeAI Studio', description: 'What to bring to a fitting.',
      theme: THEME, status: 'published', blocks: edited });
    const site = await anyone('/v1/site/pages/fitting-notes');
    expect(site.statusCode).toBe(200);
    expect((site.json() as { page: { blocks: unknown } }).page.blocks).toEqual(edited);
    expect(await audit(page)).toEqual(['page.publish']);
  });

  it('Save draft takes the page off the site', async () => {
    const now = (await owner<{ blocks: unknown[] }[]>`select blocks from cms_pages where id = ${page}`)[0]?.blocks ?? [];
    expect((await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: now, status: 'Draft' })).statusCode).toBe(200);
    expect((await anyone('/v1/site/pages/fitting-notes')).statusCode).toBe(404);
    expect(await audit(page)).toEqual(['page.publish', 'page.draft']);
    expect((await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: now, status: 'Published' })).statusCode).toBe(200);
  });

  it('are refused when the sections are no longer the ones stored, and nothing changes', async () => {
    const before = (await owner<{ blocks: unknown[] }[]>`select blocks from cms_pages where id = ${page}`)[0]?.blocks ?? [];
    const first = before[0] ?? {};
    const tries = [
      [...before, { t: 'divider' }],
      before.slice(1),
      [first, before[2], before[1]],
      [first, before[1], { t: 'cards', h: 'Looks', items: [{ img: '', tag: '', title: 'A', text: '' }, { img: '', tag: '', title: 'B', text: '' }] }],
    ];
    for (const blocks of tries) {
      const r = await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks, status: 'Published' });
      expect(r.statusCode).toBe(409);
      expect(r.json()).toEqual({ error: 'This page’s sections were changed since you opened it. Reload it to edit the newest version.' });
    }
    expect((await owner<{ blocks: unknown[] }[]>`select blocks from cms_pages where id = ${page}`)[0]?.blocks).toEqual(before);
    expect(await audit(page)).toEqual(['page.publish', 'page.draft', 'page.publish']);
  });

  it('refuses a bad status, a bad section and an unknown page by sentence', async () => {
    const now = (await owner<{ blocks: unknown[] }[]>`select blocks from cms_pages where id = ${page}`)[0]?.blocks ?? [];
    const bad = await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: now, status: 'Live' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'Pick Published or Draft.' });
    const link = await as('boss', 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: [{ ...BLOCKS[0], link: 'javascript:alert(1)' }, BLOCKS[1], BLOCKS[2]], status: 'Published' });
    expect(link.statusCode).toBe(400);
    expect(link.json()).toEqual({ error: 'A button link is an address on this site (starting with /), or an http, mailto or # link.' });
    expect((await as('boss', 'PUT', `/v1/admin/cms/live/pages/${NOWHERE}`, { blocks: [], status: 'Draft' })).statusCode).toBe(404);
    expect(await audit(page)).toEqual(['page.publish', 'page.draft', 'page.publish']);
  });
});

describe('who may edit live', () => {
  it('refuses an admin whose role lacks Content, and a member who is not an admin', async () => {
    for (const who of ['analyst', 'member'] as const) {
      expect((await as(who, 'GET', '/v1/admin/cms/live/pages')).statusCode, who).toBe(403);
      expect((await as(who, 'GET', `/v1/admin/cms/live/pages/${page}`)).statusCode, who).toBe(403);
      expect((await as(who, 'PUT', `/v1/admin/cms/live/pages/${page}`, { blocks: BLOCKS, status: 'Published' })).statusCode, who).toBe(403);
    }
    expect(await audit(page)).toEqual(['page.publish', 'page.draft', 'page.publish']);
  });
});
