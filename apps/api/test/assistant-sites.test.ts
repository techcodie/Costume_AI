/**
 * ONE ASSISTANT, MANY WEBSITES (0242; routes/assistant-sites.ts; assistant/contract.ts).
 *
 * Pinned, each by what an admin, a website's visitor or a website's server would see:
 *   - this app is the first website, "Costume AI", and every admin call without `?website=` is still about it;
 *   - a second website is added with its own settings, lane, page and library, and its secret key is shown once and
 *     never again (only its last four characters);
 *   - a website's tabs (`?website=`) change only that website, and a menu of one website cannot be ticked on another;
 *   - the public API refuses a website with nothing published, and answers its latest version once it is;
 *   - a browser is answered for the website's own origins (with CORS for them alone) and this app, and refused for
 *     any other; a server with the key is answered, a wrong or old key is not;
 *   - the website's answers come from its library and never from this app's, and the reverse;
 *   - links in an answer and the contact page are on the website's own address;
 *   - publishing the same setup twice is refused; the library is live between versions;
 *   - a paused website, and one past its questions for the day, are refused;
 *   - a pasted site map becomes rows compared with the menus by link and path; ticked rows become menus once;
 *   - the server fetches a sitemap.xml through robots.txt and a redirect on the same host, and refuses one that
 *     moves to another host.
 *
 * Every website, address and library text here is invented for the test.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type {
  AssistantAdminState, AssistantMenusImported, AssistantPublished, AssistantReply, AssistantSiteMap, AssistantSiteReply,
  AssistantSiteSettings, AssistantVersion, AssistantWebsite, AssistantWebsiteKeyed,
} from '../src/assistant/contract.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME_ORG = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';
const BASE = '/v1/admin/cms/assistant';
const SHOP = 'https://shop.example.com';
const SHOP_DEV = 'http://localhost:4599';
const ELSEWHERE = 'https://elsewhere.example.org';

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
let fake: http.Server;
let fakeOrigin = '';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: boss })}`, 'x-org-id': HOME_ORG },
  ...(payload === undefined ? {} : { payload }),
});
const state = async (website?: string): Promise<AssistantAdminState> => {
  const r = await as('GET', website === undefined ? BASE : `${BASE}?website=${website}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantAdminState;
};
/** A website's public call, from a browser on `origin`, or from a server with `key`. */
const visit = (method: 'GET' | 'POST' | 'OPTIONS', url: string, from: { origin?: string; key?: string; sameOrigin?: boolean }, payload?: Record<string, unknown>) =>
  app.inject({
    method, url,
    headers: {
      ...(from.origin === undefined ? {} : { origin: from.origin }),
      ...(from.key === undefined ? {} : { authorization: `Bearer ${from.key}` }),
      ...(from.sameOrigin === true ? { 'sec-fetch-site': 'same-origin' } : {}),
      ...(method === 'OPTIONS' ? { 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } : {}),
    },
    ...(payload === undefined ? {} : { payload }),
  });

let shop: AssistantWebsite;
let shopKey = '';
let shopProject = '';
let homeProject = '';

/** Invented words: no question here matches them unless it asks for them. */
const SHOP_NOTE = 'Trailglide sneakers run half a size small, so order half a size up.';
const SHOP_NOTE_2 = 'Parcels to the hills arrive in four working days.';
const HOME_NOTE = 'Velvetine drapes best when cut on the bias for a gown.';

