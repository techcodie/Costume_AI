/**
 * BILLING'S CREATE FORMS (preview36 completion, `BILL` / `billDoc`): a cash
 * expense, a voucher for a payment with no bill, a purchase order issued to
 * anybody, and a sales bill sent by email.
 *
 * PROPOSAL. `apps/api/**` is Ritik's area. Migration 0134.
 *
 * Every record is found by its id. A second org shows the scope on every
 * surface that names an id — including a receipt FILE, which is a row in
 * org_files and so is RLS's to refuse.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { invoiceReference } from '../src/routes/billing.js';
import { expenseReference, voucherReference } from '../src/routes/billing-forms.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
const OTHER = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let projectId = '';
let otherProjectId = '';
let characterId = '';
let strangerCharacter = '';
let tailorId = '';
let receiptId = '';
let theirFileId = '';
let houseId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@bf.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  const [p2] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Second Feature') returning id`;
  projectId = p?.id ?? ''; otherProjectId = p2?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  const [c2] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${otherProjectId}, 'DRAGUTIN', 'Dragutin') returning id`;
  characterId = c?.id ?? ''; strangerCharacter = c2?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into vendors (org_id, name, kind, created_by) values (${ORG}, 'Needle Row', 'tailor', ${ana}::uuid) returning id`;
  tailorId = v?.id ?? '';
  const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/receipt.png`}, ${'b'.repeat(64)}, 10, 'image/png', 'receipt.png', ${ana}::uuid) returning id`;
  receiptId = f?.id ?? '';
  const [h] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${ana}::uuid) returning id`;
  houseId = h?.id ?? '';

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@bf.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  const [tf] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${OTHER}, 'picture', ${`orgs/${OTHER}/theirs.png`}, ${'c'.repeat(64)}, 10, 'image/png', 'theirs.png', ${outsider}::uuid) returning id`;
  theirFileId = tf?.id ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a cash expense (design: Expenses → New expense)', () => {
  const base = { spentOn: '2026-11-10', vendorName: 'Crawford Market stall 14', category: 'Trims', amountMinor: 340_000, currency: 'INR', paidBy: 'Cash' };
  let id = '';

  it('is logged with every field the design asks for, its receipt and its tags, and listed with a derived reference', async () => {
    const r = await call('POST', '/v1/cash-expenses', {
      ...base, place: 'Crawford Market, Mumbai', purpose: 'Trims for the gown', quantity: 2.5, description: 'Gold braid, 12 m',
      receiptFileId: receiptId, projectId, sceneKey: 'p:abc123', characterId,
    });
    expect(r.statusCode, r.body).toBe(201);
    id = r.json().expense.id as string;
    expect(r.json().expense).toMatchObject({
      reference: expenseReference(id), spentOn: '2026-11-10', place: 'Crawford Market, Mumbai', vendorName: 'Crawford Market stall 14',
      purpose: 'Trims for the gown', category: 'Trims', quantity: 2.5, amountMinor: 340_000, currency: 'INR', paidBy: 'Cash',
      description: 'Gold braid, 12 m', receipt: { fileId: receiptId, fileName: 'receipt.png', fileType: 'image/png' },
      projectId, projectTitle: 'Harbour Lights', sceneKey: 'p:abc123', characterId, characterName: 'Vesna', createdBy: 'Ana Brook',
    });
    expect(expenseReference(id)).toMatch(/^EX-[0-9A-F]{8}$/);
    const list = (await call('GET', '/v1/cash-expenses')).json() as { expenses: { id: string }[]; count: number };
    expect(list.count).toBe(1);
    expect(list.expenses.map((e) => e.id)).toEqual([id]);
  });

  it('refuses what the form would refuse, naming the field', async () => {
    const refused = async (payload: Record<string, unknown>, says: string) => {
      const r = await call('POST', '/v1/cash-expenses', payload);
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toContain(says);
    };
    await refused({ ...base, vendorName: '  ' }, 'vendorName is required');
    await refused({ ...base, spentOn: undefined }, 'spentOn is required');
    await refused({ ...base, category: 'Catering' }, 'category must be one of');
    await refused({ ...base, paidBy: 'Bank transfer' }, 'paidBy must be one of Cash, UPI, Card, Company account');
    await refused({ ...base, amountMinor: -1 }, 'amountMinor');
    await refused({ ...base, amountMinor: 12.5 }, 'amountMinor');
    await refused({ ...base, currency: 'rupees' }, 'currency');
    await refused({ ...base, quantity: 0 }, 'quantity');
    await refused({ ...base, sceneKey: 'p:abc123' }, 'sceneKey needs the production');
    await refused({ ...base, projectId, characterId: strangerCharacter }, 'characterId names a character that is not in this production');
    await refused({ ...base, receiptFileId: theirFileId }, 'receiptFileId names a file that is not in this studio');
    await refused({ ...base, paidTo: 'x' }, 'unknown field(s): paidTo');
  });

  it('another org sees none of it and cannot delete it; deleting takes its receipt with it', async () => {
    expect((await call('GET', '/v1/cash-expenses', undefined, as(outsider, OTHER))).json().count).toBe(0);
    expect((await call('DELETE', `/v1/cash-expenses/${id}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/cash-expenses/${id}`)).statusCode).toBe(204);
    expect((await call('GET', '/v1/cash-expenses')).json().count).toBe(0);
    expect(await owner`select id from org_files where id = ${receiptId}::uuid`).toHaveLength(0);
  });
});

describe('a voucher for a payment with no bill (design: Vouchers → New voucher)', () => {
  const base = { paidOn: '2026-11-09', paidTo: 'Auto-rickshaw, fabric run', amountMinor: 65_000, currency: 'INR', payMode: 'UPI', purpose: 'Auto fare; no bill is given' };
  let id = '';

  it('is written with how it was paid and why there is no bill, and read back by id for printing', async () => {
    const r = await call('POST', '/v1/cash-vouchers', { ...base, approvedBy: 'Lead Designer', projectId, characterId });
    expect(r.statusCode, r.body).toBe(201);
    id = r.json().voucher.id as string;
    const one = await call('GET', `/v1/cash-vouchers/${id}`);
    expect(one.statusCode).toBe(200);
    expect(one.json().voucher).toMatchObject({
      reference: voucherReference(id), paidOn: '2026-11-09', paidTo: 'Auto-rickshaw, fabric run', amountMinor: 65_000, currency: 'INR',
      payMode: 'UPI', purpose: 'Auto fare; no bill is given', approvedBy: 'Lead Designer', projectTitle: 'Harbour Lights', characterName: 'Vesna',
    });
    // Nothing in a voucher says it was approved by the product: there is no status field at all.
    expect(Object.keys(one.json().voucher as object)).not.toContain('status');
  });

  it('takes the design’s four modes only, and needs a reason', async () => {
    for (const payMode of ['Cash', 'Card', 'Bank transfer']) {
      expect((await call('POST', '/v1/cash-vouchers', { ...base, payMode })).statusCode).toBe(201);
    }
    const company = await call('POST', '/v1/cash-vouchers', { ...base, payMode: 'Company account' });
    expect(company.statusCode).toBe(400);
    expect(company.json().error).toContain('payMode must be one of Cash, UPI, Card, Bank transfer');
    const why = await call('POST', '/v1/cash-vouchers', { ...base, purpose: ' ' });
    expect(why.json().error).toContain('purpose is required');
    expect((await call('GET', '/v1/cash-vouchers')).json().count).toBe(4);
  });

  it('another org cannot read, list or delete it', async () => {
    expect((await call('GET', `/v1/cash-vouchers/${id}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('GET', '/v1/cash-vouchers', undefined, as(outsider, OTHER))).json().count).toBe(0);
    expect((await call('DELETE', `/v1/cash-vouchers/${id}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/cash-vouchers/${id}`)).statusCode).toBe(204);
    expect((await call('GET', `/v1/cash-vouchers/${id}`)).statusCode).toBe(404);
  });
});

describe('a purchase order issued to anybody (design: Issued to Tailor / Freelancer / Vendor / + category)', () => {
  const line = { description: 'Hand embroidery, bodice', quantity: 2, unit: 'pc', rateMinor: 450_000 };
  // A function, so `projectId` is read when a test runs — after beforeAll — not when the block is defined.
  const base = () => ({ projectId, orderedOn: '2026-11-05', dueOn: '2026-11-20', currency: 'INR', lines: [line] });
  const orders = async (): Promise<{ orders: Record<string, unknown>[]; categories: string[] }> => (await call('GET', '/v1/purchase-orders')).json();
  let freelancer = '';

  it('to a freelancer by name: issued, titled by its first line, and listed with who it is for', async () => {
    const r = await call('POST', '/v1/purchase-orders', { ...base(), issuedTo: 'freelancer', partyName: 'R. Iyer', note: 'Half on order, half on delivery', sceneKey: 'p:k9', characterId });
    expect(r.statusCode, r.body).toBe(201);
    freelancer = r.json().order.id as string;
    expect(r.json().order).toMatchObject({
      vendorId: null, vendorName: null, partyName: 'R. Iyer', issuedTo: 'freelancer', issuedCategory: null, sceneKey: 'p:k9',
      title: 'Hand embroidery, bodice', status: 'sent', totalMinor: 900_000, note: 'Half on order, half on delivery', characterName: 'Vesna',
    });
    expect(((await orders()).orders.find((o) => o['id'] === freelancer))?.['reference']).toMatch(/^PO-[0-9A-F]{8}$/);
  });

  it('to a category the studio names; the name is offered again, read from the orders themselves', async () => {
    const r = await call('POST', '/v1/purchase-orders', { ...base(), issuedTo: 'category', category: 'Jewellers', partyName: 'Zaveri Bazaar, shop 3' });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().order).toMatchObject({ issuedTo: 'category', issuedCategory: 'Jewellers', partyName: 'Zaveri Bazaar, shop 3' });
    expect((await orders()).categories).toEqual(['Jewellers']);
  });

  it('to a tailor of the network by id: the workshop keeps counting it', async () => {
    const r = await call('POST', '/v1/purchase-orders', { ...base(), issuedTo: 'tailor', vendorId: tailorId });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().order).toMatchObject({ vendorId: tailorId, vendorName: 'Needle Row', partyName: null, issuedTo: 'tailor' });
    const spend = (await call('GET', '/v1/vendor-spend')).json() as { orders: { vendorId: string | null; count: number }[] };
    expect(spend.orders.find((o) => o.vendorId === tailorId)?.count).toBe(1);
  });

  it('refuses both, neither, a nameless category, a category on a freelancer, no lines, and another production’s character', async () => {
    const refused = async (payload: Record<string, unknown>, says: string) => {
      const r = await call('POST', '/v1/purchase-orders', payload);
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toContain(says);
    };
    await refused({ ...base(), issuedTo: 'tailor', vendorId: tailorId, partyName: 'Someone' }, 'one of them');
    await refused({ ...base(), issuedTo: 'tailor' }, 'one of them');
    await refused({ ...base(), issuedTo: 'category', partyName: 'X' }, 'name the category');
    await refused({ ...base(), issuedTo: 'freelancer', category: 'Jewellers', partyName: 'X' }, 'only when the order is issued to one');
    await refused({ ...base(), issuedTo: 'cousin', partyName: 'X' }, 'issuedTo must be one of');
    await refused({ ...base(), issuedTo: 'vendor', partyName: 'X', lines: [] }, 'an order needs 1 to 100 lines');
    await refused({ ...base(), issuedTo: 'vendor', partyName: 'X', characterId: strangerCharacter }, 'not in this production');
    await refused({ ...base(), projectId: undefined, issuedTo: 'vendor', partyName: 'X' }, 'projectId is required');
  });

  it('is never dropped from a figure for having no workshop: the quarter’s orders by kind, and the activity feed', async () => {
    // Into this quarter, which the figure counts; the due date goes with it so it cannot fall before the order.
    await owner`update purchase_orders set ordered_on = current_date, due_on = null where id = ${freelancer}::uuid`;
    const expenses = (await call('GET', '/v1/billing/expenses')).json() as { ordersByCategory: { category: string; totalMinor: number }[] };
    expect(expenses.ordersByCategory.find((r) => r.category === 'freelancer')?.totalMinor).toBe(900_000);
    const activity = (await call('GET', '/v1/activity')).json() as { events: { kind: string; id: string; detail: string | null; href: string | null }[] };
    expect(activity.events.find((i) => i.kind === 'order' && i.id === freelancer)).toMatchObject({ detail: 'R. Iyer', href: '/designer/billing/orders' });
  });

  it('another org sees none of these orders', async () => {
    expect((await call('GET', '/v1/purchase-orders', undefined, as(outsider, OTHER))).json()).toEqual({ orders: [], categories: [] });
  });
});

describe('a sales bill sent by email (design: Billing → Send)', () => {
  let billId = '';
  beforeAll(async () => {
    const r = await call('POST', '/v1/sales-bills', {
      productionHouseId: houseId, projectId, issuedOn: '2026-11-01', dueOn: '2026-11-15', currency: 'INR',
      lines: [{ description: 'Costume design, 10 days', quantity: 10, rateMinor: 150_000 }],
    });
    billId = r.json().bill.id as string;
  });

  it('queues the bill itself as the mail, keeps the send, and issues a draft', async () => {
    const r = await call('POST', `/v1/sales-bills/${billId}/send`, { to: 'accounts@lantern.test' });
    expect(r.statusCode, r.body).toBe(201);
    const mailId = r.json().mailId as string;
    expect(r.json().bill.status).toBe('sent');
    expect(r.json().bill.lastSend).toMatchObject({ mailId, toEmail: 'accounts@lantern.test' });
    const [mail] = await owner<{ to_email: string; subject: string; text_body: string; reply_to: string | null; kind: string }[]>`
      select to_email, subject, text_body, reply_to, kind from mail_outbox where id = ${mailId}::uuid`;
    expect(mail).toMatchObject({ to_email: 'accounts@lantern.test', subject: `Bill ${invoiceReference(billId)} from Atelier Nine`, reply_to: 'ana@bf.test', kind: 'notify' });
    expect(mail?.text_body).toContain('Costume design, 10 days: 10 × ₹1,500 = ₹15,000');
    expect(mail?.text_body).toContain('Total: ₹15,000');
    expect(mail?.text_body).toContain('Issued 1 Nov 2026, due 15 Nov 2026.');
    const listed = (await call('GET', '/v1/sales-bills')).json() as { bills: { id: string; lastSend: { mailId: string } | null }[] };
    expect(listed.bills.find((b) => b.id === billId)?.lastSend?.mailId).toBe(mailId);
  });

  it('sending again keeps both sends and the bill’s status; a void bill and a bad address are refused', async () => {
    const again = await call('POST', `/v1/sales-bills/${billId}/send`, { to: 'second@lantern.test' });
    expect(again.statusCode).toBe(201);
    expect(again.json().bill.status).toBe('sent');
    expect(await owner`select id from sales_bill_sends where sales_bill_id = ${billId}::uuid`).toHaveLength(2);
    expect((await call('POST', `/v1/sales-bills/${billId}/send`, { to: 'nobody' })).statusCode).toBe(400);
    await call('PATCH', `/v1/sales-bills/${billId}`, { status: 'void' });
    expect((await call('POST', `/v1/sales-bills/${billId}/send`, { to: 'accounts@lantern.test' })).statusCode).toBe(409);
  });

  it('another org cannot send it', async () => {
    expect((await call('POST', `/v1/sales-bills/${billId}/send`, { to: 'x@y.test' }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});
