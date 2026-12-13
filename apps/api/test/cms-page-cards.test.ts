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
 *     are refused by the API.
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