beforeAll(async () => {
  fake = http.createServer((req, res) => {
    const host = String(req.headers['x-original-host'] ?? '');
    const path = req.url ?? '/';
    if (host === 'shop.example.com' && path === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('User-agent: *\nDisallow: /private\n\nSitemap: https://shop.example.com/maps/site.xml\nSitemap: https://other.example.net/map.xml\n');
    } else if (host === 'shop.example.com' && path === '/maps/site.xml') {
      res.writeHead(301, { location: '/maps/site-2.xml' });
      res.end();
    } else if (host === 'shop.example.com' && path === '/maps/site-2.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      res.end(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://shop.example.com/</loc></url>
        <url><loc>https://shop.example.com/sneakers/trail</loc></url>
        <url><loc><![CDATA[https://shop.example.com/delivery?zone=hills&x=1]]></loc></url>
        <url><loc>https://shop.example.com/cart</loc></url>
        <url><loc>https://elsewhere.example.org/sneakers</loc></url>
      </urlset>`);
    } else if (host === 'elsewhere.example.org' && path === '/sitemap.xml') {
      res.writeHead(302, { location: 'https://attacker.example.net/sitemap.xml' });
      res.end();
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', resolve));
  fakeOrigin = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME_ORG}, ${HOME_ORG}, 'Platform Home')`;
  boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('boss@sites.test', 'Person boss', true, now(), 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME_ORG}, ${boss}::uuid, 'designer')`;
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 },
    publicUrl: 'https://studio.example', moodboards: { ...readMoodboardConfig({}), fetchTestOrigin: new URL(fakeOrigin) },
  });
  await app.ready();
  homeProject = (await state()).projects[0]?.id ?? '';
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await new Promise<void>((resolve) => { fake?.close(() => resolve()); });
});

describe('websites in the admin', () => {
  it('this app is the first website, and a call without ?website= is about it', async () => {
    const s = await state();
    expect(s.website).toMatchObject({ name: 'Costume AI', home: true, address: null, origins: [], status: 'active', version: null, changed: true });
    expect(s.websites.map((w) => w.name)).toEqual(['Costume AI']);
    expect(s.appAddress).toBe('https://studio.example');
    expect(s.projects.map((p) => p.name)).toEqual(['CostumeAI Studio']);
    expect(s.menus).toHaveLength(9);
    // The same state, asked for by its id.
    expect((await state(s.website.id)).menus.map((m) => m.id)).toEqual(s.menus.map((m) => m.id));
    expect((await as('GET', `${BASE}?website=not-an-id`)).statusCode).toBe(404);
    expect((await as('GET', `${BASE}?website=00000000-0000-4000-8000-000000000000`)).statusCode).toBe(404);
  });

  it('adds a website with its own setup, and shows its secret key once', async () => {
    const r = await as('POST', `${BASE}/websites`, { name: 'Sample shop', address: 'https://Shop.example.com/', origins: [SHOP, SHOP_DEV] });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.headers['cache-control']).toBe('no-store');
    const made = r.json() as AssistantWebsiteKeyed;
    shop = made.website;
    shopKey = made.key;
    expect(shopKey).toMatch(/^site_key_[A-Za-z0-9_-]{43}$/);
    expect(shop).toMatchObject({ name: 'Sample shop', address: SHOP, origins: [SHOP, SHOP_DEV], home: false, keyHint: shopKey.slice(-4), version: null });
    expect(shop.publicId).toMatch(/^site_[0-9a-f]{32}$/);
    const s = await state(shop.id);
    expect(s.settings).toMatchObject({ bot: 'Sample shop assistant', contactHref: '/', onSite: true });
    expect(s.lanes.map((l) => [l.name, l.everything])).toEqual([['Ask anything', true]]);
    expect(s.pages.map((p) => p.match)).toEqual(['/']);
    expect(s.menus).toEqual([]);
    expect(s.projects.map((p) => p.name)).toEqual(['Sample shop']);
    shopProject = s.projects[0]?.id ?? '';
    // The key is never read back, in any form but its last four characters.
    const everything = JSON.stringify(await state(shop.id)) + JSON.stringify(await state());
    expect(everything).not.toContain(shopKey);
    const [row] = await owner<{ key_hash: string }[]>`select key_hash from assistant_websites where id = ${shop.id}::uuid`;
    expect(everything).not.toContain(row?.key_hash ?? 'missing');
    // A second website of the same name, an address with a path, and an http address off this machine are refused.
    expect((await as('POST', `${BASE}/websites`, { name: 'sample SHOP', address: ELSEWHERE, origins: [] })).statusCode).toBe(409);
    expect((await as('POST', `${BASE}/websites`, { name: 'Pathed', address: `${ELSEWHERE}/shop`, origins: [] })).statusCode).toBe(400);
    expect((await as('POST', `${BASE}/websites`, { name: 'Plain', address: 'http://elsewhere.example.org', origins: [] })).statusCode).toBe(400);
    const audit = await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'assistant_website' order by created_at`;
    expect(audit.map((a) => a.action)).toEqual(['assistant.website_add']);
  });

  it("a website's tabs change only that website, and another website's menu cannot be ticked there", async () => {
    const menu = await as('POST', `${BASE}/menus?website=${shop.id}`, { path: 'Shop › Sneakers', keywords: 'sneakers shoes size', href: '/sneakers' });
    expect(menu.statusCode, menu.body).toBe(201);
    const sneakers = (menu.json() as { id: string }).id;
    const lane = await as('POST', `${BASE}/lanes?website=${shop.id}`, { name: 'Shoes', everything: false, menuIds: [sneakers] });
    expect(lane.statusCode, lane.body).toBe(201);
    const homeMenu = (await state()).menus[0]?.id ?? '';
    const wrong = await as('POST', `${BASE}/lanes?website=${shop.id}`, { name: 'Mixed', everything: false, menuIds: [homeMenu] });
    expect(wrong.statusCode, wrong.body).toBe(404);
    const page = await as('POST', `${BASE}/pages?website=${shop.id}`, { name: 'Sneakers', match: '/sneakers', menuId: sneakers, opening: 'Looking for sneakers? Ask me about sizes.', quick: ['Do they run small?'] });
    expect(page.statusCode, page.body).toBe(201);
    const homeMenuOnShopPage = await as('POST', `${BASE}/pages?website=${shop.id}`, { name: 'Bad', match: '/bad', menuId: homeMenu, opening: 'Hi.', quick: [] });
    expect(homeMenuOnShopPage.statusCode).toBe(404);
    const note = await as('POST', `${BASE}/items`, { projectId: shopProject, title: 'Sneaker sizes', text: SHOP_NOTE, places: [sneakers] });
    expect(note.statusCode, note.body).toBe(201);
    const homeNote = await as('POST', `${BASE}/items`, { projectId: homeProject, title: 'Velvetine', text: HOME_NOTE, places: ['all'] });
    expect(homeNote.statusCode, homeNote.body).toBe(201);
    // Each website's state names only its own.
    const s = await state(shop.id);
    const h = await state();
    expect(s.menus.map((m) => m.path)).toEqual(['Shop › Sneakers']);
    expect(s.items.map((i) => i.title)).toEqual(['Sneaker sizes']);
    expect(h.items.map((i) => i.title)).toEqual(['Velvetine']);
    expect(h.menus).toHaveLength(9);
    expect(h.lanes.map((l) => l.name)).not.toContain('Shoes');
    // Moving the shop's note into this app's project needs this app's places.
    const moved = await as('PATCH', `${BASE}/items/${s.items[0]?.id ?? ''}`, { projectId: homeProject });
    expect(moved.statusCode, moved.body).toBe(400);
  });
});

describe('the public API', () => {
  const settings = (from: Parameters<typeof visit>[2], path = '/') => visit('GET', `/v1/sites/${shop.publicId}/settings?path=${encodeURIComponent(path)}`, from);
  const ask = (from: Parameters<typeof visit>[2], body: Record<string, unknown>) => visit('POST', `/v1/sites/${shop.publicId}/messages`, from, body);

  it('refuses a website with nothing published, in plain words', async () => {
    const r = await settings({ origin: SHOP });
    expect(r.statusCode, r.body).toBe(403);
    expect((r.json() as { error: string }).error).toBe("This website's assistant has not been published yet.");
    // Its own origin may read the refusal; the frame is closed to everyone.
    expect(r.headers['access-control-allow-origin']).toBe(SHOP);
    expect((await visit('GET', `/v1/sites/${shop.publicId}/frame`, {})).json()).toEqual({ origins: [] });
  });

  it('publishes version 1, and refuses to publish the same setup again', async () => {
    const r = await as('POST', `${BASE}/websites/${shop.id}/publish`);
    expect(r.statusCode, r.body).toBe(201);
    const v = r.json() as AssistantPublished;
    expect(v.version).toBe(1);
    expect(v.digest).toMatch(/^[0-9a-f]{64}$/);
    const again = await as('POST', `${BASE}/websites/${shop.id}/publish`);
    expect(again.statusCode).toBe(409);
    expect((again.json() as { error: string }).error).toBe('Nothing has changed since version 1.');
    const s = await state(shop.id);
    expect(s.website).toMatchObject({ version: 1, changed: false });
    expect(s.website.versions.map((x) => x.version)).toEqual([1]);
    const one = await as('GET', `${BASE}/websites/${shop.id}/versions/1`);
    expect(one.statusCode, one.body).toBe(200);
    const body = one.json() as AssistantVersion;
    expect(body.config.menus.map((m) => m.path)).toEqual(['Shop › Sneakers']);
    expect(body.config.settings.bot).toBe('Sample shop assistant');
    expect((await as('GET', `${BASE}/websites/${shop.id}/versions/2`)).statusCode).toBe(404);
    expect((await visit('GET', `/v1/sites/${shop.publicId}/frame`, {})).json()).toEqual({ origins: [SHOP, SHOP_DEV] });
  });

  it("answers the website's own origins, this app's window and its server, and nobody else", async () => {
    const r = await settings({ origin: SHOP }, '/sneakers/trail');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe(SHOP);
    expect(r.headers['vary']).toContain('Origin');
    const c = r.json() as AssistantSiteSettings;
    expect(c).toMatchObject({ on: true, bot: 'Sample shop assistant', contactHref: `${SHOP}/`, site: { id: shop.publicId, name: 'Sample shop', address: SHOP, version: 1 } });
    expect(c.opening).toMatchObject({ name: 'Sneakers', text: 'Looking for sneakers? Ask me about sizes.', quick: ['Do they run small?'] });
    // This app's /embed window: same-origin, so no CORS header is needed or sent.
    const framed = await settings({ sameOrigin: true });
    expect(framed.statusCode, framed.body).toBe(200);
    expect(framed.headers['access-control-allow-origin']).toBeUndefined();
    expect((await settings({ origin: 'https://studio.example' })).statusCode).toBe(200);
    // Not on the list: refused, and given nothing it could read across origins.
    const other = await settings({ origin: ELSEWHERE });
    expect(other.statusCode).toBe(403);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
    expect((await settings({ origin: 'null' })).statusCode).toBe(403);
    expect((await settings({})).statusCode).toBe(403);
    // A server with the key; a wrong key, and something that is not a key at all, are refused.
    expect((await settings({ key: shopKey })).statusCode).toBe(200);
    expect((await settings({ key: `site_key_${'A'.repeat(43)}` })).statusCode).toBe(401);
    expect((await settings({ key: 'hello' })).statusCode).toBe(401);
    // A public id that is no website, and one that is not a public id.
    expect((await visit('GET', `/v1/sites/site_${'0'.repeat(32)}/settings`, { origin: SHOP })).statusCode).toBe(404);
    expect((await visit('GET', '/v1/sites/shop/settings', { origin: SHOP })).statusCode).toBe(404);
  });

  it("carries the website's own human assistant, live, and the menus she may open on its address (0243)", async () => {
    const HER = '/v1/admin/cms/assistant/human';
    const before = (await settings({ origin: SHOP })).json() as AssistantSiteSettings;
    expect(before.human).toMatchObject({ name: 'Meera', lang: 'en-IN', rate: 0.9 });
    // The version's menus, each on the website's address: never this app's pages.
    expect(before.menus).toEqual([{ path: 'Shop › Sneakers', href: `${SHOP}/sneakers` }]);
    // Saved for the shop, heard on the shop at once, with no new version; this app's own corner is untouched.
    const mine = { ...before.human, name: 'Priya', lang: 'en-GB' as const, rate: 1.05 };
    const saved = await as('PUT', `${HER}?website=${shop.id}`, mine as unknown as Record<string, unknown>);
    expect(saved.statusCode, saved.body).toBe(200);
    const after = (await settings({ origin: SHOP })).json() as AssistantSiteSettings;
    expect(after.human).toEqual(mine);
    expect(after.site.version).toBe(before.site.version);
    expect((await app.inject({ method: 'GET', url: '/v1/human-assistant' })).json()).toMatchObject({ name: 'Meera', lang: 'en-IN' });
    const back = await as('PUT', `${HER}?website=${shop.id}`, before.human as unknown as Record<string, unknown>);
    expect(back.statusCode, back.body).toBe(200);
  });

  it("a browser's preflight is answered for the website's origins only, and never allows the key's header", async () => {
    const ok = await visit('OPTIONS', `/v1/sites/${shop.publicId}/messages`, { origin: SHOP_DEV });
    expect(ok.statusCode, ok.body).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe(SHOP_DEV);
    expect(ok.headers['access-control-allow-headers']).toBe('content-type');
    const no = await visit('OPTIONS', `/v1/sites/${shop.publicId}/messages`, { origin: ELSEWHERE });
    expect(no.statusCode).toBe(403);
    expect(no.headers['access-control-allow-origin']).toBeUndefined();
  });

  it("answers from the website's library with links on its own address, and never from this app's", async () => {
    const r = await ask({ origin: SHOP }, { question: 'Do the sneakers run small?', path: '/sneakers', session: 'visitor-1' });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantSiteReply;
    expect(a.kind).toBe('answer');
    expect(a.passages.map((p) => p.text).join(' ')).toContain('half a size small');
    expect(a.sources.map((s) => s.title)).toEqual(['Sneaker sizes']);
    expect(a.visit).toEqual([{ path: 'Shop › Sneakers', href: `${SHOP}/sneakers` }]);
    expect(a.version).toBe(1);
    expect(a.session).toBe('visitor-1');
    // This app's note is not the shop's to quote.
    const cross = (await ask({ origin: SHOP }, { question: 'How does velvetine drape on the bias?' })).json() as AssistantReply;
    expect(JSON.stringify(cross)).not.toContain('Velvetine');
    // And this app's own corner never quotes the shop.
    const home = await app.inject({ method: 'POST', url: '/v1/assistant/chat', payload: { question: 'Do trailglide sneakers run small?' } });
    expect(home.statusCode, home.body).toBe(200);
    expect(home.body).not.toContain('Trailglide');
    expect(home.body).not.toContain('Sneaker sizes');
    const velvet = await app.inject({ method: 'POST', url: '/v1/assistant/chat', payload: { question: 'How does velvetine drape?' } });
    expect((velvet.json() as AssistantReply).sources.map((s) => s.title)).toEqual(['Velvetine']);
  });

  it('takes a lane by name from a server, gives its session back, and refuses a session that is not one', async () => {
    const r = await ask({ key: shopKey }, { question: 'sneakers small', lane: 'shoes', session: 'order-77' });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as AssistantSiteReply).session).toBe('order-77');
    expect((await ask({ key: shopKey }, { question: 'sneakers', lane: 'No such lane' })).statusCode).toBe(404);
    expect((await ask({ key: shopKey }, { question: 'sneakers', session: 'has spaces' })).statusCode).toBe(400);
    expect((await ask({ origin: ELSEWHERE }, { question: 'sneakers' })).statusCode).toBe(403);
  });

  it('reads the live library between versions, with a menu added since read only by a lane that reads everything', async () => {
    const delivery = await as('POST', `${BASE}/menus?website=${shop.id}`, { path: 'Shop › Delivery', keywords: 'delivery parcels', href: '/delivery' });
    expect(delivery.statusCode, delivery.body).toBe(201);
    const deliveryId = (delivery.json() as { id: string }).id;
    const note = await as('POST', `${BASE}/items`, { projectId: shopProject, title: 'Delivery times', text: SHOP_NOTE_2, places: [deliveryId] });
    expect(note.statusCode, note.body).toBe(201);
    expect((await state(shop.id)).website.changed).toBe(true);
    // Version 1 has no Delivery menu: the note is answered, and no link to a menu the version does not have.
    const a = (await ask({ origin: SHOP }, { question: 'When do parcels to the hills arrive?' })).json() as AssistantSiteReply;
    expect(a.sources.map((s) => s.title)).toEqual(['Delivery times']);
    expect(a.visit).toEqual([]);
    // Published, the menu is in version 2 and its link comes with the answer.
    expect((await as('POST', `${BASE}/websites/${shop.id}/publish`)).statusCode).toBe(201);
    const b = (await ask({ origin: SHOP }, { question: 'When do parcels to the hills arrive?' })).json() as AssistantSiteReply;
    expect(b.version).toBe(2);
    expect(b.visit).toEqual([{ path: 'Shop › Delivery', href: `${SHOP}/delivery` }]);
  });

  it('a new key stops the old one at once', async () => {
    const r = await as('POST', `${BASE}/websites/${shop.id}/key`);
    expect(r.statusCode, r.body).toBe(200);
    const fresh = (r.json() as AssistantWebsiteKeyed).key;
    expect(fresh).not.toBe(shopKey);
    expect((await settings({ key: shopKey })).statusCode).toBe(401);
    expect((await settings({ key: fresh })).statusCode).toBe(200);
    shopKey = fresh;
  });

  it("is refused while paused, and past the website's questions for the day", async () => {
    const edit = (status: 'active' | 'paused', dailyLimit: number) => as('PUT', `${BASE}/websites/${shop.id}`, {
      name: 'Sample shop', address: SHOP, origins: [SHOP, SHOP_DEV], status, dailyLimit,
    });
    expect((await edit('paused', 1000)).statusCode).toBe(200);
    const paused = await ask({ origin: SHOP }, { question: 'sneakers' });
    expect(paused.statusCode).toBe(403);
    expect((paused.json() as { error: string }).error).toBe("This website's assistant is paused.");
    expect((await visit('GET', `/v1/sites/${shop.publicId}/frame`, {})).json()).toEqual({ origins: [] });
    const used = (await state(shop.id)).website.usedToday;
    expect(used).toBeGreaterThan(0);
    expect((await edit('active', used + 1)).statusCode).toBe(200);
    expect((await ask({ origin: SHOP }, { question: 'sneakers' })).statusCode).toBe(200);
    const done = await ask({ origin: SHOP }, { question: 'sneakers' });
    expect(done.statusCode).toBe(429);
    expect((done.json() as { error: string }).error).toBe("This website's assistant has answered all its questions for today. Ask again tomorrow.");
    expect((await edit('active', 1000)).statusCode).toBe(200);
  });
});

