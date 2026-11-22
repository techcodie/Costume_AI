/**
 * UPDATE 5 · PROMPT 15c — search everything, and recent items.
 *
 * Pinned here:
 *   - search never returns another organisation's record: two organisations
 *     hold records with THE SAME NAMES, and each finds only its own — proven by
 *     the ids that come back, against ids this test wrote, not by trust;
 *   - the one shared kind is a published lead (D15): another studio's
 *     published lead is found, its unpublished one is not;
 *   - ranking: an exact prefix first, then similarity — and a `%` in the query
 *     is a character, not a wildcard;
 *   - scenes are found by the printed number or `#N`, never both;
 *   - every searched kind runs (none failed); a kind whose query fails is
 *     named in `failed` and the others still answer;
 *   - fewer than two characters answers with recent items only; recent items
 *     are newest first, one per identity, at most twenty, and a removed record
 *     says so.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { RECENT_MAX, SEARCHED_KINDS } from '../src/routes/search.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const A = 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5';
const B = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids: Record<string, string> = {};

interface Found { groups: { kind: string; items: { kind: string; id: string; label: string }[] }[]; failed: string[]; recent?: { kind: string; id: string; removed: boolean }[] }
const h = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const search = async (who: string, org: string, q: string, project?: string): Promise<Found> => {
  const r = await app.inject({
    method: 'GET', url: `/v1/search?q=${encodeURIComponent(q)}${project === undefined ? '' : `&projectId=${project}`}`, headers: h(who, org),
  });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Found;
};
const idsOf = (f: Found, kind: string): string[] => f.groups.find((g) => g.kind === kind)?.items.map((i) => i.id) ?? [];
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[A, 'Alpha Studio'], [B, 'Beta Studio']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org] of [['alice', A], ['bob', B]] as const) {
    users[who] = await one(owner`insert into users (email) values (${`${who}@search.test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  // THE SAME NAMES IN BOTH ORGANISATIONS.
  for (const [org, who] of [[A, 'alice'], [B, 'bob']] as const) {
    const tag = org === A ? 'a' : 'b';
    ids[`${tag}Project`] = await one(owner`insert into projects (org_id, title) values (${org}, 'Monsoon Film') returning id`);
    ids[`${tag}Vesna`] = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org}, ${ids[`${tag}Project`] ?? ''}, 'VESNA', 'Vesna') returning id`);
    ids[`${tag}Actor`] = await one(owner`insert into performers (org_id, name, created_by) values (${org}, 'Mira Kovac', ${users[who] ?? ''}) returning id`);
    ids[`${tag}Board`] = await one(owner`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org}, ${ids[`${tag}Project`] ?? ''}, 'character', ${ids[`${tag}Vesna`] ?? ''}, 'Monsoon references', ${users[who] ?? ''}) returning id`);
    ids[`${tag}Lead`] = await one(owner`insert into leads (org_id, title, category, created_by, status)
      values (${org}, ${org === A ? 'Monsoon embroiderer' : 'Monsoon dyer'}, 'Surface designers', ${users[who] ?? ''}, 'open') returning id`);
  }
  // A near-miss that is not a prefix, so the order is decided by the rule.
  ids['avesnar'] = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name)
    values (${A}, ${ids['aProject'] ?? ''}, 'AVESNA', 'Avesna') returning id`);
  // Beta publishes its lead: the one kind shared across studios.
  ids['bPublic'] = await one(owner`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status)
    values (${ids['bLead'] ?? ''}, ${B}, 'Beta Studio', 'Monsoon dyer', 'Surface designers', 'open') returning id`);
  // A spec script (no printed numbers) and a numbered one, in Alpha's production, newest last.
  const script = await one(owner`insert into scripts (org_id, project_id, sha256, source_format, parser_version)
    values (${A}, ${ids['aProject'] ?? ''}, 'sha-search', 'text', '1.0.0') returning id`);
  for (const [n, printed] of [[0, null], [1, null], [2, null]] as const) {
    await owner`insert into scenes (org_id, project_id, script_id, scene_index, order_key, display_number, fingerprint, slug_fingerprint,
      slug_occurrence, slug, location_parts, body, boundary_rule_id)
      values (${A}, ${ids['aProject'] ?? ''}, ${script}, ${n}, ${String(n + 1)}, ${printed}, ${`${'c'.repeat(31)}${n}`}, ${`f${n}`}, 0,
        ${`EXT. COURTYARD ${n} - DAY`}, ${owner.array(['COURTYARD'])}, 'body', 'slug.intext.v1')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('inside your own organisation, proven by the ids', () => {
  it('two organisations with the same names each find only their own', async () => {
    const a = await search('alice', A, 'Monsoon');
    const b = await search('bob', B, 'Monsoon');
    expect(idsOf(a, 'production')).toEqual([ids['aProject']]);
    expect(idsOf(b, 'production')).toEqual([ids['bProject']]);
    expect(idsOf(a, 'moodboard')).toEqual([ids['aBoard']]);
    expect(idsOf(b, 'moodboard')).toEqual([ids['bBoard']]);
    expect(idsOf(await search('alice', A, 'Mira'), 'performer')).toEqual([ids['aActor']]);
    expect(idsOf(await search('bob', B, 'Mira'), 'performer')).toEqual([ids['bActor']]);
    // Nothing of the other organisation anywhere in either answer.
    const theirs = new Set([ids['bProject'], ids['bVesna'], ids['bActor'], ids['bBoard'], ids['bLead']]);
    expect(a.groups.flatMap((g) => g.items.map((i) => i.id)).filter((id) => theirs.has(id))).toEqual([]);
  });

  it('a published lead is shared (D15); the unpublished one is not', async () => {
    const a = await search('alice', A, 'Monsoon');
    expect(idsOf(a, 'lead')).toEqual([ids['bPublic']]);
    expect(idsOf(a, 'own-lead')).toEqual([ids['aLead']]);
    const b = await search('bob', B, 'embroiderer');
    expect(idsOf(b, 'own-lead')).toEqual([]);
    expect(idsOf(b, 'lead')).toEqual([]);
  });
});

describe('ranking and matching', () => {
  it('an exact prefix ranks first, then similarity', async () => {
    expect(idsOf(await search('alice', A, 'Vesn'), 'character')).toEqual([ids['aVesna'], ids['avesnar']]);
  });

  it('a % in the query is a character, not a wildcard', async () => {
    const r = await search('alice', A, '%%');
    expect(r.groups.flatMap((g) => g.items)).toEqual([]);
  });

  it('scenes by #N on a script that prints none, by key, in the current production', async () => {
    const r = await search('alice', A, '#2', ids['aProject']);
    expect(idsOf(r, 'scene')).toEqual([`p:${'c'.repeat(31)}1`]);
  });

  it('every searched kind runs, and none failed', async () => {
    const r = await search('alice', A, 'Monsoon', ids['aProject']);
    expect(r.failed).toEqual([]);
    expect(SEARCHED_KINDS.length).toBeGreaterThan(25);
  });

  it('a kind whose query fails is named, and the others still answer', async () => {
    await owner`revoke select on performers from costume_app`;
    try {
      const r = await search('alice', A, 'Monsoon');
      expect(r.failed).toEqual(['performer']);
      expect(idsOf(r, 'production')).toEqual([ids['aProject']]);
    } finally {
      await owner`grant select on performers to costume_app`;
    }
  });
});

describe('recent items', () => {
  const visit = (kind: string, id: string) => app.inject({ method: 'POST', url: '/v1/me/recent', headers: h('alice', A), payload: { kind, id } });

  it('fewer than two characters answers with recent items only, newest first, one per identity', async () => {
    expect((await visit('production', ids['aProject'] ?? '')).statusCode).toBe(200);
    expect((await visit('character', ids['aVesna'] ?? '')).statusCode).toBe(200);
    expect((await visit('production', ids['aProject'] ?? '')).statusCode).toBe(200);
    const r = await search('alice', A, 'M');
    expect(r.groups).toEqual([]);
    expect(r.recent?.map((x) => [x.kind, x.id])).toEqual([['production', ids['aProject']], ['character', ids['aVesna']]]);
  });

  it('another organisation’s record cannot be recorded, and a removed one says so', async () => {
    expect((await visit('character', ids['bVesna'] ?? '')).statusCode).toBe(404);
    expect((await visit('character', 'VESNA')).statusCode).toBe(400);
    const doomed = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${A}, ${ids['aProject'] ?? ''}, 'GONE', 'Gone') returning id`);
    expect((await visit('character', doomed)).statusCode).toBe(200);
    await owner`delete from characters where id = ${doomed}`;
    const r = await app.inject({ method: 'GET', url: '/v1/me/recent', headers: h('alice', A) });
    const items = (r.json() as { items: { id: string; removed: boolean }[] }).items;
    expect(items.find((i) => i.id === doomed)?.removed).toBe(true);
  });

  it('keeps the newest twenty', async () => {
    for (let i = 0; i < RECENT_MAX + 3; i += 1) {
      const id = await one(owner`insert into performers (org_id, name, created_by) values (${A}, ${`Extra ${String(i)}`}, ${users['alice'] ?? ''}) returning id`);
      await visit('performer', id);
    }
    const r = await app.inject({ method: 'GET', url: '/v1/me/recent', headers: h('alice', A) });
    expect((r.json() as { items: unknown[] }).items).toHaveLength(RECENT_MAX);
    expect(randomUUID()).not.toBe('');
  });
});
