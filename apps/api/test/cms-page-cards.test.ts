/**
 * SIR'S PROFILE CARDS (0216; routes/cms-page-cards.ts).
 *
 * Pinned:
 *   - Save design keeps a page's card design, and every visitor's page reads
 *     it with no session; Reset design gives the page its own look again;
 *     each is one audit row;
 *   - every key and value is checked by the database: a colour that is not
 *     #rrggbb, a size outside his sliders, a part the page's card does not
 *     have and a key nobody draws are all refused, and nothing is kept;
 *   - an admin whose role lacks Content, and a member who is not an admin,
 *     are refused by the API;
 *   - his Sections (0218) are kept and read back whole: the order, a band
 *     renamed, hidden and styled, his None background, and sections of the
 *     admin's own with every kind of thing inside; and each shape the card
 *     could not draw is refused with nothing kept: a band the page's card does
 *     not have, a band twice, an id made from a name, one id twice, more than
 *     eight sections or twelve things, a thing he does not offer, text past
 *     its length, a picture the CMS did not store, a value past his slider.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'boss' | 'analyst' | 'member';
const ids: Record<Who, string> = { boss: '', analyst: '', member: '' };
const as = (k: Who, method: 'GET' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME }, ...(payload === undefined ? {} : { payload }),
});
const site = async (): Promise<Record<string, unknown>> => ((await app.inject({ method: 'GET', url: '/v1/site/page-cards' })).json() as { designs: Record<string, unknown> }).designs;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['member', false]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values (${`${k}@pc.test`}, ${`Person ${k}`}, ${admin}) returning id`)[0]?.id ?? '';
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

describe('a page of cards', () => {
  it('starts with no design, so every page draws its own look', async () => {
    expect(await site()).toEqual({});
  });

  it('Save design is read by the site with no session, and Reset design takes it away; each is audited', async () => {
    const design = { bg: '#fff4e6', tc: '#3b2a1a', rad: 12, ts: 22, tf: 'Georgia', w: 340, fit: 'cover', btn: '#6a4fd0', btx: '#ffffff', accent: '#e0527a', hide: ['maker', 'share'] };
    const r = await as('boss', 'PUT', '/v1/admin/cms/page-cards/shop', { design });
    expect(r.statusCode, r.body).toBe(200);
    expect(await site()).toEqual({ shop: design });
    const admin = (await as('boss', 'GET', '/v1/admin/cms/page-cards')).json() as { designs: Record<string, { design: unknown }> };
    expect(admin.designs['shop']?.design).toEqual(design);

    const again = { bg: '#ffffff' };
    expect((await as('boss', 'PUT', '/v1/admin/cms/page-cards/shop', { design: again })).statusCode).toBe(200);
    expect(await site()).toEqual({ shop: again });

    expect((await as('boss', 'DELETE', '/v1/admin/cms/page-cards/shop')).statusCode).toBe(200);
    expect(await site()).toEqual({});
    const audit = await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'page' and target_id = 'shop' order by created_at, id`;
    expect(audit.map((a) => a.action)).toEqual(['page_card.save', 'page_card.save', 'page_card.reset']);
  });

  it.each([
    ['a colour that is not #rrggbb', 'shop', { bg: 'red' }],
    ['a colour smuggling a rule', 'shop', { tc: '#000000;background:url(x)' }],
    ['roundness past his slider', 'market', { rad: 41 }],
    ['a title size past his slider', 'fl', { ts: 8 }],
    ['a card size he does not offer', 'ds', { w: 300 }],
    ['a photo fit he does not offer', 'merch', { fit: 'stretch' }],
    ['a font he does not offer', 'shop', { tf: 'Comic Sans' }],
    ['a part the Shop card does not have', 'shop', { hide: ['stats'] }],
    ['a part named by something that is not a word', 'fl', { hide: [3] }],
    ['a key nobody draws', 'market', { css: 'body{display:none}' }],
  ])('refuses %s, and keeps nothing', async (_what, page, design) => {
    const r = await as('boss', 'PUT', `/v1/admin/cms/page-cards/${page}`, { design });
    expect(r.statusCode, r.body).toBe(400);
    expect(await site()).toEqual({});
  });

  it('refuses a page that has no cards here', async () => {
    expect((await as('boss', 'PUT', '/v1/admin/cms/page-cards/tailors', { design: {} })).statusCode).toBe(404);
  });

  it('refuses an admin without Content, and a member who is not an admin', async () => {
    for (const k of ['analyst', 'member'] as const) {
      expect((await as(k, 'GET', '/v1/admin/cms/page-cards')).statusCode).toBe(403);
      expect((await as(k, 'PUT', '/v1/admin/cms/page-cards/shop', { design: { bg: '#ffffff' } })).statusCode).toBe(403);
      expect((await as(k, 'DELETE', '/v1/admin/cms/page-cards/shop')).statusCode).toBe(403);
    }
    expect(await site()).toEqual({});
  });
});

const SHA = 'a'.repeat(64);
const SECTIONS = {
  order: ['photo', 'xk3m9q2a', 'title', 'price', 'seller', 'mtm'],
  names: { seller: 'Who makes it' },
  hide: { mtm: true },
  st: { seller: { bg: '#fff1d6', rad: 12, pt: 8, pb: 10 }, price: { bg: null } },
  custom: [
    { id: 'xk3m9q2a', name: 'Fitting note', blocks: [
      { t: 'text', v: 'Made by {seller} in {city}', sz: 14, col: '#3b2a1a', b: true, al: 'center' },
      { t: 'tags', v: 'Silk, Hand stitched' },
      { t: 'btn', v: 'Message {seller}', o: true, col: '#6a4fd0' },
      { t: 'img', img: `/api/cms-image/${SHA}`, h: 140, rad: 8 },
      { t: 'hr' },
      { t: 'sp', h: 16 },
    ] },
    { id: 'xq7w2e9r', name: 'Empty for now', blocks: [] },
  ],
};
const custom = (over: Record<string, unknown>): Record<string, unknown> => ({ id: 'xk3m9q2a', name: 'Fitting note', blocks: [], ...over });

describe("a card's sections (0218)", () => {
  afterAll(async () => { await owner`delete from cms_page_card_designs`; });

  it('keeps the sections whole and the site reads them back as saved', async () => {
    const design = { tc: '#3b2a1a', sec: SECTIONS };
    const r = await as('boss', 'PUT', '/v1/admin/cms/page-cards/shop', { design });
    expect(r.statusCode, r.body).toBe(200);
    expect(await site()).toEqual({ shop: design });
    const gigs = { sec: { order: ['title', 'photo'], hide: { actions: true } } };
    expect((await as('boss', 'PUT', '/v1/admin/cms/page-cards/fl', { design: gigs })).statusCode).toBe(200);
    expect((await site())['fl']).toEqual(gigs);
    await owner`delete from cms_page_card_designs`;
  });

  it.each([
    ['a band the Shop card does not have', 'shop', { order: ['photo', 'stats'] }, 'That order names a section this card does not have.'],
    ['a band named twice in the order', 'market', { order: ['photo', 'title', 'photo'] }, 'That order names a section this card does not have.'],
    ['a band of another page hidden', 'ds', { hide: { seller: true } }, 'That hides a section this card does not have.'],
    ['a switch that is not on or off', 'shop', { hide: { mtm: 'yes' } }, 'That hides a section this card does not have.'],
    ['a new name for a band the card does not have', 'fl', { names: { photo2: 'Picture' } }, 'A section needs a name of 40 characters or fewer.'],
    ['a band renamed to nothing', 'shop', { names: { title: '   ' } }, 'A section needs a name of 40 characters or fewer.'],
    ['a band name past 40 characters', 'shop', { names: { title: 'n'.repeat(41) } }, 'A section needs a name of 40 characters or fewer.'],
    ['a background that is not #rrggbb', 'merch', { st: { photo: { bg: 'red' } } }, 'A colour is #rrggbb.'],
    ['section roundness past his slider', 'shop', { st: { title: { rad: 31 } } }, 'Section roundness is 0 to 30.'],
    ['space above past his slider', 'shop', { st: { title: { pt: 41 } } }, 'Space above and below is 0 to 40.'],
    ['a style he does not offer', 'shop', { st: { title: { margin: 4 } } }, 'That styles a section in a way the card cannot draw.'],
    ['an id made from the name', 'shop', { custom: [custom({ id: 'New section' })] }, 'A section of your own needs its own id.'],
    ['a section with no id', 'shop', { custom: [{ name: 'Fitting note', blocks: [] }] }, 'A section of your own needs its own id.'],
    ['one id for two sections', 'shop', { custom: [custom({}), custom({ name: 'Another' })] }, 'A section of your own needs its own id.'],
    ['a section of yours with no name', 'shop', { custom: [custom({ name: ' ' })] }, 'A section needs a name of 40 characters or fewer.'],
    ['a section with no list of things', 'shop', { custom: [{ id: 'xk3m9q2a', name: 'Fitting note' }] }, 'A section holds at most twelve things.'],
    ['nine sections of your own', 'shop', { custom: Array.from({ length: 9 }, (_, i) => custom({ id: `xsec${i}aaa` })) }, 'A card has at most eight sections of your own.'],
    ['thirteen things in one section', 'shop', { custom: [custom({ blocks: Array.from({ length: 13 }, () => ({ t: 'hr' })) })] }, 'A section holds at most twelve things.'],
    ['a thing he does not offer', 'shop', { custom: [custom({ blocks: [{ t: 'video', v: 'x' }] })] }, 'That is not something a section holds.'],
    ['a text line past 200 characters', 'shop', { custom: [custom({ blocks: [{ t: 'text', v: 't'.repeat(201) }] })] }, 'That text is too long for a card.'],
    ['button words past 60 characters', 'shop', { custom: [custom({ blocks: [{ t: 'btn', v: 'b'.repeat(61) }] })] }, 'That text is too long for a card.'],
    ['a text size past his slider', 'shop', { custom: [custom({ blocks: [{ t: 'text', v: 'Hello', sz: 40 }] })] }, 'Text size is 10 to 28.'],
    ['a picture the CMS did not store', 'shop', { custom: [custom({ blocks: [{ t: 'img', img: 'https://elsewhere.example/p.png' }] })] }, 'A picture must be one stored in the CMS.'],
    ['a picture height past his slider', 'shop', { custom: [custom({ blocks: [{ t: 'img', h: 300 }] })] }, 'A picture is 40 to 260 high.'],
    ['a setting that thing does not have', 'shop', { custom: [custom({ blocks: [{ t: 'text', v: 'Hello', img: `/api/cms-image/${SHA}` }] })] }, 'That is not something a section holds.'],
    ['a section of yours renamed through the card bands', 'shop', { custom: [custom({})], names: { xk3m9q2a: 'Renamed' } }, 'A section needs a name of 40 characters or fewer.'],
    ['a key nobody draws', 'shop', { css: 'x' }, 'Those sections could not be kept.'],
    ['sections that are not an object', 'shop', ['photo'], 'Those sections could not be kept.'],
  ])('refuses %s, saying why, and keeps nothing', async (_what, page, sec, why) => {
    const r = await as('boss', 'PUT', `/v1/admin/cms/page-cards/${page}`, { design: { sec } });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe(why);
    expect(await site()).toEqual({});
  });
});
