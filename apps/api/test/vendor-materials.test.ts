/**
 * A supplier's price list (0196, preview36's Fabric Library): kept per supplier, refused in words when
 * it cannot be kept, and never visible from another studio.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};

const call = (org: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[org] ?? '' })}`, 'x-org-id': org }, ...(payload === undefined ? {} : { payload }),
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Fabric Co'], [OTHER, 'Other Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${name.replace(' ', '').toLowerCase()}@materials.test`}) returning id`;
    users[org] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[org] ?? ''}::uuid, 'designer')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a supplier’s price list', () => {
  let vendor = '';

  it('keeps each material with its unit and price, listed by name, and refuses the same name twice', async () => {
    const made = await call(ORG, 'POST', '/v1/vendors', { name: 'Loom House', kind: 'fabric' });
    expect(made.statusCode, made.body).toBe(201);
    vendor = (made.json().vendor as { id: string }).id;
    const wool = await call(ORG, 'POST', `/v1/vendors/${vendor}/materials`, { name: 'Charcoal wool', unit: 'm', priceMinor: 380000 });
    expect(wool.statusCode, wool.body).toBe(201);
    const trim = await call(ORG, 'POST', `/v1/vendors/${vendor}/materials`, { name: 'Antique brass trim', unit: 'm', priceMinor: 90000, note: 'Sold by the reel' });
    expect(trim.statusCode, trim.body).toBe(201);
    const list = (await call(ORG, 'GET', `/v1/vendors/${vendor}/materials`)).json() as { materials: { name: string; unit: string; priceMinor: number; currency: string; note: string | null }[] };
    expect(list.materials.map((m) => [m.name, m.unit, m.priceMinor, m.currency, m.note])).toEqual([
      ['Antique brass trim', 'm', 90000, 'INR', 'Sold by the reel'],
      ['Charcoal wool', 'm', 380000, 'INR', null],
    ]);
    const again = await call(ORG, 'POST', `/v1/vendors/${vendor}/materials`, { name: '  charcoal WOOL ', unit: 'm', priceMinor: 1 });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ error: 'Loom House already lists charcoal WOOL.' });
  });

  it('refuses in words what a costing line could not carry', async () => {
    const bad = async (payload: Record<string, unknown>) => (await call(ORG, 'POST', `/v1/vendors/${vendor}/materials`, payload)).json() as { error: string };
    expect(await bad({ name: '', unit: 'm', priceMinor: 1 })).toEqual({ error: 'Name the material in 1 to 120 characters.' });
    expect(await bad({ name: 'Velvet', unit: 'day', priceMinor: 1 })).toEqual({ error: 'Choose a unit: m, pc, set, pair, lot.' });
    expect(await bad({ name: 'Velvet', unit: 'm', priceMinor: -5 })).toEqual({ error: 'Give a price of zero or more.' });
    expect(await bad({ name: 'Velvet', unit: 'm', priceMinor: 1.5 })).toEqual({ error: 'Give a price of zero or more.' });
    expect(await bad({ name: 'Velvet', unit: 'm', priceMinor: 1, currency: 'rupees' })).toEqual({ error: 'A currency is three capital letters, such as INR.' });
    expect(await bad({ name: 'Velvet', unit: 'm', priceMinor: 1, rating: 5 })).toEqual({ error: 'unknown field(s): rating' });
  });

  it('is not seen, added to or removed from another studio', async () => {
    expect((await call(OTHER, 'GET', `/v1/vendors/${vendor}/materials`)).statusCode).toBe(404);
    expect((await call(OTHER, 'POST', `/v1/vendors/${vendor}/materials`, { name: 'Velvet', unit: 'm', priceMinor: 1 })).statusCode).toBe(404);
    const [m] = await owner<{ id: string }[]>`select id from vendor_materials where vendor_id = ${vendor}::uuid and name = 'Charcoal wool'`;
    expect((await call(OTHER, 'DELETE', `/v1/vendors/${vendor}/materials/${m?.id ?? ''}`)).statusCode).toBe(404);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from vendor_materials where vendor_id = ${vendor}::uuid`;
    expect(n).toBe(2);
  });

  it('removes one material by its identity, and only from its own supplier', async () => {
    const [m] = await owner<{ id: string }[]>`select id from vendor_materials where vendor_id = ${vendor}::uuid and name = 'Charcoal wool'`;
    const other = await call(ORG, 'POST', '/v1/vendors', { name: 'Second Loom', kind: 'fabric' });
    const second = (other.json().vendor as { id: string }).id;
    expect((await call(ORG, 'DELETE', `/v1/vendors/${second}/materials/${m?.id ?? ''}`)).statusCode).toBe(404);
    const gone = await call(ORG, 'DELETE', `/v1/vendors/${vendor}/materials/${m?.id ?? ''}`);
    expect(gone.statusCode, gone.body).toBe(200);
    expect((gone.json() as { materials: { name: string }[] }).materials.map((x) => x.name)).toEqual(['Antique brass trim']);
  });
});
