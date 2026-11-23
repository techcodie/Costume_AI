/**
 * WHAT EACH CLIENT WAS BILLED THIS FINANCIAL YEAR (preview36 completion,
 * Clients 7632: "YTD revenue" per client).
 *
 * The year is India's financial year, 1 April to 31 March, worked out from the
 * database's date. This file computes the expected boundary itself, in
 * JavaScript, from that same date — not by repeating the route's SQL — and puts
 * a bill on each side of both edges. Only sent and paid bills count; drafts and
 * void bills do not; currencies are never added together; another org sees
 * nothing. Every figure is matched to its client by id.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let lantern = '';
let quiet = '';
let okafor = '';
let first = '';
let last = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });

interface Billed { financialYear: { from: string; to: string }; clients: { kind: string; id: string; totals: { currency: string; totalMinor: number; bills: number }[] }[] }
const billed = async (who = ana, org = ORG): Promise<Billed> => {
  const r = await app.inject({ method: 'GET', url: '/v1/sales-bills/by-client', headers: as(who, org) });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Billed;
};

/** A bill with lines of [quantity, rate in paise]. */
async function bill(client: { house?: string; personal?: string }, issuedOn: string, status: 'draft' | 'sent' | 'paid' | 'void', lines: [number, number][], currency = 'INR'): Promise<void> {
  const [b] = await owner<{ id: string }[]>`
    insert into sales_bills (org_id, production_house_id, personal_client_id, issued_on, status, paid_on, currency, created_by)
    values (${ORG}, ${client.house ?? null}, ${client.personal ?? null}, ${issuedOn}::date, ${status},
            ${status === 'paid' ? issuedOn : null}::date, ${currency}, ${ana}::uuid) returning id`;
  for (const [i, [q, rate]] of lines.entries()) {
    await owner`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, sort, created_by)
      values (${ORG}, ${b?.id ?? ''}, ${`Line ${i + 1}`}, ${q}, ${rate}, ${i}, ${ana}::uuid)`;
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  // The boundary, from the database's own date: April-to-March, so January to March belong to the year that began last April.
  const [d] = await owner<{ d: string }[]>`select current_date::text as d`;
  const [y, m] = (d?.d ?? '').split('-').map(Number);
  const startYear = (m ?? 0) >= 4 ? (y ?? 0) : (y ?? 0) - 1;
  first = `${startYear}-04-01`;
  last = `${startYear + 1}-03-31`;

  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@cb.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  const [h1] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${ana}::uuid) returning id`;
  const [h2] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Quiet Hour Films', ${ana}::uuid) returning id`;
  const [c] = await owner<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'A. Okafor', ${ana}::uuid) returning id`;
  lantern = h1?.id ?? ''; quiet = h2?.id ?? ''; okafor = c?.id ?? '';

  // Lantern, in rupees: the first day of the year (paid) and the last (sent) count — 2 × ₹100 + ₹50.50, and ₹30.
  await bill({ house: lantern }, first, 'paid', [[2, 10_000], [1, 5_050]]);
  await bill({ house: lantern }, last, 'sent', [[1, 3_000]]);
  // ...the day before it began and the day after it ends do not; nor a draft, nor a void bill.
  await bill({ house: lantern }, `${Number(first.slice(0, 4))}-03-31`, 'paid', [[1, 99_900]]);
  await bill({ house: lantern }, `${Number(first.slice(0, 4)) + 1}-04-01`, 'sent', [[1, 88_800]]);
  await bill({ house: lantern }, first, 'draft', [[1, 77_700]]);
  await bill({ house: lantern }, first, 'void', [[1, 66_600]]);
  // ...and dollars stay dollars: one sent bill of 1.5 × $40.
  await bill({ house: lantern }, first, 'sent', [[1.5, 4_000]], 'USD');
  // Quiet Hour has only a draft: no figure at all.
  await bill({ house: quiet }, first, 'draft', [[1, 12_300]]);
  // A personal client, one sent bill.
  await bill({ personal: okafor }, last, 'sent', [[3, 2_500]]);

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@cb.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('billed this financial year, per client', () => {
  it('names the year it counts: 1 April to 31 March', async () => {
    expect((await billed()).financialYear).toEqual({ from: first, to: last });
  });

  it('counts sent and paid bills inside the year, per currency, and nothing else', async () => {
    const b = await billed();
    expect(b.clients).toHaveLength(2);
    const house = b.clients.find((c) => c.kind === 'house' && c.id === lantern);
    expect(house?.totals).toEqual([
      { currency: 'INR', totalMinor: 2 * 10_000 + 5_050 + 3_000, bills: 2 },
      { currency: 'USD', totalMinor: 6_000, bills: 1 },
    ]);
    expect(b.clients.find((c) => c.kind === 'personal' && c.id === okafor)?.totals).toEqual([{ currency: 'INR', totalMinor: 7_500, bills: 1 }]);
  });

  it('a client with only a draft has no figure — absent, not zero', async () => {
    expect((await billed()).clients.some((c) => c.id === quiet)).toBe(false);
  });

  it('another org sees none of it', async () => {
    expect((await billed(outsider, OTHER)).clients).toEqual([]);
  });
});
