/**
 * UPDATE 5 · PROMPT 15e — what changed, and who changed it.
 *
 * Pinned here:
 *   - a change and its record land together: a costume added, a character
 *     measured and a production created each write one row in the same
 *     transaction; a refused write writes none;
 *   - the feed is newest first by (created_at, id), with the person's name,
 *     filtered by person and by kind, and paged by cursor — never by offset;
 *   - a row whose record was deleted keeps its summary and says `removed`;
 *   - another organisation's production is a 404 and its rows never appear in
 *     this organisation's feed;
 *   - the log is append-only: the API role is refused an UPDATE by the
 *     trigger's name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { PAGE } from '../src/activity.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

let app: FastifyInstance;
let owner: postgres.Sql;
const u: Record<string, string> = {};
const ids: Record<string, string> = {};

interface Feed { events: { id: string; verb: string; kind: string; identity: string; summary: string; removed: boolean; actor: { id: string; name: string | null } }[]; next: string | null; people: { id: string; name: string }[] }
const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: u[who] ?? '' })}`, 'x-org-id': org, 'content-type': 'application/json' });
const feed = async (path: string, who = 'alice', org = ORG): Promise<{ status: number; body: Feed }> => {
  const r = await app.inject({ method: 'GET', url: path, headers: h(who, org) });
  return { status: r.statusCode, body: r.json() as Feed };
};
const count = async (): Promise<number> => (await owner<{ n: number }[]>`select count(*)::int as n from activity_events where org_id = ${ORG}`)[0]?.n ?? -1;
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Log Co'), (${OTHER}, ${OTHER}, 'Elsewhere Co')`;
  for (const [who, org, name] of [['alice', ORG, 'Alice Designer'], ['bea', ORG, 'Bea Assistant'], ['olga', OTHER, 'Olga']] as const) {
    u[who] = await one(owner`insert into users (email, display_name) values (${`${who}@log.test`}, ${name}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${u[who] ?? ''}::uuid, 'designer')`;
  }
  ids['project'] = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Log Film') returning id`);
  ids['vesna'] = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids['project'] ?? ''}, 'VESNA', 'Vesna') returning id`);
  ids['otherProject'] = await one(owner`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`);
  await owner`insert into activity_events (org_id, project_id, actor_user_id, verb, entity_kind, entity_identity, summary)
    values (${OTHER}, ${ids['otherProject'] ?? ''}, ${u['olga'] ?? ''}, 'created', 'production', ${ids['otherProject'] ?? ''}, 'Created the production Elsewhere Film')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a change and its record land together', () => {
  it('measuring, adding a costume and creating a production each write one row; a refused write writes none', async () => {
    const before = await count();
    const measured = await app.inject({
      method: 'PUT', url: `/v1/characters/${ids['vesna'] ?? ''}/measurements?projectId=${ids['project'] ?? ''}`,
      headers: h('alice'), payload: { chestCm: 102, waistCm: 80 },
    });
    expect(measured.statusCode, measured.body).toBe(200);
    expect(await count()).toBe(before + 1);
    const refused = await app.inject({
      method: 'PUT', url: `/v1/characters/${ids['vesna'] ?? ''}/measurements?projectId=${ids['project'] ?? ''}`,
      headers: h('alice'), payload: { chestCm: -5 },
    });
    expect(refused.statusCode).toBe(400);
    expect(await count(), 'a refused write recorded something').toBe(before + 1);
    const costume = await app.inject({
      method: 'POST', url: `/v1/characters/${ids['vesna'] ?? ''}/costumes?projectId=${ids['project'] ?? ''}`,
      headers: h('bea'), payload: { name: 'Wedding' },
    });
    expect(costume.statusCode, costume.body).toBe(201);
    ids['costume'] = (costume.json() as { id: string }).id;
    const production = await app.inject({ method: 'POST', url: '/v1/projects', headers: h('alice'), payload: { title: 'Second Film' } });
    expect(production.statusCode, production.body).toBe(201);
    expect(await count()).toBe(before + 3);
  });
});

describe('the feed', () => {
  it('is newest first, names the person, and carries what was written at the time', async () => {
    const r = await feed(`/v1/projects/${ids['project'] ?? ''}/activity`);
    expect(r.status).toBe(200);
    expect(r.body.events.map((e) => [e.verb, e.kind, e.summary])).toEqual([
      ['created', 'costume', 'Added the costume Wedding for Vesna'],
      ['measured', 'character', 'Measured Vesna: chest 102 cm, waist 80 cm'],
    ]);
    expect(r.body.events.map((e) => e.actor.name)).toEqual(['Bea Assistant', 'Alice Designer']);
    expect(r.body.people.map((p) => p.name)).toEqual(['Alice Designer', 'Bea Assistant']);
  });

  it('filters by person and by kind', async () => {
    const byBea = await feed(`/v1/projects/${ids['project'] ?? ''}/activity?person=${u['bea'] ?? ''}`);
    expect(byBea.body.events.map((e) => e.kind)).toEqual(['costume']);
    const characters = await feed(`/v1/projects/${ids['project'] ?? ''}/activity?kind=character`);
    expect(characters.body.events.map((e) => e.verb)).toEqual(['measured']);
  });

  it('pages by cursor, never by offset', async () => {
    const rows = Array.from({ length: PAGE + 2 }, (_, i) => ({
      org_id: ORG, project_id: ids['project'], actor_user_id: u['alice'], verb: 'updated', entity_kind: 'production',
      entity_identity: ids['project'], summary: `Edit ${String(i)}`,
    }));
    await owner`insert into activity_events ${owner(rows as never)}`;
    const first = await feed(`/v1/projects/${ids['project'] ?? ''}/activity`);
    expect(first.body.events).toHaveLength(PAGE);
    expect(first.body.next).not.toBeNull();
    const second = await feed(`/v1/projects/${ids['project'] ?? ''}/activity?before=${encodeURIComponent(first.body.next ?? '')}`);
    const seen = new Set(first.body.events.map((e) => e.id));
    expect(second.body.events.length).toBeGreaterThan(0);
    expect(second.body.events.filter((e) => seen.has(e.id)), 'a row appeared on two pages').toEqual([]);
  });

  it('a deleted record keeps its row and its summary, and says removed', async () => {
    await owner`delete from costumes where id = ${ids['costume'] ?? ''}`;
    const r = await feed(`/v1/projects/${ids['project'] ?? ''}/activity?kind=costume`);
    expect(r.body.events.map((e) => [e.summary, e.removed])).toEqual([['Added the costume Wedding for Vesna', true]]);
    const c = await feed(`/v1/projects/${ids['project'] ?? ''}/activity?kind=character`);
    expect(c.body.events.map((e) => e.removed)).toEqual([false]);
  });
});

describe('inside the organisation', () => {
  it('another organisation’s production is a 404, and its rows never reach this feed', async () => {
    expect((await feed(`/v1/projects/${ids['otherProject'] ?? ''}/activity`)).status).toBe(404);
    const all = await feed('/v1/activity-log');
    expect(all.body.events.some((e) => e.summary.includes('Elsewhere'))).toBe(false);
    const theirs = await feed('/v1/activity-log', 'olga', OTHER);
    expect(theirs.body.events.map((e) => e.summary)).toEqual(['Created the production Elsewhere Film']);
  });

  it('the API role cannot rewrite the log: refused by the trigger, by name', async () => {
    const app2 = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      let caught: { constraint_name?: string } | undefined;
      try {
        await app2.begin(async (tx) => {
          await tx`select set_config('app.current_org', ${ORG}, true)`;
          await tx`update activity_events set summary = 'rewritten'`;
        });
      } catch (error) {
        caught = error as { constraint_name?: string };
      }
      expect(caught?.constraint_name).toBe('activity_events_append_only');
    } finally {
      await app2.end({ timeout: 5 });
    }
  });
});
