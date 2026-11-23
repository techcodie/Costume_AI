/**
 * THE REMAINING SECTIONS (prototype parity, Prompt 11) — Content Studio's
 * scripts with the parser's pages and a logline, Reports counts equal to the
 * stored rows, project status, house place, content-type counts and the
 * dashboard tiles. A second org shows scope.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';
const OTHER = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let projectId = '';
let scriptId = '';
let houseId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'PUT' | 'PATCH', url: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  ana = (await owner<{ id: string }[]>`insert into users (email, display_name) values ('a@r.test', 'Ana Brook') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  houseId = (await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${ana}::uuid) returning id`)[0]?.id ?? '';
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title, production_house_id, content_type) values (${ORG}, 'Harbour Lights', ${houseId}, 'feature') returning id`)[0]?.id ?? '';
  await owner`insert into projects (org_id, title, content_type) values (${ORG}, 'Second Feature', 'feature')`;
  scriptId = (await owner<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count, scene_count)
    values (${ORG}, ${projectId}, ${'a9'.repeat(32)}, 'fountain', 'test', 112, 84) returning id`)[0]?.id ?? '';
  await owner`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${ana}::uuid), (${ORG}, 'Gold Thread', ${ana}::uuid)`;
  await owner`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
    values (${ORG}, ${scriptId}, 'c:VESNA:p:z1', 50000, 'INR', current_date, ${ana}::uuid)`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  outsider = (await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('content studio', () => {
  it('lists scripts with the parser’s pages and scenes; a logline is written, read and removed', async () => {
    const before = (await call('GET', '/v1/content-studio/scripts', undefined, as(ana))).json().scripts as Record<string, unknown>[];
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({ pageCount: 112, sceneCount: 84, projectTitle: 'Harbour Lights', logline: null });
    await call('PUT', `/v1/scripts/${scriptId}/logline`, { logline: 'A widow returns to the harbour town.' }, as(ana));
    expect((await call('GET', '/v1/content-studio/scripts', undefined, as(ana))).json().scripts[0]).toMatchObject({ logline: 'A widow returns to the harbour town.', loglineBy: 'Ana Brook' });
    await call('PUT', `/v1/scripts/${scriptId}/logline`, { logline: '' }, as(ana));
    expect((await call('GET', '/v1/content-studio/scripts', undefined, as(ana))).json().scripts[0].logline).toBeNull();
    expect((await call('PUT', `/v1/scripts/${scriptId}/logline`, { logline: 'x' }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('reports, projects, houses, content types, dashboard', () => {
  it('report counts equal the stored rows', async () => {
    const counts = (await call('GET', '/v1/reports/counts', undefined, as(ana))).json().counts as Record<string, number>;
    const [db] = await owner<Record<string, number>[]>`select
      (select count(*)::int from projects where org_id = ${ORG}) as productions, (select count(*)::int from scripts where org_id = ${ORG}) as scripts`;
    expect(counts).toMatchObject({ productions: db?.productions, scripts: db?.scripts, vouchers: 1, sales_bills: 0 });
    expect((await call('GET', '/v1/reports/counts', undefined, as(outsider, OTHER))).json().counts).toMatchObject({ productions: 0, scripts: 0 });
  });

  it('a project’s status is set from a closed list; a house takes a city and a year', async () => {
    expect((await call('PATCH', `/v1/projects/${projectId}/status`, { status: 'released' }, as(ana))).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/projects/${projectId}/status`, { status: 'wrapped' }, as(ana))).json()).toEqual({ status: 'wrapped' });
    expect((await call('PATCH', `/v1/production-houses/${houseId}/place`, { city: 'Mumbai', foundedYear: 1998 }, as(ana))).statusCode).toBe(200);
    const houses = (await call('GET', '/v1/production-houses/overview', undefined, as(ana))).json().houses as Record<string, unknown>[];
    expect(houses[0]).toMatchObject({ name: 'Lantern Pictures', city: 'Mumbai', foundedYear: 1998, productions: 1, wrapped: 1 });
    const projects = (await call('GET', '/v1/projects/overview', undefined, as(ana))).json().projects as Record<string, unknown>[];
    expect(projects.find((p) => p['id'] === projectId)).toMatchObject({ status: 'wrapped', scenes: 84, houseName: 'Lantern Pictures', scripts: 1 });
    // Its characters: the rows its roster lists (preview36's "Characters · scenes" on a project card) — none yet, then two.
    expect(projects.find((p) => p['id'] === projectId)?.['characters']).toBe(0);
    await owner`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna'), (${ORG}, ${projectId}::uuid, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic')`;
    const again = (await call('GET', '/v1/projects/overview', undefined, as(ana))).json().projects as Record<string, unknown>[];
    expect(again.find((p) => p['id'] === projectId)?.['characters']).toBe(2);
    expect(again.find((p) => p['id'] !== projectId)?.['characters']).toBe(0);
  });

  it('content types count productions; the dashboard tiles count rows', async () => {
    expect((await call('GET', '/v1/content-types/counts', undefined, as(ana))).json().counts).toEqual({ feature: 2 });
    // One production is wrapped now: 2 - 1 = 1 active. 84 scenes from the one parsed script. 2 vendors. ₹500 this month.
    expect((await call('GET', '/v1/dashboard/tiles', undefined, as(ana))).json()).toEqual({
      activeProductions: 1, scenesParsed: 84, vendors: 2, spendThisMonth: [{ currency: 'INR', totalMinor: 50000 }] });
  });
});
