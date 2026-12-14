/**
 * SIR'S 14 DECEMBER TAX INVOICE FOR AN ORDER (0207; routes/cms-invoices.ts).
 *
 * Pinned, each against what the database holds:
 *   - no invoice until the company's GST details are set, and none for an
 *     order that is not paid;
 *   - Generate invoice numbers it in the company's series, takes the tax out
 *     of the GST-inclusive prices at the admin's rate, and the parts add up
 *     to what was paid: CGST + SGST inside the company's state, IGST outside;
 *   - it is issued once, audited, and keeps the company's details as they
 *     were when it was issued;
 *   - an admin whose role lacks Commerce is refused, by the server.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
const BUYER = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', helper: '', buyer: '' };
const as = (k: 'boss' | 'helper', method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

interface Invoice {
  number: string; gstPercent: number; place: string; supplier: { name: string; gstin: string; state: string; address: string };
  billTo: { name: string; email: string | null; address: string }; lines: { name: string; qty: number; grossMinor: number; taxableMinor: number }[];
  taxableMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; totalMinor: number; issuedBy: string;
}

async function order(status: 'paid' | 'pending' | 'shipped', mode: 'upi' | 'cod' = 'upi'): Promise<string> {
  const paid = status === 'pending' || (status === 'shipped' && mode === 'cod') ? null : new Date();
  return one(owner`insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, status, deliver_to, paid_at, shipped_at)
    values (${BUYER}, ${ids.buyer}::uuid, 'Asha Rao', 'shop',
      ${owner.json([{ name: 'Hand-block kurta', qty: 2, priceMinor: 112000 }, { name: 'Zari dupatta', qty: 1, priceMinor: 33333 }])}, 257333,
      ${mode}, ${status}, '12 Hill Road, Bandra, Mumbai', ${paid}, ${status === 'shipped' ? new Date() : null}) returning id`);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${BUYER}, ${BUYER}, 'Buyer Home')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@invoice.test', 'Boss', true) returning id`);
  ids.helper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('helper@invoice.test', 'Helper', true, 'support') returning id`);
  ids.buyer = await one(owner`insert into users (email, display_name) values ('asha@buyer.test', 'Asha Rao') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.boss}, 'owner'), (${HOME}, ${ids.helper}, 'admin'), (${BUYER}, ${ids.buyer}, 'owner')`;
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a tax invoice for an order', () => {
  let paid = '';
  it('waits for the company’s GST details', async () => {
    paid = await order('paid');
    const r = await as('boss', 'POST', `/v1/admin/cms/orders/${paid}/invoice`, { gstPercent: 12, place: '27' });
    expect([r.statusCode, r.json()]).toEqual([400, { error: 'Add the company\'s legal name, GSTIN, state and address under Settings before issuing an invoice.' }]);
    const seen = (await as('boss', 'GET', `/v1/admin/cms/orders/${paid}/invoice`)).json() as { invoice: Invoice | null; company: Record<string, string | null>; states: Record<string, string> };
    expect({ invoice: seen.invoice, company: seen.company }).toEqual({ invoice: null, company: { name: null, gstin: null, state: null, address: null } });
    expect(seen.states['27']).toBe('Maharashtra');
    await owner`update platform_settings set value = '"Style It Fashion Private Limited"'::jsonb where key = 'company.legalName'`;
    await owner`update platform_settings set value = '"27AABCS1234F1Z5"'::jsonb where key = 'company.gstin'`;
    await owner`update platform_settings set value = '"27"'::jsonb where key = 'company.state'`;
    await owner`update platform_settings set value = '"4 Linking Road, Mumbai 400050"'::jsonb where key = 'company.address'`;
  });

  it('is only for a paid order', async () => {
    const pending = await order('pending');
    const r = await as('boss', 'POST', `/v1/admin/cms/orders/${pending}/invoice`, { gstPercent: 12, place: '27' });
    expect([r.statusCode, r.json()]).toEqual([400, { error: 'An invoice is issued once payment is received.' }]);
    const codShipped = await order('shipped', 'cod');
    expect((await as('boss', 'POST', `/v1/admin/cms/orders/${codShipped}/invoice`, { gstPercent: 12, place: '27' })).json().error)
      .toBe('An invoice is issued once payment is received.');
  });

  it('takes the tax out of the paid prices, inside the state as CGST and SGST, and the parts add up', async () => {
    const r = await as('boss', 'POST', `/v1/admin/cms/orders/${paid}/invoice`, { gstPercent: 12, place: '27' });
    expect(r.statusCode, r.body).toBe(201);
    const inv = r.json() as Invoice;
    expect(inv.number).toMatch(/^CAI\/[0-9]{4}-[0-9]{2}\/0001$/);
    // 224000 / 1.12 = 200000.00; 33333 / 1.12 = 29761.6 -> 29762. Tax = 257333 - 229762 = 27571, odd paisa to SGST.
    expect(inv.lines.map((l) => [l.grossMinor, l.taxableMinor])).toEqual([[224000, 200000], [33333, 29762]]);
    expect([inv.taxableMinor, inv.cgstMinor, inv.sgstMinor, inv.igstMinor, inv.totalMinor]).toEqual([229762, 13785, 13786, 0, 257333]);
    expect(inv.taxableMinor + inv.cgstMinor + inv.sgstMinor + inv.igstMinor).toBe(inv.totalMinor);
    expect(inv.supplier).toEqual({ name: 'Style It Fashion Private Limited', gstin: '27AABCS1234F1Z5', state: '27', address: '4 Linking Road, Mumbai 400050' });
    expect(inv.billTo).toEqual({ name: 'Asha Rao', email: 'asha@buyer.test', address: '12 Hill Road, Bandra, Mumbai' });
    expect(inv.issuedBy).toBe('Boss');
    const [audit] = await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = 'invoice.issue' and actor_user_id = ${ids.boss}::uuid`;
    expect(audit?.n).toBe('1');
    const list = (await as('boss', 'GET', '/v1/admin/cms/orders')).json() as { orders: { id: string; invoice: string | null }[] };
    expect(list.orders.find((o) => o.id === paid)?.invoice).toBe(inv.number);
    expect(list.orders.filter((o) => o.id !== paid).every((o) => o.invoice === null)).toBe(true);
    expect(list.orders.length).toBeGreaterThan(1);
  });

  it('is issued once, and keeps the company’s details as they were', async () => {
    const again = await as('boss', 'POST', `/v1/admin/cms/orders/${paid}/invoice`, { gstPercent: 5, place: '27' });
    expect(again.json().error).toMatch(/^This order already has invoice CAI\/[0-9]{4}-[0-9]{2}\/0001\.$/);
    await owner`update platform_settings set value = '"9 New Address, Pune"'::jsonb where key = 'company.address'`;
    const seen = (await as('boss', 'GET', `/v1/admin/cms/orders/${paid}/invoice`)).json() as { invoice: Invoice; company: { address: string } };
    expect(seen.invoice.supplier.address).toBe('4 Linking Road, Mumbai 400050');
    expect(seen.company.address).toBe('9 New Address, Pune');
  });

  it('to another state is IGST, numbered next in the series', async () => {
    const other = await order('paid');
    const inv = (await as('boss', 'POST', `/v1/admin/cms/orders/${other}/invoice`, { gstPercent: 5, place: '29' })).json() as Invoice;
    expect(inv.number).toMatch(/\/0002$/);
    expect([inv.cgstMinor, inv.sgstMinor]).toEqual([0, 0]);
    expect(inv.igstMinor).toBe(inv.totalMinor - inv.taxableMinor);
    expect(inv.igstMinor).toBeGreaterThan(0);
  });

  it('refuses a rate or a state that is not one', async () => {
    const o = await order('paid');
    expect((await as('boss', 'POST', `/v1/admin/cms/orders/${o}/invoice`, { gstPercent: 12.5, place: '27' })).json().error).toBe('The GST rate is a whole percent from 0 to 40.');
    expect((await as('boss', 'POST', `/v1/admin/cms/orders/${o}/invoice`, { gstPercent: 12, place: '25' })).json().error).toBe('Pick the state the goods go to.');
  });

  it('is refused to a role without Commerce, by the server', async () => {
    const o = await order('paid');
    const r = await as('helper', 'POST', `/v1/admin/cms/orders/${o}/invoice`, { gstPercent: 12, place: '27' });
    expect([r.statusCode, r.json()]).toEqual([403, { error: 'Your admin role does not include Commerce.' }]);
    expect((await as('helper', 'GET', `/v1/admin/cms/orders/${o}/invoice`)).statusCode).toBe(403);
  });
});
