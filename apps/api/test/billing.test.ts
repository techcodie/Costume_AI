/**
 * BILLING (prototype parity, Prompt 6) — purchase bills with paid / pending /
 * overdue, sales bills, the summary and expenses figures, purchase orders and
 * shipments across productions, vendor spend, and the vendor CSV import.
 *
 * Every figure is asserted against rows this file wrote, the arithmetic beside
 * it. A second org shows the scope. Dates are relative to the database's
 * current_date so the "this year / this quarter" filters cannot rot.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { invoiceReference } from '../src/routes/billing.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
const OTHER = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let projectId = '';
let scriptId = '';
let vendorId = '';
let houseId = '';
let clientId = '';
let today = '';
let paidId = '';
let overdueId = '';
let pendingId = '';
let correctedId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const [d] = await owner<{ d: string }[]>`select current_date::text as d`;
  today = d?.d ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@b.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version)
    values (${ORG}, ${projectId}, ${'c9'.repeat(32)}, 'fountain', 'test') returning id`;
  scriptId = s?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into vendors (org_id, name, kind, created_by) values (${ORG}, 'Needle Row', 'tailor', ${ana}::uuid) returning id`;
  vendorId = v?.id ?? '';
  const [h] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${ana}::uuid) returning id`;
  houseId = h?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'A. Okafor', ${ana}::uuid) returning id`;
  clientId = c?.id ?? '';

  // Four invoices this month: paid (vendor), overdue, pending, and one corrected by a fifth.
  const spend = async (key: string, amount: number, extra: { vendor?: string; due?: string; paid?: string; supersedes?: string } = {}) => {
    const [r] = await owner<{ id: string }[]>`
      insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by, vendor_id, due_on, paid_on, supersedes)
      values (${ORG}, ${scriptId}, ${key}, ${amount}, 'INR', ${today}::date, ${ana}::uuid, ${extra.vendor ?? null}, ${extra.due ?? null}::date,
              ${extra.paid ?? null}::date, ${extra.supersedes ?? null})
      returning id`;
    return r?.id ?? '';
  };
  paidId = await spend('c:VESNA:p:k1', 100_000, { vendor: vendorId, paid: today });
  overdueId = await spend('c:VESNA:p:k2', 20_000, { due: '2000-01-01' });
  pendingId = await spend('c:VESNA:p:k3', 5_000, { due: '2999-01-01' });
  correctedId = await spend('c:VESNA:p:k4', 9_999);
  const fix = await spend('c:VESNA:p:k4', 7_000, { supersedes: correctedId });
  await owner`update wardrobe_spend set superseded_by = ${fix}::uuid where id = ${correctedId}::uuid`;

  const [po] = await owner<{ id: string }[]>`
    insert into purchase_orders (org_id, project_id, vendor_id, title, status, ordered_on, due_on, currency, created_by)
    values (${ORG}, ${projectId}, ${vendorId}, 'Six waistcoats', 'sent', ${today}::date, '2999-01-01', 'INR', ${ana}::uuid) returning id`;
  await owner`insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, created_by)
    values (${ORG}, ${po?.id ?? ''}, 'Waistcoat', 6, 'pc', 2500, ${ana}::uuid)`;
  await owner`insert into shipments (org_id, project_id, title, from_label, to_label, status, created_by)
    values (${ORG}, ${projectId}, 'Fittings to set', 'Workshop', 'Stage 4', 'pickup_pending', ${ana}::uuid)`;

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`;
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

describe('purchase bills', () => {
  it('lists every recorded invoice with its pay status and state, matched by id', async () => {
    const r = await call('GET', '/v1/purchase-bills');
    expect(r.statusCode, r.body).toBe(200);
    const bills = r.json().bills as { id: string; payStatus: string; state: string; vendorName: string | null; projectTitle: string }[];
    expect(bills).toHaveLength(5);
    const byId = new Map(bills.map((b) => [b.id, b]));
    expect(byId.get(paidId)).toMatchObject({ payStatus: 'paid', vendorName: 'Needle Row', projectTitle: 'Harbour Lights', state: 'current' });
    expect(byId.get(overdueId)?.payStatus).toBe('overdue');
    expect(byId.get(pendingId)?.payStatus).toBe('pending');
    expect(byId.get(correctedId)?.state).toBe('corrected');
  });

  it('mark paid sets the date on a current invoice; a corrected one is refused; the amount cannot be sent', async () => {
    expect((await call('PATCH', `/v1/spend/${pendingId}/payment`, { amountMinor: 1 })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/spend/${correctedId}/payment`, { paidOn: today })).statusCode).toBe(409);
    expect((await call('PATCH', `/v1/spend/${pendingId}/payment`, { paidOn: 'yesterday' })).statusCode).toBe(400);
    const r = await call('PATCH', `/v1/spend/${pendingId}/payment`, { paidOn: today });
    expect(r.statusCode, r.body).toBe(200);
    const bills = (await call('GET', '/v1/purchase-bills')).json().bills as { id: string; payStatus: string; paidOn: string | null }[];
    expect(bills.find((b) => b.id === pendingId)).toMatchObject({ payStatus: 'paid', paidOn: today });
  });

  it('another org sees none of them and cannot mark one', async () => {
    const r = await call('GET', '/v1/purchase-bills', undefined, as(outsider, OTHER));
    expect(r.json().bills).toEqual([]);
    expect((await call('PATCH', `/v1/spend/${overdueId}/payment`, { paidOn: today }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('sales bills', () => {
  let billId = '';
  it('bills a house: reference derived from the id, total computed from lines', async () => {
    const r = await call('POST', '/v1/sales-bills', {
      productionHouseId: houseId, projectId, issuedOn: today, currency: 'INR',
      lines: [{ description: 'Costume design, 10 days', quantity: 10, rateMinor: 1_500_000 }, { description: 'Fittings', quantity: 1.5, rateMinor: 200_001 }],
    });
    expect(r.statusCode, r.body).toBe(201);
    const bill = r.json().bill as { id: string; reference: string; totalMinor: number; client: { kind: string; name: string }; status: string };
    billId = bill.id;
    expect(bill.reference).toBe(invoiceReference(bill.id));
    expect(bill.reference).toMatch(/^INV-[0-9A-F]{8}$/);
    // 10 × 1,500,000 + round(1.5 × 200,001 = 300,001.5) = 15,000,000 + 300,002 = 15,300,002
    expect(bill.totalMinor).toBe(15_300_002);
    expect(bill.client).toMatchObject({ kind: 'house', name: 'Lantern Pictures' });
    expect(bill.status).toBe('draft');
  });

  it('refuses both clients, neither client, a bad currency, a due date before issue, and a bad line', async () => {
    const base = { issuedOn: today, currency: 'INR' };
    expect((await call('POST', '/v1/sales-bills', { ...base, productionHouseId: houseId, personalClientId: clientId })).statusCode).toBe(400);
    expect((await call('POST', '/v1/sales-bills', base)).statusCode).toBe(400);
    expect((await call('POST', '/v1/sales-bills', { ...base, personalClientId: clientId, currency: 'rs' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/sales-bills', { ...base, personalClientId: clientId, dueOn: '2000-01-01' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/sales-bills', { ...base, personalClientId: clientId, lines: [{ description: 'X', quantity: 0, rateMinor: 1 }] })).statusCode).toBe(400);
  });

  it('marking paid dates it today; a sent bill cannot be deleted, a draft can', async () => {
    const sent = await call('PATCH', `/v1/sales-bills/${billId}`, { status: 'sent' });
    expect(sent.json().bill.status).toBe('sent');
    expect((await call('DELETE', `/v1/sales-bills/${billId}`)).statusCode).toBe(409);
    const paid = await call('PATCH', `/v1/sales-bills/${billId}`, { status: 'paid' });
    expect(paid.json().bill).toMatchObject({ status: 'paid', paidOn: today });
    const draft = await call('POST', '/v1/sales-bills', { personalClientId: clientId, issuedOn: today, currency: 'INR' });
    expect(draft.json().bill.client).toMatchObject({ kind: 'personal', name: 'A. Okafor' });
    expect((await call('DELETE', `/v1/sales-bills/${draft.json().bill.id as string}`)).statusCode).toBe(204);
    expect((await call('GET', '/v1/sales-bills')).json().count).toBe(1);
  });

  it('another org sees none of them', async () => {
    expect((await call('GET', '/v1/sales-bills', undefined, as(outsider, OTHER))).json().bills).toEqual([]);
    expect((await call('PATCH', `/v1/sales-bills/${billId}`, { status: 'void' }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('summary and expenses, from recorded bills only', () => {
  it('summary: billed minus current expenses this year, per currency', async () => {
    const r = await call('GET', '/v1/billing/summary');
    expect(r.statusCode, r.body).toBe(200);
    // expenses: 100,000 + 20,000 + 5,000 + 7,000 (the correction, not 9,999) = 132,000
    expect(r.json().byCurrency).toEqual([{ currency: 'INR', billedMinor: 15_300_002, expensesMinor: 132_000, netMinor: 15_300_002 - 132_000 }]);
  });

  it('expenses: invoices by vendor kind, orders by vendor kind, and cash flow', async () => {
    const r = await call('GET', '/v1/billing/expenses');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { invoicesByCategory: unknown[]; ordersByCategory: unknown[]; cashFlow: unknown[]; basis: string };
    // tailor: the 100,000 paid invoice; unassigned: 20,000 + 5,000 + 7,000 = 32,000
    expect(body.invoicesByCategory).toEqual([
      { category: 'tailor', currency: 'INR', totalMinor: 100_000 },
      { category: 'unassigned', currency: 'INR', totalMinor: 32_000 },
    ]);
    // 6 × 2,500 = 15,000
    expect(body.ordersByCategory).toEqual([{ category: 'tailor', currency: 'INR', totalMinor: 15_000 }]);
    expect(body.cashFlow).toEqual([{ currency: 'INR', billedMinor: 15_300_002, paidMinor: 15_300_002, expensesMinor: 132_000, netMinor: 15_300_002 - 132_000 }]);
    expect(body.basis).toBe('recorded bills only');
  });

  it('a fresh org gets empty lists, not zeros', async () => {
    expect((await call('GET', '/v1/billing/summary', undefined, as(outsider, OTHER))).json().byCurrency).toEqual([]);
    expect((await call('GET', '/v1/billing/expenses', undefined, as(outsider, OTHER))).json().cashFlow).toEqual([]);
  });
});

describe('across productions', () => {
  it('purchase orders carry the production, vendor, PO reference and total', async () => {
    const orders = (await call('GET', '/v1/purchase-orders')).json().orders as Record<string, unknown>[];
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ projectTitle: 'Harbour Lights', vendorName: 'Needle Row', totalMinor: 15_000, status: 'sent' });
    expect(orders[0]?.['reference']).toMatch(/^PO-[0-9A-F]{8}$/);
  });

  it('shipments carry the production', async () => {
    const shipments = (await call('GET', '/v1/shipments')).json().shipments as Record<string, unknown>[];
    expect(shipments).toHaveLength(1);
    expect(shipments[0]).toMatchObject({ title: 'Fittings to set', projectTitle: 'Harbour Lights', trackingUrl: null });
  });

  it('vendor spend counts only current linked invoices', async () => {
    const r = (await call('GET', '/v1/vendor-spend')).json();
    expect(r.spend).toEqual([{ vendorId, currency: 'INR', totalMinor: 100_000, invoices: 1 }]);
    expect(r.orders).toEqual([{ vendorId, count: 1 }]);
  });

  it('another org sees no orders, shipments or spend', async () => {
    expect((await call('GET', '/v1/purchase-orders', undefined, as(outsider, OTHER))).json().orders).toEqual([]);
    expect((await call('GET', '/v1/shipments', undefined, as(outsider, OTHER))).json().shipments).toEqual([]);
    expect((await call('GET', '/v1/vendor-spend', undefined, as(outsider, OTHER))).json().spend).toEqual([]);
  });
});

describe('vendor import', () => {
  const good = [{ name: 'Gold Thread Co', kind: 'embroidery', city: 'Jaipur' }, { name: 'Indigo Vats', kind: 'dyer', email: 'hi@indigo.example' }];
  it('a dry run previews per-row results and saves nothing', async () => {
    const r = await call('POST', '/v1/vendors/import', { rows: good, dryRun: true });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ dryRun: true, imported: 0, errors: 0 });
    const [n] = await owner<{ n: string }[]>`select count(*)::text as n from vendors where org_id = ${ORG}`;
    expect(n?.n).toBe('1');
  });

  it('one bad row names its row and blocks the whole import', async () => {
    const r = await call('POST', '/v1/vendors/import', { rows: [...good, { name: 'X', kind: 'wizard' }, { name: '' }] });
    expect(r.json().errors).toBe(2);
    const results = r.json().results as { row: number; ok: boolean; error: string | null }[];
    expect(results.filter((x) => !x.ok).map((x) => x.row)).toEqual([3, 4]);
    const [n] = await owner<{ n: string }[]>`select count(*)::text as n from vendors where org_id = ${ORG}`;
    expect(n?.n).toBe('1');
  });

  it('all valid: every row saved, in this org only', async () => {
    const r = await call('POST', '/v1/vendors/import', { rows: good });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().imported).toBe(2);
    const names = await owner<{ name: string }[]>`select name from vendors where org_id = ${ORG} order by name`;
    expect(names.map((x) => x.name)).toEqual(['Gold Thread Co', 'Indigo Vats', 'Needle Row']);
    const [other] = await owner<{ n: string }[]>`select count(*)::text as n from vendors where org_id = ${OTHER}`;
    expect(other?.n).toBe('0');
  });
});
