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
 *     its length, a picture the CMS did not store, a value past his slider;
 *   - his per-part editing (0219) is kept and read back whole: a part's look,
 *     words for every card, an icon from his list or a stored picture, the
 *     rating's place and look, and one card's own words by its record's id;
 *     and each shape a card could not draw is refused with the database's own
 *     reason and nothing kept: a part the card does not have, a decoration
 *     given a font, words for a part that is the record's own fact, words for
 *     a Marketplace card, a rating on a card that has none, an icon that is
 *     both a library icon and a picture, more than 60 cards' own words.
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

describe("a card's parts (0219)", () => {
  afterAll(async () => { await owner`delete from cms_page_card_designs`; });
  const PIC = `/api/cms-image/${'b'.repeat(64)}`;

  it('keeps every part setting whole and the site reads them back as saved', async () => {
    const design = {
      el: { title: { f: 'Georgia', col: '#aa0000', sz: 22, b: true, i: true, u: false }, save: { col: '#ffffff', rad: 12, tr: true } },
      tx: { mtm: 'Made for you', pill: 'maker' },
      ico: { save: { lib: 'heart', sz: 20, cover: false }, city: { img: PIC, sz: 14 } },
      pos: { rating: 'seller' }, rt: { stars: true, num: false, cnt: true, sc: '#f5a524', ss: 15 },
      card: { '6b0c3d7e-1f2a-4b5c-8d9e-0a1b2c3d4e5f': { title: 'Silk stole, hand loomed' } },
      hide: ['rating', 'new', 'maker'],
    };
    const r = await as('boss', 'PUT', '/v1/admin/cms/page-cards/shop', { design });
    expect(r.statusCode, r.body).toBe(200);
    expect(await site()).toEqual({ shop: design });
    const gigs = { tx: { wa: 'Apply here', port: 'Our work' }, card: { 'gig-1': { title: 'Tailor for a period film', desc: 'Two weeks in Pune' } }, ico: { save: { img: PIC, cover: true } } };
    expect((await as('boss', 'PUT', '/v1/admin/cms/page-cards/fl', { design: gigs })).statusCode).toBe(200);
    expect((await site())['fl']).toEqual(gigs);
    const market = { el: { title: { col: '#112233' }, cart: { rad: 0 } }, ico: { cart: { lib: 'truck' } }, hide: ['sname', 'unit'] };
    expect((await as('boss', 'PUT', '/v1/admin/cms/page-cards/market', { design: market })).statusCode).toBe(200);
    expect((await site())['market']).toEqual(market);
    await owner`delete from cms_page_card_designs`;
  });

  it('keeps a design of 60 cards\' own words, the most it takes', async () => {
    const card = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`own.${String(i).padStart(3, '0')}`, { title: 't'.repeat(200) }]));
    const r = await as('boss', 'PUT', '/v1/admin/cms/page-cards/ds', { design: { card } });
    expect(r.statusCode, r.body).toBe(200);
    await owner`delete from cms_page_card_designs`;
  });

  it.each([
    ['a part the Shop card does not have', 'shop', { el: { stats: { col: '#000000' } } }, 'That part is not on this page\'s card.'],
    ['the Marketplace card\'s seller name on the Shop', 'shop', { el: { sname: { col: '#000000' } } }, 'That part is not on this page\'s card.'],
    ['a decoration given a font', 'shop', { el: { cart: { f: 'Georgia' } } }, 'That part cannot be styled that way.'],
    ['text given a fill roundness', 'fl', { el: { title: { rad: 4 } } }, 'That part cannot be styled that way.'],
    ['a part colour that is not #rrggbb', 'merch', { el: { title: { col: 'red' } } }, 'A colour is #rrggbb.'],
    ['a text size past his slider', 'shop', { el: { title: { sz: 41 } } }, 'Text size is 9 to 40.'],
    ['a roundness past his slider', 'market', { el: { buy: { rad: 41 } } }, 'Corner roundness is 0 to 40.'],
    ['a switch that is not on or off', 'shop', { el: { title: { b: 'yes' } } }, 'That is a switch: on or off.'],
    ['a font he does not offer', 'ds', { el: { title: { f: 'Comic Sans' } } }, 'Pick one of the card fonts.'],
    ['a look that is not an object', 'shop', { el: { title: '#000000' } }, 'That part\'s look could not be kept.'],
    ['words for a part that is the record\'s own fact', 'shop', { tx: { price: '₹1' } }, 'That part\'s words are not set for every card.'],
    ['words for every Marketplace card', 'market', { tx: { badge: 'For hire' } }, 'That part\'s words are not set for every card.'],
    ['words of nothing but space', 'fl', { tx: { wa: '   ' } }, 'A part\'s words are 1 to 60 characters.'],
    ['words past 60 characters', 'shop', { tx: { mtm: 'm'.repeat(61) } }, 'A part\'s words are 1 to 60 characters.'],
    ['an icon on a part that has none', 'shop', { ico: { title: { lib: 'star' } } }, 'That part has no icon.'],
    ['an icon he does not offer', 'shop', { ico: { save: { lib: 'skull' } } }, 'Pick one of the icons.'],
    ['an icon that is a library icon and a picture', 'market', { ico: { cart: { lib: 'cart', img: PIC } } }, 'An icon is one from the list or a picture, not both.'],
    ['an icon picture the CMS did not store', 'fl', { ico: { wa: { img: 'https://elsewhere.example/i.png' } } }, 'A picture must be one stored in the CMS.'],
    ['an icon size past his slider', 'shop', { ico: { cart: { sz: 49 } } }, 'Icon size is 10 to 48.'],
    ['a picture filling a part that is not a button', 'shop', { ico: { city: { img: PIC, cover: true } } }, 'Only a button\'s picture can fill it.'],
    ['an icon setting he does not have', 'shop', { ico: { cart: { spin: true } } }, 'That icon could not be kept.'],
    ['a rating on the Marketplace card', 'market', { pos: { rating: 'end' } }, 'This page\'s card has no rating.'],
    ['a rating look on a gig card', 'fl', { rt: { stars: true } }, 'This page\'s card has no rating.'],
    ['a rating place another card has', 'merch', { pos: { rating: 'seller' } }, 'The rating goes in one of its places on the card.'],
    ['a place for something that is not the rating', 'shop', { pos: { badge: 'end' } }, 'The rating goes in one of its places on the card.'],
    ['a star size past his slider', 'ds', { rt: { ss: 27 } }, 'Star size is 10 to 26.'],
    ['a star colour that is not #rrggbb', 'shop', { rt: { sc: 'gold' } }, 'A colour is #rrggbb.'],
    ['a rating setting he does not have', 'shop', { rt: { half: true } }, 'That rating setting could not be kept.'],
    ['one card\'s words for the record\'s own price', 'shop', { card: { 'p-1': { price: '₹1' } } }, 'That part\'s words are not changed card by card.'],
    ['one card\'s words on the Marketplace', 'market', { card: { 'own.1': { title: 'Renamed' } } }, 'That part\'s words are not changed card by card.'],
    ['a card that is not a record\'s id', 'shop', { card: { 'p 1; drop': { title: 'x' } } }, 'That is not a card on this page.'],
    ['one card\'s words of nothing but space', 'fl', { card: { 'gig-1': { desc: ' ' } } }, 'A card\'s own words are 1 to 200 characters.'],
    ['one card\'s words past 200 characters', 'ds', { card: { 'd-1': { title: 't'.repeat(201) } } }, 'A card\'s own words are 1 to 200 characters.'],
    ['61 cards\' own words', 'merch', { card: Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`m-${i}`, { title: 'x' }])) }, 'A card\'s own words are kept for at most 60 cards.'],
    ['a part hidden that the card does not have', 'fl', { hide: ['rating'] }, 'That part is not on this page\'s card.'],
  ])('refuses %s, saying why, and keeps nothing', async (_what, page, design, why) => {
    const r = await as('boss', 'PUT', `/v1/admin/cms/page-cards/${page}`, { design });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe(why);
    expect(await site()).toEqual({});
  });
});
