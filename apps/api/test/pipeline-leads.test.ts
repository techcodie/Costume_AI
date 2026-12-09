/**
 * SIR'S 7 DECEMBER LEADS (0185; routes/pipeline-leads.ts).
 *
 * Pinned:
 *   - the board is his four columns and the lost leads, each column's count and per-currency total summed by the API
 *     from the stored rows, and a lead with no value COUNTED as such, never added as zero;
 *   - a lead is moved by its id, and the move records when it moved; a move to the column it is already in keeps
 *     its time;
 *   - "Won this month" is the won leads whose move to won falls in this month: a lead won last month is in the Won
 *     column and not in the month's total;
 *   - every problem with a lead is named at once, before anything is written;
 *   - a viewer reads the board and cannot change it; another studio sees none of it and cannot move it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { PipelineBoard, PipelineColumn } from '../src/routes/pipeline-leads.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d50185';
const OTHER = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d60185';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'designer' | 'viewer' | 'stranger';
const who: Record<Who, { id: string; org: string; role: string }> = {
  designer: { id: '', org: STUDIO, role: 'owner' },
  viewer: { id: '', org: STUDIO, role: 'viewer' },
  stranger: { id: '', org: OTHER, role: 'owner' },
};
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const as = (k: Who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org }, remoteAddress: '203.0.113.9',
  ...(payload === undefined ? {} : { payload }),
});
const board = async (k: Who): Promise<PipelineBoard> => (await as(k, 'GET', '/v1/pipeline')).json() as PipelineBoard;
const col = (b: PipelineBoard, key: string): PipelineColumn => {
  const c = key === 'lost' ? b.lost : b.columns.find((x) => x.key === key);
  if (c === undefined) throw new Error(`no column ${key}`);
  return c;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Saffron Lane Studio'), (${OTHER}, ${OTHER}, 'Northern Lights Studio')`;
  for (const k of Object.keys(who) as Who[]) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at, persona)
      values (${`${k}@pipeline.test`}, ${`Person ${k}`}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${who[k].role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const ids = { film: '', ad: '', series: '', old: '' };

describe('the board', () => {
  it('is his four columns and lost, all empty, before any lead is added: no figure is invented', async () => {
    const b = await board('designer');
    expect(b.columns.map((c) => [c.key, c.label])).toEqual([['new', 'New'], ['contacted', 'Contacted'], ['quoted', 'Quoted'], ['won', 'Won']]);
    expect(b.lost).toMatchObject({ key: 'lost', label: 'Lost', count: 0, totals: [], unvalued: 0, leads: [] });
    for (const c of b.columns) expect(c).toMatchObject({ count: 0, totals: [], unvalued: 0, leads: [] });
    expect(b.wonThisMonth).toMatchObject({ count: 0, totals: [], unvalued: 0 });
    expect(b.wonThisMonth.month).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    expect(b.canWrite).toBe(true);
  });

  it('names every problem with a lead at once, and writes nothing', async () => {
    const r = await as('designer', 'POST', '/v1/pipeline/leads', { title: '  ', valueMinor: 5000, contactPhone: 'call me', contactEmail: 'nobody' });
    expect(r.statusCode).toBe(400);
    const errors = (r.json() as { errors: string[] }).errors;
    expect(errors).toEqual(expect.arrayContaining(['title is required', 'client is required', 'a value needs its currency, three capital letters (INR)']));
    expect(errors.some((e) => e.startsWith('a phone number'))).toBe(true);
    expect(errors.some((e) => e.startsWith('an email address'))).toBe(true);
    expect((await as('designer', 'POST', '/v1/pipeline/leads', { title: 'Ad film', client: 'Kesar', stage: 'negotiation' })).statusCode).toBe(400);
    expect((await as('designer', 'POST', '/v1/pipeline/leads', { title: 'Ad film', client: 'Kesar', valueMinor: -1, currency: 'INR' })).statusCode).toBe(400);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from pipeline_leads`;
    expect(n?.n).toBe(0);
  });

  it('adds leads to New, totals the valued ones per currency, and counts the one with no value', async () => {
    const add = async (payload: Record<string, unknown>): Promise<string> => {
      const r = await as('designer', 'POST', '/v1/pipeline/leads', payload);
      expect(r.statusCode, r.body).toBe(201);
      return (r.json() as { id: string }).id;
    };
    ids.film = await add({ title: 'Feature film · period costumes', client: 'Northlight Films', valueMinor: 45_000_000, currency: 'INR',
      contactName: 'Asha Rao', contactPhone: '+91 98765 43210', contactEmail: 'asha@northlight.example', note: 'Wants two looks per lead' });
    ids.ad = await add({ title: 'Ad film', client: 'Kesar Foods', valueMinor: 12_000_000, currency: 'INR' });
    ids.series = await add({ title: 'Web series · season two', client: 'Monsoon Originals' });
    const b = await board('designer');
    const fresh = col(b, 'new');
    expect(fresh.count).toBe(3);
    expect(fresh.unvalued).toBe(1);
    // The total is the stored rows' own sum, read here from the database rather than restated.
    const [sum] = await owner<{ s: string }[]>`select sum(value_minor)::text as s from pipeline_leads where stage = 'new' and currency = 'INR'`;
    expect(fresh.totals).toEqual([{ currency: 'INR', minor: Number(sum?.s ?? -1) }]);
    const series = fresh.leads.find((l) => l.id === ids.series);
    expect(series).toMatchObject({ valueMinor: null, currency: null, stage: 'new', createdBy: 'Person designer' });
    expect(fresh.leads.find((l) => l.id === ids.film)).toMatchObject({ contactName: 'Asha Rao', contactPhone: '+91 98765 43210', note: 'Wants two looks per lead' });
  });

  it('moves a lead by its id, records when it moved, and keeps the time on a move to where it already is', async () => {
    const before = (await owner<{ t: Date }[]>`select stage_changed_at as t from pipeline_leads where id = ${ids.ad}`)[0]?.t;
    const r = await as('designer', 'PATCH', `/v1/pipeline/leads/${ids.ad}`, { stage: 'contacted' });
    expect(r.statusCode, r.body).toBe(200);
    const b = (r.json() as { board: PipelineBoard }).board;
    expect(col(b, 'contacted').leads.map((l) => l.id)).toEqual([ids.ad]);
    expect(col(b, 'new').leads.map((l) => l.id)).not.toContain(ids.ad);
    const [moved] = await owner<{ stage: string; t: Date }[]>`select stage, stage_changed_at as t from pipeline_leads where id = ${ids.ad}`;
    expect(moved?.stage).toBe('contacted');
    expect(moved?.t.getTime()).toBeGreaterThan(before?.getTime() ?? Number.POSITIVE_INFINITY);
    await as('designer', 'PATCH', `/v1/pipeline/leads/${ids.ad}`, { stage: 'contacted', note: 'Called on Monday' });
    const [same] = await owner<{ t: Date; note: string }[]>`select stage_changed_at as t, note from pipeline_leads where id = ${ids.ad}`;
    expect(same?.t.getTime()).toBe(moved?.t.getTime());
    expect(same?.note).toBe('Called on Monday');
  });

  it('"Won this month" is the leads won this month: one won last month stays in Won and out of the month', async () => {
    for (const id of [ids.film, ids.series]) expect((await as('designer', 'PATCH', `/v1/pipeline/leads/${id}`, { stage: 'won' })).statusCode).toBe(200);
    const r = await as('designer', 'POST', '/v1/pipeline/leads', { title: 'Music video', client: 'Raag Records', valueMinor: 3_000_000, currency: 'INR', stage: 'won' });
    ids.old = (r.json() as { id: string }).id;
    await owner`update pipeline_leads set stage_changed_at = now() - interval '45 days' where id = ${ids.old}`;
    const b = await board('designer');
    expect(col(b, 'won').leads.map((l) => l.id).sort()).toEqual([ids.film, ids.series, ids.old].sort());
    expect(col(b, 'won').totals).toEqual([{ currency: 'INR', minor: 48_000_000 }]);
    expect(col(b, 'won').unvalued).toBe(1);
    const [month] = await owner<{ s: string; n: number }[]>`
      select sum(value_minor)::text as s, count(*)::int as n from pipeline_leads
      where stage = 'won' and stage_changed_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`;
    expect(b.wonThisMonth.count).toBe(month?.n ?? -1);
    expect(b.wonThisMonth.count).toBe(2);
    expect(b.wonThisMonth.totals).toEqual([{ currency: 'INR', minor: Number(month?.s ?? -1) }]);
    expect(b.wonThisMonth.unvalued).toBe(1);
  });

  it('a lead can be valued later, lost, and removed', async () => {
    const v = await as('designer', 'PATCH', `/v1/pipeline/leads/${ids.series}`, { valueMinor: 80_000_000, currency: 'INR' });
    expect(col((v.json() as { board: PipelineBoard }).board, 'won').unvalued).toBe(0);
    const l = await as('designer', 'PATCH', `/v1/pipeline/leads/${ids.ad}`, { stage: 'lost' });
    expect((l.json() as { board: PipelineBoard }).board.lost.leads.map((x) => x.id)).toEqual([ids.ad]);
    expect((await as('designer', 'PATCH', `/v1/pipeline/leads/${ids.ad}`, {})).statusCode).toBe(400);
    expect((await as('designer', 'DELETE', `/v1/pipeline/leads/${ids.ad}`)).statusCode).toBe(200);
    expect((await as('designer', 'DELETE', `/v1/pipeline/leads/${ids.ad}`)).statusCode).toBe(404);
    expect((await as('designer', 'PATCH', '/v1/pipeline/leads/not-an-id', { stage: 'won' })).statusCode).toBe(404);
  });
});

describe('who may', () => {
  it('a viewer reads the board and cannot add, move or remove a lead', async () => {
    const b = await board('viewer');
    expect(b.canWrite).toBe(false);
    expect(col(b, 'won').count).toBe(3);
    expect((await as('viewer', 'POST', '/v1/pipeline/leads', { title: 'Ad film', client: 'Kesar' })).statusCode).toBe(403);
    expect((await as('viewer', 'PATCH', `/v1/pipeline/leads/${ids.film}`, { stage: 'lost' })).statusCode).toBe(403);
    expect((await as('viewer', 'DELETE', `/v1/pipeline/leads/${ids.film}`)).statusCode).toBe(403);
  });

  it('another studio sees none of it and cannot move it', async () => {
    const b = await board('stranger');
    expect([...b.columns, b.lost].reduce((a, c) => a + c.count, 0)).toBe(0);
    expect((await as('stranger', 'PATCH', `/v1/pipeline/leads/${ids.film}`, { stage: 'lost' })).statusCode).toBe(404);
    expect((await as('stranger', 'DELETE', `/v1/pipeline/leads/${ids.film}`)).statusCode).toBe(404);
    const [still] = await owner<{ stage: string }[]>`select stage from pipeline_leads where id = ${ids.film}`;
    expect(still?.stage).toBe('won');
  });
});
