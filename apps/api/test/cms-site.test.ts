/**
 * SIR'S MENUS AND PAGES, AND THE SITE THAT READS THEM (0169; routes/cms-site.ts).
 *
 * Pinned, each by its effect where the site reads it:
 *   - menus: the code's menus are stored once (a second sync adds nothing);
 *     hiding, renaming, moving and deleting show in the site's read, which
 *     needs no session; a deleted code item stays gone; an item the admin
 *     adds shows only once its page is published;
 *   - pages: his list is seeded as drafts with his sections; a draft is not
 *     public; publishing from his editor makes it public and each read counts
 *     one view; a section that is not his, or a `javascript:` link, is
 *     refused by sentence; his ensurePage finds by title, then by part of it,
 *     then makes a draft; formatting beside a text is stored, the page list
 *     reads the words derived from it, and Settings keeps it only while the
 *     words stand (0204);
 *   - banners: his five are seeded off; switching one on puts it on the
 *     Consult us read; a new one takes his next colour;
 *   - announcements: a member sees the ones switched on, each dismissable by
 *     that person only; the console's older routes act on the same list;
 *   - one audit row per act, and an admin whose role lacks Content refused.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const STUDIO = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'analyst' | 'member' | 'other', { id: string; org: string }> = {
  boss: { id: '', org: HOME }, analyst: { id: '', org: HOME }, member: { id: '', org: STUDIO }, other: { id: '', org: STUDIO },
};
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
/** The site's reads: no token, no organisation. */
const anyone = (url: string) => app.inject({ method: 'GET', url });
const audits = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n ?? '-1');
const lastAudit = async (): Promise<{ action: string; target_kind: string; target_id: string; reason: string | null }> =>
  (await owner<{ action: string; target_kind: string; target_id: string; reason: string | null }[]>`
    select action, target_kind, target_id, reason from admin_audit order by created_at desc, id desc limit 1`)[0] ?? { action: '', target_kind: '', target_id: '', reason: null };

interface Row { id: string; menu: string; parentId: string | null; key: string | null; label: string | null; shown: boolean; pageId: string | null }
interface PageRow { id: string; title: string; slug: string; status: string; views: number; author: string; content: string | null }
interface Site { menus: Row[]; pages: PageRow[]; banners: { id: string; title: string; text: string; tint: string; on: boolean }[]; notices: { id: string; title: string; kind: string; on: boolean }[] }
interface PublicRow { id: string; key: string | null; label: string | null; hidden: boolean; href: string | null }
interface PublicMenus { top: PublicRow[]; utility: PublicRow[]; side: (PublicRow & { items: PublicRow[] })[] }

const site = async (): Promise<Site> => (await as('boss', 'GET', '/v1/admin/cms/site')).json() as Site;
const menus = async (): Promise<PublicMenus> => (await anyone('/v1/site/menus')).json() as PublicMenus;
const rowOf = (s: Site, menu: string, key: string): Row => {
  const r = s.menus.find((m) => m.menu === menu && m.key === key);
  if (r === undefined) throw new Error(`no ${menu} row for ${key}`);
  return r;
};
const pageOf = (s: Site, title: string): PageRow => {
  const p = s.pages.find((x) => x.title === title);
  if (p === undefined) throw new Error(`no page called ${title}`);
  return p;
};