describe('the site map', () => {
  it('reads a pasted sitemap.xml into rows compared with the menus by link and path, and imports the ticked ones once', async () => {
    const xml = `<urlset><url><loc>${SHOP}/sneakers</loc></url><url><loc>${SHOP}/sneakers/trail-runners</loc></url>
      <url><loc>${SHOP}/account/login</loc></url><url><loc>${ELSEWHERE}/x</loc></url></urlset>`;
    const r = await as('POST', `${BASE}/websites/${shop.id}/sitemap`, { text: xml });
    expect(r.statusCode, r.body).toBe(200);
    const map = r.json() as AssistantSiteMap;
    expect(map.kind).toBe('sitemap');
    expect(map.rows.map((x) => [x.href, x.status, x.suggest])).toEqual([
      ['/sneakers', 'changed', 'skip'], ['/sneakers/trail-runners', 'new', 'tick'], ['/account/login', 'new', 'skip'],
    ]);
    expect(map.refused.map((x) => x.why)).toEqual([`another website (${ELSEWHERE})`]);
    expect(map.gone.map((g) => g.path)).toEqual(['Shop › Delivery']);
    const shoes = (await state(shop.id)).lanes.find((l) => l.name === 'Shoes')?.id ?? null;
    const pick = map.rows.filter((x) => x.suggest === 'tick').map((x) => ({ path: x.path, keywords: x.keywords, href: x.href, laneId: shoes }));
    const first = await as('POST', `${BASE}/websites/${shop.id}/menus/import`, { rows: pick });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json() as AssistantMenusImported).toEqual({ added: 1, existing: 0, laned: 1 });
    const second = await as('POST', `${BASE}/websites/${shop.id}/menus/import`, { rows: pick });
    expect(second.json() as AssistantMenusImported).toEqual({ added: 0, existing: 1, laned: 0 });
    const s = await state(shop.id);
    const trail = s.menus.find((m) => m.href === '/sneakers/trail-runners');
    expect(trail?.path).toBe('Sneakers › Trail runners');
    expect(s.lanes.find((l) => l.name === 'Shoes')?.menuIds).toContain(trail?.id);
  });

  it("fetches the website's sitemap.xml through robots.txt and a redirect on the same host", async () => {
    const r = await as('POST', `${BASE}/websites/${shop.id}/sitemap/fetch`);
    expect(r.statusCode, r.body).toBe(200);
    const map = r.json() as AssistantSiteMap;
    expect(map.fetched).toBe(`${SHOP}/maps/site-2.xml`);
    expect(map.rows.map((x) => x.href)).toEqual(['/', '/sneakers/trail', '/delivery?zone=hills&x=1', '/cart']);
    expect(map.rows.find((x) => x.href === '/cart')?.why).toBe('a basket or checkout page');
    expect(map.refused).toHaveLength(1);
  });

  it('refuses a site map that is sent on to another host, and fetches nothing for an address it cannot', async () => {
    const made = await as('POST', `${BASE}/websites`, { name: 'Elsewhere', address: ELSEWHERE, origins: [] });
    expect(made.statusCode, made.body).toBe(201);
    const other = (made.json() as AssistantWebsiteKeyed).website;
    const r = await as('POST', `${BASE}/websites/${other.id}/sitemap/fetch`);
    expect(r.statusCode).toBe(422);
    expect((r.json() as { error: string }).error).toBe('The site map is sent on to another website, which is not followed. Paste the site map instead.');
    const local = await as('POST', `${BASE}/websites`, { name: 'Local', address: SHOP_DEV, origins: [] });
    const localId = (local.json() as AssistantWebsiteKeyed).website.id;
    const l = await as('POST', `${BASE}/websites/${localId}/sitemap/fetch`);
    expect(l.statusCode).toBe(422);
    expect((l.json() as { error: string }).error).toContain('Only an https address');
    // Neither has items, so both can go; this app's own website cannot.
    expect((await as('DELETE', `${BASE}/websites/${other.id}`)).statusCode).toBe(200);
    expect((await as('DELETE', `${BASE}/websites/${localId}`)).statusCode).toBe(200);
    const home = (await state()).website.id;
    expect((await as('DELETE', `${BASE}/websites/${home}`)).statusCode).toBe(409);
    // The shop has items: refused until they are gone.
    expect((await as('DELETE', `${BASE}/websites/${shop.id}`)).statusCode).toBe(409);
  });
});
