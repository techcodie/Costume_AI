/**
 * SIR'S PAGE DESIGNER AND CONTENT PAGES (0217; routes/cms-page-designer.ts).
 *
 * Pinned:
 *   - "Add a content page" makes a DRAFT of the kind asked for, with the
 *     starting sections sent, and nobody reads it at /p/<address>;
 *   - the designer's Publish keeps every section kind, the look and the search
 *     description, and the site reads all of them with no session; Save draft
 *     takes the page off the site again;
 *   - Content pages lists articles, lookbooks and guides and never a site page,
 *     and the sidebar counts them;
 *   - Publish and Unpublish in Content pages put a page on the site and take
 *     it off;
 *   - Duplicate makes a draft beside the original with a free address;
 *     Delete removes a content page and refuses a site page;
 *   - every write is one audit row; bad looks and bad sections are refused by
 *     sentence; an admin whose role lacks Content, and a member who is not an
 *     admin, are refused by the API.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4';
const NOWHERE = '00000000-0000-4000-8000-000000000000';
const DESIGN = '11111111-1111-4111-8111-111111111111';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'boss' | 'analyst' | 'member';
const ids: Record<Who, string> = { boss: '', analyst: '', member: '' };
const as = (k: Who, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME }, ...(payload === undefined ? {} : { payload }),
});
const anyone = (url: string) => app.inject({ method: 'GET', url });
const audit = async (id: string): Promise<string[]> =>
  (await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'page' and target_id = ${id} order by created_at, id`).map((a) => a.action);

/** One of every section the designer adds, as the client sends them. */
const EVERY = [
  { t: 'hero', title: 'Festive looks', sub: 'Looks from the season.', img: '', btn: '', link: '' },
  { t: 'button', label: 'See the looks', link: '/design-library', align: 'left' },
  { t: 'split', h: 'One story', body: 'A picture and a paragraph.', img: '/api/cms-image/' + 'a'.repeat(64), btn: 'Read more', link: '/p/about-us', side: 'left' },
  { t: 'features', h: 'Why it works', sub: 'Three reasons.', items: [{ icon: '✂', title: 'Plan every look', text: 'Characters and scenes in one place.' }] },
  { t: 'quotes', h: 'What teams say', items: [{ q: 'Fittings finally sit in one place.', name: 'VESNA', role: 'Costume designer' }] },
  { t: 'gallery', h: 'Gallery', items: [{ img: '', cap: 'Look one' }, { img: '', cap: '' }] },
  { t: 'spacer', px: 48 },
  { t: 'divider' },
  { t: 'records', h: 'From the Design Studio', of: 'ds', ids: [DESIGN] },
];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['member', false]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values (${`${k}@pd.test`}, ${`Person ${k}`}, ${admin}) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids[k]}::uuid, ${k === 'boss' ? 'owner' : 'admin'})`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${ids.analyst}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a content page, from "Add a content page" to the site', () => {
  let id = '';

  it('is made as a draft of the kind asked for, with its starting sections, and the site does not show it', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/content-pages', { title: 'Festive lookbook', slug: '', kind: 'lookbook', blocks: EVERY });
    expect(r.statusCode, r.body).toBe(201);
    id = (r.json() as { id: string }).id;
    const page = (await as('boss', 'GET', `/v1/admin/cms/page-designer/${id}`)).json() as Record<string, unknown>;
    expect(page).toMatchObject({ title: 'Festive lookbook', slug: '/festive-lookbook', status: 'Draft', kind: 'lookbook', theme: {}, description: null });
    expect(page['blocks']).toEqual(EVERY);
    expect((await anyone('/v1/site/pages/festive-lookbook')).statusCode).toBe(404);
    expect(await audit(id)).toEqual(['page.create']);
  });

  it('Publish keeps every section, the look and the search description, and the site reads them with no session', async () => {
    const theme = { accent: '#aa0000', bg: '#fffaf2', font: 'Serif' };
    const r = await as('boss', 'PUT', `/v1/admin/cms/page-designer/${id}`, {
      title: 'Festive lookbook 2026', slug: '/festive-lookbook', seo: 'Festive lookbook | CostumeAI Studio', description: 'Looks from the season.',
      theme, blocks: EVERY, status: 'Published',
    });
    expect(r.statusCode, r.body).toBe(200);
    const read = await anyone('/v1/site/pages/festive-lookbook');
    expect(read.statusCode).toBe(200);
    expect((read.json() as { page: Record<string, unknown> }).page).toMatchObject({
      title: 'Festive lookbook 2026', kind: 'lookbook', theme, description: 'Looks from the season.', blocks: EVERY,
    });
    expect(await audit(id)).toEqual(['page.create', 'page.publish']);
  });

  it('is listed in Content pages, a site page never is, and the sidebar counts the content pages', async () => {
    const list = (await as('boss', 'GET', '/v1/admin/cms/content-pages')).json() as { pages: { id: string; kind: string; status: string; title: string }[] };
    expect(list.pages.map((p) => p.id)).toEqual([id]);
    expect(list.pages[0]).toMatchObject({ kind: 'lookbook', status: 'Published', title: 'Festive lookbook 2026' });
    const counts = (await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, unknown> };
    expect(counts.counts['cpages']).toBe(1);
  });

  it('0169’s Save and publish keeps a designed page’s sections and its look', async () => {
    const r = await as('boss', 'PUT', `/v1/admin/cms/pages/${id}`, { title: 'Festive lookbook 2026', slug: '/festive-lookbook', seo: '', blocks: EVERY, status: 'Published' });
    expect(r.statusCode, r.body).toBe(200);
    const page = (await as('boss', 'GET', `/v1/admin/cms/page-designer/${id}`)).json() as Record<string, unknown>;
    expect(page['blocks']).toEqual(EVERY);
    expect(page['theme']).toEqual({ accent: '#aa0000', bg: '#fffaf2', font: 'Serif' });
  });

  it('Save draft takes it off the site', async () => {
    const r = await as('boss', 'PUT', `/v1/admin/cms/page-designer/${id}`, {
      title: 'Festive lookbook 2026', slug: '/festive-lookbook', seo: '', description: '', theme: {}, blocks: EVERY, status: 'Draft',
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((await anyone('/v1/site/pages/festive-lookbook')).statusCode).toBe(404);
  });

  it('Publish and Unpublish in Content pages put it on the site and take it off, each audited', async () => {
    expect((await as('boss', 'PATCH', `/v1/admin/cms/content-pages/${id}`, { status: 'Published' })).statusCode).toBe(200);
    expect((await anyone('/v1/site/pages/festive-lookbook')).statusCode).toBe(200);
    expect((await as('boss', 'PATCH', `/v1/admin/cms/content-pages/${id}`, { status: 'Draft' })).statusCode).toBe(200);
    expect((await anyone('/v1/site/pages/festive-lookbook')).statusCode).toBe(404);
    expect((await as('boss', 'PATCH', `/v1/admin/cms/content-pages/${id}`, { status: 'Live' })).statusCode).toBe(400);
    expect((await audit(id)).slice(-2)).toEqual(['page.publish', 'page.unpublish']);
  });

  it('Duplicate makes a draft beside it with a free address, twice over', async () => {
    const one = await as('boss', 'POST', `/v1/admin/cms/content-pages/${id}/duplicate`);
    expect(one.statusCode, one.body).toBe(201);
    const two = await as('boss', 'POST', `/v1/admin/cms/content-pages/${id}/duplicate`);
    const a = (await as('boss', 'GET', `/v1/admin/cms/page-designer/${(one.json() as { id: string }).id}`)).json() as Record<string, unknown>;
    const b = (await as('boss', 'GET', `/v1/admin/cms/page-designer/${(two.json() as { id: string }).id}`)).json() as Record<string, unknown>;
    expect(a).toMatchObject({ title: 'Festive lookbook 2026 (copy)', slug: '/festive-lookbook-copy', status: 'Draft', kind: 'lookbook', blocks: EVERY });
    expect(b).toMatchObject({ slug: '/festive-lookbook-copy-2', status: 'Draft' });
    expect(await audit((one.json() as { id: string }).id)).toEqual(['page.create']);
  });

  it('Delete removes a content page, and refuses a site page and a page that is not there', async () => {
    const copy = (await as('boss', 'POST', `/v1/admin/cms/content-pages/${id}/duplicate`)).json() as { id: string };
    const r = await as('boss', 'DELETE', `/v1/admin/cms/content-pages/${copy.id}`);
    expect(r.statusCode, r.body).toBe(200);
    expect((await as('boss', 'GET', `/v1/admin/cms/page-designer/${copy.id}`)).statusCode).toBe(404);
    expect(await audit(copy.id)).toEqual(['page.create', 'page.delete']);

    const [faq] = await owner<{ id: string }[]>`select id from cms_pages where slug = 'faq'`;
    const site = await as('boss', 'DELETE', `/v1/admin/cms/content-pages/${faq?.id ?? NOWHERE}`);
    expect(site.statusCode).toBe(400);
    expect(site.json()).toEqual({ error: 'A site page is taken off the site by unpublishing it, not deleted.' });
    expect((await as('boss', 'DELETE', `/v1/admin/cms/content-pages/${NOWHERE}`)).statusCode).toBe(404);
  });
});

describe('what the designer refuses, by sentence, keeping nothing', () => {
  let id = '';
  beforeAll(async () => {
    id = ((await as('boss', 'POST', '/v1/admin/cms/content-pages', { title: 'A guide', slug: 'a-guide', kind: 'guide', blocks: [] })).json() as { id: string }).id;
  });
  const put = (over: Record<string, unknown>) => as('boss', 'PUT', `/v1/admin/cms/page-designer/${id}`, {
    title: 'A guide', slug: '/a-guide', seo: '', description: '', theme: {}, blocks: [], status: 'Draft', ...over,
  });

  it.each([
    ['a colour that is not #rrggbb', { theme: { accent: 'red' } }, 'A colour is written #rrggbb.'],
    ['a colour smuggling a rule', { theme: { bg: '#ffffff;background:url(x)' } }, 'A colour is written #rrggbb.'],
    ['a font he does not offer', { theme: { font: 'Comic Sans' } }, 'Pick one of the page fonts.'],
    ['a key nobody draws', { theme: { shadow: '0 0 4px' } }, 'A page’s look is an accent colour, a background and a font.'],
    ['a section he shows as Coming soon', { blocks: [{ t: 'pricing', h: 'Plans', items: [] }] }, 'That section cannot be kept on a page.'],
    ['a spacer too small to see', { blocks: [{ t: 'spacer', px: 4 }] }, 'A spacer is 8 to 240 pixels high.'],
    ['a grid of something that is not a record', { blocks: [{ t: 'records', h: '', of: 'ds', ids: ['DS-1001'] }] }, 'A grid’s records are chosen from the list.'],
    ['a grid of a page that has no records', { blocks: [{ t: 'records', h: '', of: 'shop', ids: [] }] }, 'A grid shows Design Studio designs or Movie Merchandise products.'],
    ['the same record twice', { blocks: [{ t: 'records', h: '', of: 'merch', ids: [DESIGN, DESIGN] }] }, 'A record is in a grid once.'],
    ['a button that runs script', { blocks: [{ t: 'button', label: 'Go', link: 'javascript:alert(1)', align: 'center' }] },
      'A button link is an address on this site (starting with /), or an http, mailto or # link.'],
    ['a button off to the side of nowhere', { blocks: [{ t: 'button', label: 'Go', link: '/', align: 'middle' }] }, 'A button sits in the centre, on the left or on the right.'],
    ['a description past 300 characters', { description: 'x'.repeat(301) }, 'A page is a title, an address, a search title and description, and a status.'],
  ] as [string, Record<string, unknown>, string][])('refuses %s', async (_what, over, error) => {
    const r = await put(over);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error });
    const page = (await as('boss', 'GET', `/v1/admin/cms/page-designer/${id}`)).json() as Record<string, unknown>;
    expect(page['theme']).toEqual({});
    expect(page['blocks']).toEqual([]);
  });

  it('refuses a kind of page he does not have, and makes nothing', async () => {
    const before = (await owner<{ n: number }[]>`select count(*)::int as n from cms_pages`)[0]?.n;
    const r = await as('boss', 'POST', '/v1/admin/cms/content-pages', { title: 'A blog', slug: '', kind: 'blog', blocks: [] });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Pick an article, a lookbook or a guide.' });
    expect((await owner<{ n: number }[]>`select count(*)::int as n from cms_pages`)[0]?.n).toBe(before);
  });
});

describe('who may design pages', () => {
  it.each(['analyst', 'member'] as const)('an admin without Content, and a member, are refused: %s', async (who) => {
    const [faq] = await owner<{ id: string }[]>`select id from cms_pages where slug = 'faq'`;
    const page = faq?.id ?? NOWHERE;
    const calls = [
      await as(who, 'GET', '/v1/admin/cms/content-pages'),
      await as(who, 'POST', '/v1/admin/cms/content-pages', { title: 'Nope', slug: '', kind: 'article', blocks: [] }),
      await as(who, 'GET', `/v1/admin/cms/page-designer/${page}`),
      await as(who, 'PUT', `/v1/admin/cms/page-designer/${page}`, { title: 'FAQ', slug: '/faq', seo: '', description: '', theme: {}, blocks: [], status: 'Draft' }),
      await as(who, 'POST', `/v1/admin/cms/content-pages/${page}/duplicate`),
      await as(who, 'PATCH', `/v1/admin/cms/content-pages/${page}`, { status: 'Published' }),
      await as(who, 'DELETE', `/v1/admin/cms/content-pages/${page}`),
    ];
    expect(calls.map((c) => c.statusCode)).toEqual([403, 403, 403, 403, 403, 403, 403]);
  });
});