/** A slice of the code's menus, as the Menus page sends it (keys only). */
const CATALOGUE = {
  top: ['abt', 'des', 'rs', 'con'],
  utility: ['support', 'notepad'],
  side: [{ key: 'my-space', items: ['projects', 'characters'] }, { key: 'components', items: ['components-garments'] }],
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Indigo Thread Studio')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['member', false], ['other', false]] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@site.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${k === 'member' ? 'owner' : 'designer'})`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${who.analyst.id}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('his menus over the code’s', () => {
  it('nothing is stored until the Menus page first sends the code’s menus, and the site reads that with no session', async () => {
    const r = await anyone('/v1/site/menus');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ top: [], utility: [], side: [] });
  });

  it('a sync stores each code key once, in the code’s order, with one audit row; a second adds nothing and audits nothing', async () => {
    const before = await audits();
    const first = await as('boss', 'POST', '/v1/admin/cms/menus/sync', CATALOGUE);
    expect(first.json()).toEqual({ added: 11 });
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'menu_item.sync', target_kind: 'menu_item', target_id: 'menus' });
    expect((await as('boss', 'POST', '/v1/admin/cms/menus/sync', CATALOGUE)).json()).toEqual({ added: 0 });
    expect(await audits()).toBe(before + 1);
    const m = await menus();
    expect(m.top.map((x) => [x.key, x.hidden, x.label])).toEqual([['abt', false, null], ['des', false, null], ['rs', false, null], ['con', false, null]]);
    expect(m.utility.map((x) => x.key)).toEqual(['support', 'notepad']);
    expect(m.side.map((g) => [g.key, g.items.map((i) => i.key)])).toEqual([['my-space', ['projects', 'characters']], ['components', ['components-garments']]]);
  });

  it('refuses a catalogue that is not keys', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/menus/sync', { top: ['About us'] });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Send the menus as the code has them.' });
  });

  it('hiding, renaming and moving show in the site’s read, each audited once', async () => {
    const s = await site();
    const before = await audits();
    expect((await as('boss', 'PATCH', `/v1/admin/cms/menus/${rowOf(s, 'top', 'des').id}`, { shown: false })).statusCode).toBe(200);
    expect((await as('boss', 'PATCH', `/v1/admin/cms/menus/${rowOf(s, 'top', 'con').id}`, { label: 'Talk to us' })).statusCode).toBe(200);
    expect((await as('boss', 'PATCH', `/v1/admin/cms/menus/${rowOf(s, 'top', 'con').id}`, { move: -1 })).statusCode).toBe(200);
    expect(await audits()).toBe(before + 3);
    const m = await menus();
    expect(m.top.map((x) => [x.key, x.hidden, x.label])).toEqual([['abt', false, null], ['des', true, null], ['con', false, 'Talk to us'], ['rs', false, null]]);
    // At the top of its list, ↑ moves nothing and writes nothing.
    const at = await audits();
    expect((await as('boss', 'PATCH', `/v1/admin/cms/menus/${rowOf(s, 'top', 'abt').id}`, { move: -1 })).statusCode).toBe(200);
    expect(await audits()).toBe(at);
  });

  it('a hidden item says only that it is hidden: its label is not given to the public', async () => {
    const s = await site();
    await as('boss', 'PATCH', `/v1/admin/cms/menus/${rowOf(s, 'top', 'des').id}`, { label: 'Secret launch' });
    const des = (await menus()).top.find((x) => x.key === 'des');
    expect(des).toMatchObject({ hidden: true, label: null });
  });

  it('a deleted code item stays gone: off his list, hidden to the site, and never re-added by a sync', async () => {
    const s = await site();
    const abt = rowOf(s, 'top', 'abt');
    expect((await as('boss', 'DELETE', `/v1/admin/cms/menus/${abt.id}`)).statusCode).toBe(200);
    expect(await lastAudit()).toMatchObject({ action: 'menu_item.delete', target_id: abt.id });
    expect((await site()).menus.some((m) => m.id === abt.id)).toBe(false);
    expect((await menus()).top.find((x) => x.key === 'abt')).toMatchObject({ hidden: true });
    expect((await as('boss', 'POST', '/v1/admin/cms/menus/sync', CATALOGUE)).json()).toEqual({ added: 0 });
    // A second delete of the same item finds nothing.
    expect((await as('boss', 'DELETE', `/v1/admin/cms/menus/${abt.id}`)).json()).toEqual({ error: 'There is no such menu item.' });
  });

  it('an added item shows on the site only once the page it opens is published', async () => {
    const add = await as('boss', 'POST', '/v1/admin/cms/menus', { menu: 'top', label: 'Lookbook' });
    expect(add.statusCode).toBe(201);
    const itemId = (add.json() as { id: string }).id;
    expect((await menus()).top.some((x) => x.id === itemId)).toBe(false);
    const open = await as('boss', 'POST', '/v1/admin/cms/pages/open', { title: 'Lookbook', itemId });
    const pageId = (open.json() as { id: string }).id;
    const s = await site();
    expect(pageOf(s, 'Lookbook')).toMatchObject({ id: pageId, slug: '/lookbook', status: 'Draft' });
    expect(s.menus.find((m) => m.id === itemId)?.pageId).toBe(pageId);
    expect((await menus()).top.some((x) => x.id === itemId)).toBe(false);
    expect((await as('boss', 'PATCH', `/v1/admin/cms/pages/${pageId}`, { status: 'Published' })).statusCode).toBe(200);
    expect((await menus()).top.find((x) => x.id === itemId)).toEqual({ id: itemId, key: null, label: 'Lookbook', hidden: false, href: '/p/lookbook' });
    // Opening its page again opens the SAME page, by the link, not by the title.
    await as('boss', 'PATCH', `/v1/admin/cms/menus/${itemId}`, { label: 'Look book' });
    expect(((await as('boss', 'POST', '/v1/admin/cms/pages/open', { title: 'Look book', itemId })).json() as { id: string }).id).toBe(pageId);
  });

  it('a group and an item under it; deleting an added group takes its items with it', async () => {
    const g = ((await as('boss', 'POST', '/v1/admin/cms/menus', { menu: 'side', label: 'Press' })).json() as { id: string }).id;
    const i = await as('boss', 'POST', '/v1/admin/cms/menus', { menu: 'side', parentId: g, label: 'Press kit' });
    expect(i.statusCode).toBe(201);
    const item = (i.json() as { id: string }).id;
    expect((await site()).menus.find((m) => m.id === item)).toMatchObject({ parentId: g, label: 'Press kit', key: null });
    expect((await as('boss', 'POST', '/v1/admin/cms/menus', { menu: 'top', parentId: g, label: 'Nope' })).json()).toEqual({ error: 'Only the side menu has groups.' });
    await as('boss', 'DELETE', `/v1/admin/cms/menus/${g}`);
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_menu_items where id in (${g}, ${item})`)[0]?.n)).toBe(0);
  });

  it('refuses a blank name, and an admin whose role lacks Content', async () => {
    expect((await as('boss', 'POST', '/v1/admin/cms/menus', { menu: 'utility', label: '   ' })).json()).toEqual({ error: 'Add a name' });
    const r = await as('analyst', 'GET', '/v1/admin/cms/site');
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ error: 'Your admin role does not include Content.' });
    expect((await as('analyst', 'POST', '/v1/admin/cms/menus', { menu: 'top', label: 'Mine' })).statusCode).toBe(403);
  });
});

describe('his pages', () => {
  const blocksOf = async (id: string): Promise<{ t: string; title?: string; body?: string; h?: string }[]> =>
    ((await as('boss', 'GET', `/v1/admin/cms/pages/${id}`)).json() as { blocks: { t: string; title?: string; body?: string; h?: string }[] }).blocks;

  it('his list is seeded as drafts, About us with the copy he wrote, and none of it is public', async () => {
    const s = await site();
    // His 25 (0169), and the Fashion Law Library's page (0230) so Live editing can open it: all drafts.
    const seeded = s.pages.filter((p) => p.title !== 'Lookbook');
    expect(seeded).toHaveLength(26);
    expect(pageOf(s, 'Fashion law library').slug).toBe('/fashion-law');
    expect(new Set(seeded.map((p) => p.status))).toEqual(new Set(['Draft']));
    const about = pageOf(s, 'About us');
    expect(about.slug).toBe('/about-us');
    const blocks = await blocksOf(about.id);
    expect(blocks.map((b) => b.t)).toEqual(['hero', 'text', 'image', 'cards', 'cards', 'faq', 'cta']);
    expect(blocks[0]?.title).toBe('Costume design, planned like a production');
    expect((await anyone('/v1/site/pages/about-us')).statusCode).toBe(404);
  });

  it('Save and publish makes it public; every read is one view; Save as draft takes it down; each save audited', async () => {
    const about = pageOf(await site(), 'About us');
    const blocks = await blocksOf(about.id);
    const edited = blocks.map((b) => (b.t === 'text' ? { ...b, body: 'We plan costumes the way a production plans its shoot.' } : b));
    const save = (status: string) => as('boss', 'PUT', `/v1/admin/cms/pages/${about.id}`, { title: 'About us', slug: '/about-us', seo: 'About us | CostumeAI Studio', blocks: edited, status });
    expect((await save('Published')).statusCode).toBe(200);
    expect(await lastAudit()).toMatchObject({ action: 'page.publish', target_kind: 'page', target_id: about.id });
    const views = async (): Promise<number> => Number((await owner<{ n: string }[]>`select views::text as n from cms_pages where id = ${about.id}`)[0]?.n);
    const v0 = await views();
    const r = await anyone('/v1/site/pages/about-us');
    expect(r.statusCode).toBe(200);
    const page = (r.json() as { page: { title: string; blocks: { t: string; body?: string }[] } }).page;
    expect(page.title).toBe('About us');
    expect(page.blocks.find((b) => b.t === 'text')?.body).toBe('We plan costumes the way a production plans its shoot.');
    // Stored as a list of section objects, not as a string holding them.
    expect((await owner<{ t: string; first: string }[]>`select jsonb_typeof(blocks) as t, jsonb_typeof(blocks -> 0) as first from cms_pages where id = ${about.id}`)[0])
      .toEqual({ t: 'array', first: 'object' });
    await anyone('/v1/site/pages/about-us');
    expect(await views()).toBe(v0 + 2);
    expect((await save('Draft')).statusCode).toBe(200);
    expect(await lastAudit()).toMatchObject({ action: 'page.draft' });
    expect((await anyone('/v1/site/pages/about-us')).statusCode).toBe(404);
    expect(await views()).toBe(v0 + 2);
  });

  it('refuses a section that is not his, a javascript: link, an image held in the page, and another page’s address', async () => {
    const p = pageOf(await site(), 'FAQ');
    const put = (blocks: unknown[], slug = '/faq') => as('boss', 'PUT', `/v1/admin/cms/pages/${p.id}`, { title: 'FAQ', slug, seo: '', blocks, status: 'Draft' });
    expect((await put([{ t: 'video', src: 'x' }])).json()).toEqual({ error: 'That section cannot be kept on a page.' });
    expect((await put([{ t: 'cta', h: 'Go', btn: 'Go', link: 'javascript:alert(1)' }])).json())
      .toEqual({ error: 'A button link is an address on this site (starting with /), or an http, mailto or # link.' });
    expect((await put([{ t: 'image', img: 'data:image/png;base64,AAAA', cap: '' }])).json()).toEqual({ error: 'An image is a picture stored here, or an http address.' });
    expect((await put([{ t: 'text', h: 'Q', body: 'A' }], '/innovations')).json()).toEqual({ error: 'Another page already uses the address /innovations.' });
  });

  it('New page: its address from the title, his starter sections, and his Content as its text', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/pages', { title: 'Wardrobe care', slug: '/', status: 'Draft', content: 'Steam, never press, a silk lehenga.' });
    expect(r.statusCode).toBe(201);
    const id = (r.json() as { id: string }).id;
    const p = (await site()).pages.find((x) => x.id === id);
    expect(p).toMatchObject({ title: 'Wardrobe care', slug: '/wardrobe-care', status: 'Draft', author: 'Person boss', content: 'Steam, never press, a silk lehenga.' });
    expect((await blocksOf(id)).map((b) => b.t)).toEqual(['hero', 'text', 'cta']);
    expect((await as('boss', 'POST', '/v1/admin/cms/pages', { title: '  ', slug: '/x', status: 'Draft', content: '' })).json()).toEqual({ error: 'Add a title' });
  });

  it('Settings changes the title, address, status and text; Publish and Unpublish move it; each audited', async () => {
    const p = pageOf(await site(), 'Wardrobe care');
    expect((await as('boss', 'PATCH', `/v1/admin/cms/pages/${p.id}`, { title: 'Caring for costumes', slug: 'costume-care', status: 'Draft', content: 'Hang, do not fold.' })).statusCode).toBe(200);
    expect(await lastAudit()).toMatchObject({ action: 'page.edit', target_id: p.id });
    expect((await site()).pages.find((x) => x.id === p.id)).toMatchObject({ title: 'Caring for costumes', slug: '/costume-care', content: 'Hang, do not fold.' });
    await as('boss', 'PATCH', `/v1/admin/cms/pages/${p.id}`, { status: 'Published' });
    expect(await lastAudit()).toMatchObject({ action: 'page.publish' });
    expect((await anyone('/v1/site/pages/costume-care')).statusCode).toBe(200);
    await as('boss', 'PATCH', `/v1/admin/cms/pages/${p.id}`, { status: 'Draft' });
    expect(await lastAudit()).toMatchObject({ action: 'page.unpublish' });
    expect((await anyone('/v1/site/pages/costume-care')).statusCode).toBe(404);
  });

  it('formatting is stored beside the words, the page list reads the derived words, and Settings keeps it only while the words stand', async () => {
    const p = pageOf(await site(), 'Caring for costumes');
    const rich = [
      { t: 'p', runs: [{ text: 'Hang, ' }, { text: 'never', b: true, font: 'serif' }, { text: ' fold.' }] },
      { t: 'ul', items: [[{ text: 'Silk' }], [{ text: 'Velvet', i: true }]] },
    ];
    const words = 'Hang, never fold.\nSilk\nVelvet';
    const blocks = (await blocksOf(p.id)).map((b) => (b.t === 'text' ? { ...b, body: 'the client’s words, not used', bodyRich: rich } : b));
    const put = await as('boss', 'PUT', `/v1/admin/cms/pages/${p.id}`, { title: 'Caring for costumes', slug: '/costume-care', seo: '', blocks, status: 'Draft' });
    expect(put.statusCode).toBe(200);
    const stored = async (): Promise<{ body: string; rich: unknown }> =>
      (await owner<{ body: string; rich: unknown }[]>`
        select b ->> 'body' as body, b -> 'bodyRich' as rich from cms_pages, jsonb_array_elements(blocks) b where id = ${p.id} and b ->> 't' = 'text'`)[0]
        ?? { body: '-', rich: '-' };
    expect(await stored()).toEqual({ body: words, rich });
    expect((await site()).pages.find((x) => x.id === p.id)?.content).toBe(words);

    // Settings sends the Content back as it read it: the section is untouched, formatting and all.
    const settings = (content: string) => as('boss', 'PATCH', `/v1/admin/cms/pages/${p.id}`, { title: 'Caring for costumes', slug: 'costume-care', status: 'Draft', content });
    expect((await settings(words)).statusCode).toBe(200);
    expect(await stored()).toEqual({ body: words, rich });
    // New words from Settings are plain: the old formatting described the old words, so it goes with them.
    expect((await settings('Hang, do not fold.')).statusCode).toBe(200);
    expect(await stored()).toEqual({ body: 'Hang, do not fold.', rich: null });

    expect((await as('boss', 'PUT', `/v1/admin/cms/pages/${p.id}`, { title: 'Caring for costumes', slug: '/costume-care', seo: '', status: 'Draft',
      blocks: [{ t: 'text', h: '', body: '', bodyRich: [{ t: 'p', runs: [{ text: 'x', href: 'javascript:alert(1)' }] }] }] })).json())
      .toEqual({ error: 'A link is an address on this site (starting with /), or an http, mailto or # link.' });
  });

  it('his ensurePage: the exact title, else the first title containing it, else a new draft with his sections', async () => {
    const s = await site();
    const open = async (title: string): Promise<string> => ((await as('boss', 'POST', '/v1/admin/cms/pages/open', { title })).json() as { id: string }).id;
    expect(await open('about us')).toBe(pageOf(s, 'About us').id);
    expect(await open('Design Studio')).toBe(pageOf(s, 'Design Studio landing').id);
    const before = (await site()).pages.length;
    const made = await open('Projects');
    expect(await lastAudit()).toMatchObject({ action: 'page.create', target_id: made });
    const after = await site();
    expect(after.pages).toHaveLength(before + 1);
    expect(after.pages.find((x) => x.id === made)).toMatchObject({ title: 'Projects', slug: '/projects', status: 'Draft' });
  });

  it('the top bar’s search finds a page by title', async () => {
    const hits = ((await as('boss', 'GET', '/v1/admin/cms/search?q=Innovat')).json() as { hits: { kind: string; page: string; title: string; sub: string }[] }).hits;
    expect(hits.filter((h) => h.kind === 'Pages')).toEqual([expect.objectContaining({ page: 'menus', title: 'Innovations', sub: '/innovations' })]);
  });
});

describe('his Consult us banners', () => {
  it('his five are seeded off, so the Consult us read is empty until one is switched on', async () => {
    const s = await site();
    expect(s.banners.map((b) => [b.title, b.on])).toEqual([
      ['Plan and execute a movie project', false], ['Every character, every scene', false], ['Budgets that stay on track', false],
      ['Live updates, every step', false], ['Confidential by design', false]]);
    expect((await anyone('/v1/site/banners')).json()).toEqual({ banners: [] });
    const first = s.banners[0];
    if (first === undefined) throw new Error('impossible: five seeded banners');
    await as('boss', 'PATCH', `/v1/admin/cms/banners/${first.id}`, { shown: true });
    expect(await lastAudit()).toMatchObject({ action: 'banner.show', target_id: first.id });
    expect((await anyone('/v1/site/banners')).json()).toEqual({ banners: [{ id: first.id, title: first.title, text: first.text, tint: '#8b6cf0' }] });
  });

  it('a new banner takes his next colour and shows; edit, move and delete each write once', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/banners', { title: 'Fittings at your studio', text: 'Our tailors come to you.' });
    expect(r.statusCode).toBe(201);
    const id = (r.json() as { id: string }).id;
    expect((await site()).banners.find((b) => b.id === id)).toMatchObject({ tint: '#b24fc4', on: true });
    const before = await audits();
    await as('boss', 'PATCH', `/v1/admin/cms/banners/${id}`, { title: 'Fittings where you shoot', text: 'Our tailors come to you.' });
    await as('boss', 'PATCH', `/v1/admin/cms/banners/${id}`, { move: -1 });
    expect(await audits()).toBe(before + 2);
    const shown = ((await anyone('/v1/site/banners')).json() as { banners: { id: string; title: string }[] }).banners;
    expect(shown.map((b) => b.title)).toEqual(['Plan and execute a movie project', 'Fittings where you shoot']);
    await as('boss', 'DELETE', `/v1/admin/cms/banners/${id}`);
    expect(await lastAudit()).toMatchObject({ action: 'banner.delete', target_id: id });
    expect((await site()).banners.some((b) => b.id === id)).toBe(false);
    expect((await as('boss', 'POST', '/v1/admin/cms/banners', { title: '', text: '' })).json()).toEqual({ error: 'Add a headline' });
  });
});

describe('his announcements, at the top of the Studio', () => {
  interface Seen { announcement: { id: string; text: string; dismissed: boolean } | null; announcements: { id: string; title: string; kind: string; dismissed: boolean }[] }
  const seen = async (k: 'member' | 'other'): Promise<Seen> => (await as(k, 'GET', '/v1/announcement')).json() as Seen;

  it('none of his four samples is seeded', async () => {
    expect((await site()).notices).toEqual([]);
    expect((await seen('member')).announcements).toEqual([]);
  });

  it('a new one shows to every member at the top; one person’s dismissal is theirs alone', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/notices', { title: 'New: Consult us', text: 'Design a movie project is live', kind: 'New' });
    expect(r.statusCode).toBe(201);
    const id = (r.json() as { id: string }).id;
    expect(await lastAudit()).toMatchObject({ action: 'notice.create', target_id: id, reason: null });
    expect((await seen('member')).announcements).toEqual([{ id, title: 'New: Consult us', text: 'Design a movie project is live', kind: 'New', dismissed: false }]);
    expect((await as('member', 'POST', '/v1/announcement/dismiss', { id })).statusCode).toBe(200);
    // Stored as a list of ids, not as a string holding one.
    expect((await owner<{ t: string; v: unknown }[]>`select jsonb_typeof(value) as t, value as v from user_preferences
      where user_id = ${who.member.id} and key = 'announcement.dismissed'`)[0]).toEqual({ t: 'array', v: [id] });
    expect((await seen('member')).announcements[0]?.dismissed).toBe(true);
    expect((await seen('other')).announcements[0]?.dismissed).toBe(false);
  });

  it('switched off it is gone for everyone; a second one is listed above the first', async () => {
    const first = (await site()).notices[0];
    if (first === undefined) throw new Error('impossible: one notice made above');
    const second = ((await as('boss', 'POST', '/v1/admin/cms/notices', { title: 'Beta: Size Universe', text: '', kind: 'Beta' })).json() as { id: string }).id;
    expect((await seen('other')).announcements.map((a) => a.id)).toEqual([second, first.id]);
    await as('boss', 'PATCH', `/v1/admin/cms/notices/${second}`, { shown: false });
    expect(await lastAudit()).toMatchObject({ action: 'notice.hide' });
    expect((await seen('other')).announcements.map((a) => a.id)).toEqual([first.id]);
    expect((await as('boss', 'POST', '/v1/admin/cms/notices', { title: 'x', text: '', kind: 'Warning' })).json()).toEqual({ error: 'Pick Info, New, Promo or Beta.' });
  });

  it('a dismissal stored before the list (one id, not a list) still counts', async () => {
    const id = ((await as('boss', 'POST', '/v1/admin/cms/notices', { title: 'Scheduled work', text: '', kind: 'Info' })).json() as { id: string }).id;
    await owner`insert into user_preferences (org_id, user_id, key, value, created_by)
      values (${STUDIO}, ${who.other.id}, 'announcement.dismissed', ${owner.json(id)}, ${who.other.id})
      on conflict (org_id, user_id, key) do update set value = excluded.value`;
    expect((await seen('other')).announcements.find((a) => a.id === id)?.dismissed).toBe(true);
    await as('boss', 'DELETE', `/v1/admin/cms/notices/${id}`);
    expect(await lastAudit()).toMatchObject({ action: 'notice.delete', target_id: id });
  });

  it('the console’s older routes act on the same list: PUT adds one inside its dates, with its reason; DELETE switches them all off', async () => {
    const put = await as('boss', 'PUT', '/v1/admin/announcement', { text: 'Maintenance on Sunday', level: 'warning', from: '2026-01-01', until: '2099-12-31', reason: 'Planned maintenance' });
    expect(put.statusCode).toBe(200);
    const id = (put.json() as { announcement: { id: string } }).announcement.id;
    expect(await lastAudit()).toMatchObject({ action: 'notice.create', target_id: id, reason: 'Planned maintenance' });
    expect((await seen('member')).announcement).toMatchObject({ id, text: 'Maintenance on Sunday', dismissed: false });
    expect(((await as('boss', 'GET', '/v1/admin/announcement')).json() as { announcement: { id: string } }).announcement.id).toBe(id);
    // Back-dated: kept in his list, shown to nobody.
    const old = ((await as('boss', 'PUT', '/v1/admin/announcement', { text: 'Old news', level: 'info', from: '2020-01-01', until: '2020-01-02', reason: 'Back-dated' })).json() as { announcement: { id: string } }).announcement.id;
    expect((await site()).notices.some((n) => n.id === old)).toBe(true);
    expect((await seen('member')).announcements.some((a) => a.id === old)).toBe(false);
    expect((await as('boss', 'DELETE', '/v1/admin/announcement?reason=Maintenance%20done')).statusCode).toBe(200);
    expect(await lastAudit()).toMatchObject({ action: 'notice.clear', reason: 'Maintenance done' });
    expect((await seen('member')).announcements).toEqual([]);
    expect((await site()).notices.every((n) => !n.on)).toBe(true);
  });
});
