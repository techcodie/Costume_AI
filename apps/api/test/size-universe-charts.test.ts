/**
 * THE SIZE UNIVERSE'S CHARTS — the teacher's Size charts tab (2 December 2026), 0147.
 *
 * A chart is empty until a person fills it. His template's values arrive only
 * when asked for, marked as starting values; a typed value replaces one, and
 * starting again never touches what a person typed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { startingValue } from '../src/size-universe/template.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER_ORG = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const otherAuth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`, 'x-org-id': OTHER_ORG });

interface Chart {
  saved: boolean; title: string | null; theme: string; measures: string[]; sizeFrom: number; sizeTo: number; labels: string[];
  values: { measure: string; sizeIndex: number; valueCm: number; source: 'start' | 'typed' }[]; filled?: number;
}
const KR = { country: 'KR', gender: 'women', category: 'Tops' };
const read = async (who = auth()): Promise<Chart> => {
  const r = await app.inject({ method: 'GET', url: '/v1/size-universe/chart?country=KR&gender=women&category=Tops', headers: who });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Chart;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Sizes Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('sizes@test') returning id`;
  userId = user?.id ?? '';
  const [other] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-sizes@test') returning id`;
  otherUserId = other?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the size charts', () => {
  it('his template, as his file computes it: the Indian table × the country, to the half centimetre', () => {
    // Women's bust at M (90 cm) in Korea (× 0.97) is 87.3, to the half: 87.5. Height is never scaled.
    expect(startingValue('KR', 'women', 'bust', 2)).toBe(87.5);
    expect(startingValue('JP', 'kids', 'height', 0)).toBe(92);
    // Where he has no value (a man's under-bust) there is none.
    expect(startingValue('IN', 'men', 'underbust', 2)).toBeNull();
  });

  it('a chart nobody has filled is EMPTY, with his category\'s measurements and his labels for the country', async () => {
    const c = await read();
    expect(c.saved).toBe(false);
    expect(c.values).toEqual([]);
    expect(c.measures).toEqual(['bust', 'waist', 'shoulder', 'sleeve', 'toplen']);
    expect(c.labels).toEqual(['44', '55', '66', '77', '88', '99', '110', '120']);
  });

  it('starting fills every empty cell with his values, each marked as a starting value', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/size-universe/chart/start', headers: auth(), payload: KR });
    expect(r.statusCode, r.body).toBe(200);
    const c = r.json() as Chart;
    expect(c.filled).toBe(5 * 8);
    expect(c.values).toHaveLength(40);
    expect(c.values.every((v) => v.source === 'start')).toBe(true);
    expect(c.values.find((v) => v.measure === 'bust' && v.sizeIndex === 2)?.valueCm).toBe(87.5);
  });

  it('a typed value replaces a starting one, and starting again never touches it', async () => {
    const typed = await app.inject({ method: 'PUT', url: '/v1/size-universe/chart/values', headers: auth(),
      payload: { ...KR, cells: [{ measure: 'bust', sizeIndex: 2, valueCm: 88 }, { measure: 'waist', sizeIndex: 7, valueCm: null }] } });
    expect(typed.statusCode, typed.body).toBe(200);
    const again = await app.inject({ method: 'POST', url: '/v1/size-universe/chart/start', headers: auth(), payload: KR });
    const c = again.json() as Chart;
    expect(c.values.find((v) => v.measure === 'bust' && v.sizeIndex === 2)).toEqual({ measure: 'bust', sizeIndex: 2, valueCm: 88, source: 'typed' });
    // The cleared cell was empty, so starting again refilled it — and only it.
    expect(c.filled).toBe(1);
  });

  it('keeps its title, brand, colour, measurements and range, and refuses what is not his', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/size-universe/chart', headers: auth(),
      payload: { ...KR, title: 'Lead cast tops', theme: '#C2557A', measures: ['bust', 'underbust'], sizeFrom: 1, sizeTo: 5 } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual(expect.objectContaining({ title: 'Lead cast tops', theme: '#c2557a', measures: ['bust', 'underbust'], sizeFrom: 1, sizeTo: 5 }));
    const bad = await app.inject({ method: 'PUT', url: '/v1/size-universe/chart', headers: auth(), payload: { ...KR, measures: ['chest'], sizeFrom: 9, theme: 'red' } });
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { errors: string[] }).errors).toHaveLength(3);
    const backwards = await app.inject({ method: 'PUT', url: '/v1/size-universe/chart', headers: auth(), payload: { ...KR, sizeFrom: 6 } });
    expect(backwards.statusCode).toBe(400);
    const cat = await app.inject({ method: 'GET', url: '/v1/size-universe/chart?country=KR&gender=men&category=Lehenga', headers: auth() });
    expect(cat.statusCode).toBe(400);
  });

  it('another studio sees its own empty chart, never this one', async () => {
    const c = await read(otherAuth());
    expect(c.saved).toBe(false);
    expect(c.values).toEqual([]);
  });
});
